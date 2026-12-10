import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ChangeLog from '../components/ChangeLog';
import './finance.css';
import { fetchMovements, fetchProducts, fetchStaff } from '../lib/api';
import { formatDate, variantLabel } from '../lib/calc';
import { useBranchFilter, BranchSelect } from '../components/BranchFilter';

const MOVE_LABELS = { in: 'Entrada', out: 'Salida', adjustment: 'Ajuste' };

// Cuánto cambió el stock. En entradas y salidas es la cantidad; en los ajustes
// la cantidad es el stock que queda, así que la diferencia hay que sacarla de
// los dos extremos (de 40 a 5 es −35, aunque el ajuste diga 5).
function delta(m) {
  if (m.type === 'in') return Number(m.quantity);
  if (m.type === 'out') return -Number(m.quantity);
  if (m.stock_before == null || m.stock_after == null) return null;
  return Number(m.stock_after) - Number(m.stock_before);
}

const signed = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`;

// "12 → 11". Los movimientos anteriores a que se guardara el stock no lo tienen.
function StockStep({ m }) {
  if (m.stock_before == null || m.stock_after == null) return <span className="muted">—</span>;
  return (
    <span className="ih-step">
      <span className="ih-step-before">{Number(m.stock_before)}</span>
      <span className="ih-step-arrow" aria-hidden="true">→</span>
      <strong className="ih-step-after">{Number(m.stock_after)}</strong>
    </span>
  );
}

// De dónde viene el movimiento: una venta (con enlace al pedido) o la nota que
// escribió quien lo hizo a mano.
function Origin({ m }) {
  if (m.orders?.number) {
    return (
      <Link className="ih-origin" to={`/orders/${m.orders.id}`} onClick={(e) => e.stopPropagation()}>
        Venta Nº {m.orders.number}
      </Link>
    );
  }
  return m.note ? <span className="muted">{m.note}</span> : <span className="muted">—</span>;
}

export default function InventoryHistory() {
  // Dos historiales: Stock (entradas, salidas, ajustes) y Cambios (precios,
  // datos, variaciones, fotos…). La pestaña y el producto viven en la URL para
  // poder llegar directo desde un producto ("Ver historial de cambios") y para
  // que al tocar un producto en la lista las dos pestañas queden en él.
  const [params, setParams] = useSearchParams();
  const vista = params.get('vista') === 'cambios' ? 'cambios' : 'stock';
  const productId = params.get('producto') || '';
  const setVista = (v) => { const n = new URLSearchParams(params); if (v === 'stock') n.delete('vista'); else n.set('vista', v); setParams(n, { replace: true }); };
  const setProductId = (id) => {
    const n = new URLSearchParams(params);
    if (id) n.set('producto', id); else n.delete('producto');
    setParams(n, { replace: true });
  };
  const [movements, setMovements] = useState(null);
  const [products, setProducts] = useState([]);
  const [staff, setStaff] = useState([]);
  const [error, setError] = useState(null);

  const [type, setType] = useState('');
  const bf = useBranchFilter();

  useEffect(() => {
    fetchProducts().then(setProducts).catch(() => {});
    fetchStaff().then(setStaff).catch(() => {});
  }, []);

  useEffect(() => {
    setMovements(null);
    fetchMovements(500, { productId: productId || undefined, type: type || undefined, branchId: bf.id || undefined })
      .then(setMovements).catch((e) => setError(e.message));
  }, [productId, type, bf.id]);

  const staffName = useMemo(() => {
    const m = new Map();
    staff.forEach((s) => m.set(s.id, s.full_name || s.email));
    return m;
  }, [staff]);

  const product = products.find((p) => p.id === productId) || null;

  // Stock de hoy del producto elegido, por si se quiere cuadrar con la última fila.
  const stockNow = useMemo(() => {
    if (!product) return null;
    const rows = (product.product_variants || []).flatMap((v) => v.variant_stock || []);
    const visible = bf.id ? rows.filter((r) => r.branch_id === bf.id) : rows;
    return visible.reduce((t, r) => t + Number(r.stock || 0), 0);
  }, [product, bf.id]);

  const resumen = useMemo(() => {
    if (!movements) return null;
    let entra = 0, sale = 0;
    for (const m of movements) {
      const d = delta(m);
      if (d == null) continue;
      if (d > 0) entra += d; else sale += -d;
    }
    return { entra, sale };
  }, [movements]);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Historial de inventario</h1>
          <p className="page-sub">{vista === 'stock'
            ? 'Entradas, salidas, ajustes y ventas: qué stock había antes y cuál quedó.'
            : 'Precios, costos, ofertas, datos, variaciones y fotos: quién cambió qué y cuándo.'}</p>
        </div>
        <div className="page-actions">
          <Link to="/inventory" className="btn ghost">Volver a Inventario</Link>
        </div>
      </header>

      {/* Producto elegido: encabezado común a las dos pestañas. */}
      {product && (
        <div className="card ih-product">
          <div className="ih-product-main">
            <span className="ih-product-label">Historial de</span>
            <h2 className="ih-product-name">{product.name}</h2>
            {stockNow != null && (
              <p className="ih-product-stock">
                Stock hoy{bf.id ? ` en ${bf.nameOf(bf.id)}` : ''}: <strong>{stockNow}</strong>
                {product.unit ? ` ${product.unit}` : ''}
              </p>
            )}
          </div>
          <button type="button" className="btn ghost sm" onClick={() => setProductId('')}>
            Ver todos los productos
          </button>
        </div>
      )}

      <div className="fin-tabs-row">
        <div className="fin-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={vista === 'stock'} className={`fin-tab${vista === 'stock' ? ' active' : ''}`} onClick={() => setVista('stock')}>Stock</button>
          <button type="button" role="tab" aria-selected={vista === 'cambios'} className={`fin-tab${vista === 'cambios' ? ' active' : ''}`} onClick={() => setVista('cambios')}>Cambios</button>
        </div>
      </div>

      {vista === 'cambios' ? (
        <ChangeLog mode="products" productId={productId || null}
          productName={product?.name}
          onClearProduct={() => setProductId('')} />
      ) : (
      <>
      <div className="filters">
        <select value={productId} onChange={(e) => setProductId(e.target.value)} aria-label="Producto">
          <option value="">Todos los productos</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Tipo de movimiento">
          <option value="">Todos los tipos</option>
          <option value="in">Entradas</option>
          <option value="out">Salidas</option>
          <option value="adjustment">Ajustes</option>
        </select>
        <BranchSelect filter={bf} className="" />
      </div>

      {error && <div className="form-error">{error}</div>}

      {movements === null ? (
        <div className="empty">Cargando…</div>
      ) : movements.length === 0 ? (
        <div className="empty">
          {product ? <p>{product.name} no tiene movimientos de stock con ese filtro.</p>
            : <p>Sin movimientos para ese filtro.</p>}
        </div>
      ) : (
        <>
        {resumen && (
          <p className="muted ih-count">
            {movements.length === 1 ? '1 movimiento' : `${movements.length} movimientos`}
            {' · '}entró <strong>{resumen.entra}</strong>, salió <strong>{resumen.sale}</strong>
          </p>
        )}

        <div className="card table-card m-hide">
          <table className="list">
            <thead>
              <tr>
                <th>Fecha</th>{bf.show && <th>Sucursal</th>}{!product && <th>Producto</th>}<th>Usuario</th>
                <th>Tipo</th><th className="num">Cambio</th><th className="num">Stock</th><th>Origen</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((m) => {
                const vlabel = variantLabel(m.product_variants?.attributes);
                const d = delta(m);
                return (
                  <tr key={m.id}>
                    <td>{formatDate(m.created_at)}</td>
                    {bf.show && <td className="muted" style={{ whiteSpace: 'nowrap' }}>{bf.nameOf(m.branch_id) || '—'}</td>}
                    {!product && (
                      <td>
                        {m.product_id ? (
                          <button type="button" className="ih-prod" onClick={() => setProductId(m.product_id)}
                            title={`Ver el historial de ${m.products?.name ?? 'este producto'}`}>
                            {m.products?.name ?? '—'}
                          </button>
                        ) : (m.products?.name ?? '—')}
                        {vlabel && <span className="muted"> · {vlabel}</span>}
                      </td>
                    )}
                    <td className="muted">{staffName.get(m.created_by) || <span className="muted">—</span>}</td>
                    <td><span className={`badge ${m.type}`}>{MOVE_LABELS[m.type]}</span></td>
                    <td className="num">{d == null ? Number(m.quantity) : signed(d)}</td>
                    <td className="num"><StockStep m={m} /></td>
                    <td><Origin m={m} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* -------- Lista móvil: tarjetas en vez de tabla con scroll -------- */}
        <div className="mlist">
          {movements.map((m) => {
            const vlabel = variantLabel(m.product_variants?.attributes);
            const who = staffName.get(m.created_by);
            const d = delta(m);
            return (
              <div className="mcard" key={m.id}>
                <div className="mcard-info">
                  {!product ? (
                    <span className="mcard-title">
                      {m.product_id ? (
                        <button type="button" className="ih-prod" onClick={() => setProductId(m.product_id)}>
                          {m.products?.name ?? '—'}
                        </button>
                      ) : (m.products?.name ?? '—')}
                      {vlabel && <span className="muted"> · {vlabel}</span>}
                    </span>
                  ) : (
                    // Viendo un solo producto, el nombre ya está arriba y el tipo
                    // lo dice la etiqueta: lo que identifica la fila es la fecha.
                    <span className="mcard-title">{vlabel || formatDate(m.created_at)}</span>
                  )}
                  <span className="muted">
                    {[(!product || vlabel) ? formatDate(m.created_at) : null, who,
                      bf.show ? bf.nameOf(m.branch_id) : null].filter(Boolean).join(' · ')}
                  </span>
                  <span className="ih-m-step"><StockStep m={m} /></span>
                  {(m.orders?.number || m.note) && <span className="muted"><Origin m={m} /></span>}
                </div>
                <div className="mcard-amount">
                  <span className={`badge ${m.type}`}>{MOVE_LABELS[m.type]}</span>
                  <strong>{d == null ? Number(m.quantity) : signed(d)}</strong>
                </div>
              </div>
            );
          })}
        </div>
        </>
      )}
      </>
      )}
    </div>
  );
}
