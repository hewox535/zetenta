import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchOrders, fetchStaff, cancelOrder } from '../lib/api';
import { usd, bs, formatDate, formatTime } from '../lib/calc';
import { useBranchFilter, BranchSelect } from '../components/BranchFilter';

// Montos reales de una venta: total_usd es a precio de lista y el descuento
// (de contado o en divisa) se guarda aparte en discount_usd.
function amounts(o) {
  const list = Number(o.total_usd) || 0;
  const discount = Number(o.discount_usd) || 0;
  const total = list - discount;
  const rate = Number(o.rate) || (list > 0 ? (Number(o.total_ves) || 0) / list : 0);
  return { list, discount, total, totalVes: total * rate, credit: Number(o.credit_usd) || 0 };
}

// Total con su descuento: "$90,00 · −$10,00 de descuento" y el equivalente en Bs.
function Amount({ o, mobile = false }) {
  const a = amounts(o);
  const Main = mobile ? 'strong' : 'div';
  return (
    <>
      <Main className="oh-total">{usd(a.total)}</Main>
      {a.discount > 0.005 && (
        <span className="oh-disc" title={`Precio de lista ${usd(a.list)}`}>
          <s>{usd(a.list)}</s> −{usd(a.discount)}
        </span>
      )}
      {o.discount_name && (
        <span className="oh-promo" title={`Descuento especial aplicado en la venta (−${Number(o.discount_percent)}%)`}>
          {o.discount_name} · −{Number(o.discount_percent)}%
        </span>
      )}
      <span className="muted oh-ves">{bs(a.totalVes)}</span>
      {a.credit > 0.005 && <span className="oh-credit">{usd(a.credit)} a crédito</span>}
    </>
  );
}

export default function OrdersHistory() {
  const [orders, setOrders] = useState(null);
  const [staff, setStaff] = useState([]);
  const [error, setError] = useState(null);
  // Venta que se está cancelando: { order, pin, reason, busy, error }
  const [cancel, setCancel] = useState(null);
  const bf = useBranchFilter();
  const shown = useMemo(() => orders && orders.filter((o) => bf.match(o.branch_id)), [orders, bf.match]);

  useEffect(() => {
    fetchOrders().then(setOrders).catch((e) => setError(e.message));
    fetchStaff().then(setStaff).catch(() => {});
  }, []);

  async function onCancel(e) {
    e.preventDefault();
    setCancel((c) => ({ ...c, busy: true, error: null }));
    try {
      const updated = await cancelOrder(cancel.order.id, cancel.pin, cancel.reason);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? { ...o, ...updated } : o)));
      setCancel(null);
    } catch (err) {
      setCancel((c) => ({ ...c, busy: false, error: err.message }));
    }
  }

  const staffName = useMemo(() => {
    const m = new Map();
    staff.forEach((s) => m.set(s.id, s.full_name || s.email));
    return m;
  }, [staff]);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Historial de ventas</h1>
          <p className="page-sub">{bf.show ? 'Las ventas de tus sucursales' : 'Todas las ventas registradas'}, de la más reciente a la más antigua.</p>
        </div>
        <div className="page-actions">
          <Link to="/orders" className="btn primary">+ Nueva venta</Link>
        </div>
      </header>

      {bf.show && <div className="filters"><BranchSelect filter={bf} className="" /></div>}

      {error && <div className="form-error">{error}</div>}

      {orders === null ? (
        <div className="empty">Cargando…</div>
      ) : orders.length === 0 ? (
        <div className="empty">Aún no hay ventas. Registra la primera en <Link to="/orders">Ventas</Link>.</div>
      ) : shown.length === 0 ? (
        <div className="empty">Sin ventas en {bf.nameOf(bf.value)}.</div>
      ) : (
        <>
        <div className="card table-card m-hide">
          <table className="list">
            <thead>
              <tr>
                <th>Nº</th><th>Fecha</th>{bf.show && <th>Sucursal</th>}<th>Cliente</th><th>Atendió</th>
                <th>Pago</th><th className="num">Total</th><th />
              </tr>
            </thead>
            <tbody>
              {shown.map((o) => (
                <tr key={o.id} className={o.cancelled_at ? 'row-cancelled' : undefined}>
                  <td className="mono">
                    {o.number}
                    {o.cancelled_at && <div><span className="badge out">Cancelada</span></div>}
                  </td>
                  <td className="oh-when">{formatDate(o.created_at)}<span>{formatTime(o.created_at)}</span></td>
                  {bf.show && <td className="muted" style={{ whiteSpace: 'nowrap' }}>{bf.nameOf(o.branch_id) || '—'}</td>}
                  <td>{o.customer_name || <span className="muted">—</span>}</td>
                  <td className="muted">{staffName.get(o.created_by) || <span className="muted">—</span>}</td>
                  <td className="muted">
                    {(o.order_payments || []).map((p) => p.method_name || p.account_name).filter(Boolean).join(', ') || '—'}
                  </td>
                  <td className="num oh-amount">
                    <Amount o={o} />
                  </td>
                  <td className="row-actions">
                    <Link to={`/orders/${o.id}`} className="btn ghost sm">Ver</Link>
                    {!o.cancelled_at && (
                      <button type="button" className="btn danger sm"
                        onClick={() => setCancel({ order: o, pin: '', reason: '' })}>Cancelar</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* -------- Lista móvil: cada venta es una tarjeta que abre el detalle -------- */}
        <div className="mlist">
          {shown.map((o) => (
            <div className="mcard-wrap" key={o.id}>
            <Link to={`/orders/${o.id}`} className="mcard mcard-link">
              <div className="mcard-info">
                <span className="mcard-title">
                  <span className="mono">#{o.number}</span> · {o.customer_name || 'Sin cliente'}
                  {o.cancelled_at && <span className="badge out">Cancelada</span>}
                </span>
                {/* Fecha y hora (de Caracas) en su propia línea: nunca se corta. */}
                <span className="muted oh-when-m"><span>{formatDate(o.created_at)} ·</span><span>{formatTime(o.created_at)}</span></span>
                <span className="muted">
                  {[staffName.get(o.created_by), bf.show && bf.nameOf(o.branch_id),
                    (o.order_payments || []).map((p) => p.method_name || p.account_name).filter(Boolean).join(', ') || '—']
                    .filter(Boolean).join(' · ')}
                </span>
              </div>
              <div className="mcard-amount oh-amount">
                <Amount o={o} mobile />
              </div>
              <span className="mcard-chev" aria-hidden="true">›</span>
            </Link>
            {!o.cancelled_at && (
              <button type="button" className="btn danger sm mcard-cancel"
                onClick={() => setCancel({ order: o, pin: '', reason: '' })}>Cancelar venta</button>
            )}
            </div>
          ))}
        </div>
        </>
      )}

      {cancel && (
        <div className="modal-backdrop" onClick={() => !cancel.busy && setCancel(null)}>
          <div className="modal card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>Cancelar la venta Nº {cancel.order.number}</h2>
              <button type="button" className="btn ghost sm" disabled={cancel.busy}
                onClick={() => setCancel(null)}>Cerrar</button>
            </div>
            <p className="hint">
              Los productos vuelven al inventario y la venta queda marcada como cancelada: no se
              borra, para que el historial siga cuadrando. Hace falta el PIN de seguridad.
            </p>
            <form onSubmit={onCancel} className="vform">
              <label>PIN de seguridad
                <input type="password" inputMode="numeric" autoComplete="off" autoFocus required
                  value={cancel.pin} onChange={(e) => setCancel((c) => ({ ...c, pin: e.target.value }))} />
              </label>
              <label>Motivo (opcional)
                <input value={cancel.reason} placeholder="Se cobró de más, el cliente se arrepintió…"
                  onChange={(e) => setCancel((c) => ({ ...c, reason: e.target.value }))} />
              </label>
              {cancel.error && <div className="form-error">{cancel.error}</div>}
              <div className="inline-form-actions">
                <button className="btn danger-solid" disabled={cancel.busy || !cancel.pin}>
                  {cancel.busy ? 'Cancelando…' : 'Cancelar la venta'}
                </button>
                <button type="button" className="btn ghost" disabled={cancel.busy}
                  onClick={() => setCancel(null)}>Volver</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
