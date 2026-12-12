import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import './studio.css';
import { fetchProducts, fetchMarketingJobs, generateProductImage, mediaUrl } from '../../lib/api';
import { CATEGORIES, USES } from '../../lib/studioPrompts';

const PENDIENTE = new Set(['queued', 'in_progress']);

// Mientras el proveedor trabaja no hay nada que mirar, así que se pregunta
// cada pocos segundos. Se deja de preguntar en cuanto no queda nada pendiente:
// un intervalo que nadie apaga es una fuga silenciosa.
const CADA = 6000;

export default function StudioProduct() {
  const { id } = useParams();
  const nav = useNavigate();
  const sala = useRef(null);

  const [product, setProduct] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);

  const [purpose, setPurpose] = useState('catalogo');
  const [category, setCategory] = useState('prenda_colgada');
  const [details, setDetails] = useState('');
  const [extra, setExtra] = useState('');
  const [sourceId, setSourceId] = useState(null);

  const cargar = useCallback(async () => {
    const [ps, js] = await Promise.all([fetchProducts(), fetchMarketingJobs(id)]);
    const p = ps.find((x) => x.id === id) || null;
    setProduct(p);
    setJobs(js || []);
    return js || [];
  }, [id]);

  useEffect(() => { cargar().catch((e) => setError(e.message)); }, [cargar]);

  const pendientes = jobs.filter((j) => PENDIENTE.has(j.status)).length;
  useEffect(() => {
    if (!pendientes) return;
    const t = setInterval(() => { cargar().catch(() => {}); }, CADA);
    return () => clearInterval(t);
  }, [pendientes, cargar]);

  useEffect(() => {
    const el = sala.current;
    if (!el || !window.matchMedia('(pointer: fine)').matches) return;
    let pedido = 0;
    const mover = (e) => {
      if (pedido) return;
      pedido = requestAnimationFrame(() => {
        pedido = 0;
        const r = el.getBoundingClientRect();
        el.style.setProperty('--ms-x', `${((e.clientX - r.left) / r.width) * 100}%`);
        el.style.setProperty('--ms-y', `${((e.clientY - r.top) / r.height) * 100}%`);
      });
    };
    el.addEventListener('pointermove', mover);
    return () => { el.removeEventListener('pointermove', mover); cancelAnimationFrame(pedido); };
  }, []);

  const media = useMemo(
    () => [...(product?.product_media || [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
    [product],
  );
  const originales = media.filter((m) => m.source !== 'generated');
  const origen = originales.find((m) => m.id === sourceId) || originales[0] || null;

  async function generar() {
    setError(null);
    setEnviando(true);
    try {
      await generateProductImage({
        product_id: id,
        media_id: origen?.id,
        purpose, category,
        details: details.trim() || undefined,
        extra: extra.trim() || undefined,
      });
      await cargar();
    } catch (e) {
      setError(e.message);
    } finally {
      setEnviando(false);
    }
  }

  if (!product) {
    return (
      <div className="ms" ref={sala}>
        <button type="button" className="ms-back" onClick={() => nav('/studio')}>← Volver al Studio</button>
        <div className="ms-empty"><h3>{error ? 'No se pudo abrir' : 'Cargando…'}</h3>{error && <p>{error}</p>}</div>
      </div>
    );
  }

  const generadas = media.filter((m) => m.source === 'generated');
  const enCurso = jobs.filter((j) => PENDIENTE.has(j.status));
  const fallidos = jobs.filter((j) => j.status === 'failed' || j.status === 'nsfw');

  return (
    <div className="ms" ref={sala}>
      <button type="button" className="ms-back" onClick={() => nav('/studio')}>← Volver al Studio</button>

      <header className="ms-head">
        <div className="ms-head-main">
          <p className="ms-eyebrow"><span className="ms-dot" aria-hidden="true" />Marketing <b>Studio</b></p>
          <h1 className="ms-title">{product.name}</h1>
          <p className="ms-sub">
            {originales.length
              ? 'Se parte de tu foto, así que el producto que llega es el que el cliente recibe.'
              : 'Este producto no tiene foto todavía. Cárgale una en Inventario y vuelve: sin foto, lo que salga no será tu producto.'}
          </p>
        </div>
      </header>

      {error && <div className="form-error">{error}</div>}

      <div className="ms-work">
        <section className="ms-panel">
          <h2>Generar una imagen</h2>
          <p className="ms-panel-sub">Cuesta una foto de tu cuota. Tarda alrededor de un minuto.</p>

          {originales.length > 1 && (
            <div className="ms-field">
              <span>De cuál parte</span>
              <div className="ms-sources">
                {originales.map((m) => (
                  <button type="button" key={m.id} className="ms-source"
                    aria-pressed={origen?.id === m.id} aria-label="Usar esta foto"
                    onClick={() => setSourceId(m.id)}>
                    <img src={mediaUrl(m)} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <label className="ms-field">
            <span>Para qué es</span>
            <select value={purpose} onChange={(e) => setPurpose(e.target.value)}>
              {Object.entries(USES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>

          <label className="ms-field">
            <span>Qué tipo de producto es</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>

          <label className="ms-field">
            <span>Cómo es de verdad <em>· lo importante</em></span>
            <textarea value={details} onChange={(e) => setDetails(e.target.value)}
              placeholder="Color exacto, material, acabado de los herrajes, el largo. Ej: negro profundo, tejido acanalado, herraje gunmetal oscuro, largo a la rodilla." />
          </label>

          <label className="ms-field">
            <span>Algo más <em>· opcional</em></span>
            <textarea value={extra} onChange={(e) => setExtra(e.target.value)}
              placeholder="Ej: sobre una mesa de madera clara, con luz de tarde." />
          </label>

          <button type="button" className="ms-go" onClick={generar} disabled={enviando || !originales.length}>
            {enviando ? 'Enviando…' : 'Generar imagen'}
          </button>
          <p className="ms-note">
            Lo que escribas en «cómo es de verdad» es lo que evita que te cambie el color o el
            acabado: lo que no se nombra, lo reinventa.
          </p>
        </section>

        <section>
          <h2 className="ms-panel-sub" style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 600, color: 'var(--ms-papel)' }}>
            {generadas.length || enCurso.length
              ? `${generadas.length} imagen${generadas.length === 1 ? '' : 'es'} generada${generadas.length === 1 ? '' : 's'}`
              : 'Todavía no has generado ninguna'}
          </h2>

          {!generadas.length && !enCurso.length ? (
            <div className="ms-empty">
              <h3>Aquí van a aparecer</h3>
              <p>Cada imagen que generes se guarda junto a tus fotos del producto. Tu foto original
                no se toca nunca: queda al lado, y sigue siendo la principal hasta que tú decidas.</p>
            </div>
          ) : (
            <div className="ms-gallery">
              {enCurso.map((j) => (
                <div className="ms-item ms-working" key={j.id}>
                  <div className="ms-shot vacio"><span className="ms-shot-empty">Preparándola…</span></div>
                  <div className="ms-item-foot"><b>{USES[j.purpose]?.label || j.purpose}</b><span>en curso</span></div>
                </div>
              ))}
              {generadas.map((m) => (
                <figure className="ms-item" key={m.id} style={{ margin: 0 }}>
                  <div className="ms-shot"><img src={mediaUrl(m)} alt={`Imagen generada de ${product.name}`} loading="lazy" /></div>
                  <figcaption className="ms-item-foot">
                    <b>Generada</b>
                    <span>{new Date(m.generated_at || m.created_at).toLocaleDateString('es-VE')}</span>
                  </figcaption>
                </figure>
              ))}
            </div>
          )}

          {fallidos.length > 0 && (
            <p className="ms-note" style={{ marginTop: 14 }}>
              {fallidos.length} intento{fallidos.length === 1 ? '' : 's'} no salió bien
              {fallidos.some((f) => f.status === 'nsfw') ? ' (uno lo rechazó la moderación)' : ''}.
              No se te descuenta de la cuota.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
