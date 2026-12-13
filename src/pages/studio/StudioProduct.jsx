import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import './studio.css';
import { fetchProducts, fetchMarketingJobs, generateProductImage, mediaUrl } from '../../lib/api';
import { CATEGORIES, USES } from '../../lib/studioPrompts';

const PENDIENTE = new Set(['queued', 'in_progress']);
// Mientras el proveedor trabaja no hay nada que mirar, así que se pregunta
// cada pocos segundos. Se deja de preguntar en cuanto no queda nada
// pendiente: un intervalo que nadie apaga es una fuga silenciosa.
const CADA = 6000;

function Foto({ src, alt }) {
  const [listo, setListo] = useState(false);
  return <img src={src} alt={alt} loading="lazy" className={listo ? 'visible' : ''}
    onLoad={() => setListo(true)} />;
}

export default function StudioProduct() {
  const { id } = useParams();
  const nav = useNavigate();

  const [product, setProduct] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);

  const [purpose, setPurpose] = useState('catalogo');
  const [category, setCategory] = useState('prenda_colgada');
  const [texto, setTexto] = useState('');
  const [sourceId, setSourceId] = useState(null);

  const cargar = useCallback(async () => {
    const [ps, js] = await Promise.all([fetchProducts(), fetchMarketingJobs(id)]);
    setProduct(ps.find((x) => x.id === id) || null);
    setJobs(js || []);
  }, [id]);

  useEffect(() => { cargar().catch((e) => setError(e.message)); }, [cargar]);

  const pendientes = jobs.filter((j) => PENDIENTE.has(j.status)).length;
  useEffect(() => {
    if (!pendientes) return;
    const t = setInterval(() => { cargar().catch(() => {}); }, CADA);
    return () => clearInterval(t);
  }, [pendientes, cargar]);

  const media = useMemo(
    () => [...(product?.product_media || [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
    [product],
  );
  const originales = media.filter((m) => m.source !== 'generated');
  const generadas = media.filter((m) => m.source === 'generated');
  const origen = originales.find((m) => m.id === sourceId) || originales[0] || null;
  const enCurso = jobs.filter((j) => PENDIENTE.has(j.status));
  const fallidos = jobs.filter((j) => j.status === 'failed' || j.status === 'nsfw');

  async function generar() {
    setError(null);
    setEnviando(true);
    try {
      await generateProductImage({
        product_id: id,
        media_id: origen?.id,
        purpose, category,
        // Lo que escribe el negocio describe el producto: es lo que evita que
        // el modelo le cambie el color o el acabado. Va como `details`.
        details: texto.trim() || undefined,
      });
      setTexto('');
      await cargar();
    } catch (e) {
      setError(e.message);
    } finally {
      setEnviando(false);
    }
  }

  if (!product) {
    return (
      <div className="page">
        <header className="page-head"><div><h1>Marketing Studio</h1></div>
          <div className="page-actions">
            <button type="button" className="btn ghost" onClick={() => nav('/studio')}>Volver al Studio</button>
          </div>
        </header>
        {error && <div className="form-error">{error}</div>}
      </div>
    );
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="ms-eyebrow"><span className="ms-dot" aria-hidden="true" />Marketing Studio</p>
          <h1>{product.name}</h1>
          <p className="page-sub">
            {originales.length
              ? 'Se parte de tu foto, así que el producto que llega es el que el cliente recibe.'
              : 'Este producto no tiene foto. Cárgale una en Inventario: sin foto, lo que salga no será tu producto.'}
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn ghost" onClick={() => nav('/studio')}>Volver al Studio</button>
        </div>
      </header>

      <div className="ms-work">
        <section className="ms-stage">
          <p className="ms-gal-head">
            {generadas.length || enCurso.length
              ? <>Imágenes generadas <span>· {generadas.length}</span></>
              : <>Aquí van a aparecer</>}
          </p>
          {!generadas.length && !enCurso.length ? (
            <div className="ms-empty">
              <h3>Todavía no has generado ninguna</h3>
              <p>Cada imagen se guarda junto a tus fotos del producto. Tu foto original no se
                toca: queda al lado y sigue siendo la principal hasta que tú decidas.</p>
            </div>
          ) : (
            <div className="ms-gal">
              {enCurso.map((j) => (
                <div className="ms-wip" key={j.id}>{USES[j.purpose]?.label || 'Preparándola'}…</div>
              ))}
              {generadas.map((m) => (
                <div className="ms-tile" key={m.id}>
                  <Foto src={mediaUrl(m)} alt={`Imagen generada de ${product.name}`} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="ms-maker">
          <h2>Generar una imagen</h2>
          <p className="ms-maker-sub">Cuesta una foto de tu cuota. Tarda alrededor de un minuto.</p>

          {originales.length > 1 && (
            <div className="ms-field">
              <span>De cuál parte</span>
              <div className="ms-from-row">
                {originales.map((m) => (
                  <button type="button" key={m.id} className="ms-from"
                    aria-pressed={origen?.id === m.id} aria-label="Partir de esta foto"
                    onClick={() => setSourceId(m.id)}>
                    <img src={mediaUrl(m)} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <label className="ms-field">
            <span>Cómo es de verdad <em>· lo importante</em></span>
            <textarea value={texto} onChange={(e) => setTexto(e.target.value)}
              placeholder="Color exacto, material, acabado de los herrajes, el largo. Ej: negro profundo, tejido acanalado, herraje gunmetal oscuro, largo a la rodilla." />
          </label>

          <div className="ms-opts">
            <span className="ms-sel">
              <select value={purpose} onChange={(e) => setPurpose(e.target.value)} aria-label="Para qué es">
                {Object.entries(USES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </span>
            <span className="ms-sel">
              <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Tipo de producto">
                {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </span>
          </div>

          {error && <div className="form-error">{error}</div>}

          <button type="button" className="ms-go" onClick={generar} disabled={enviando || !originales.length}>
            {enviando ? 'Enviando…' : 'Generar imagen'}<span>1 foto</span>
          </button>
          <p className="ms-note">
            Lo que escribas evita que te cambie el color o el acabado: lo que no se nombra, lo reinventa.
            {fallidos.length > 0 && ` · ${fallidos.length} intento${fallidos.length === 1 ? '' : 's'} sin éxito, no se descuenta de tu cuota.`}
          </p>
        </section>
      </div>
    </div>
  );
}
