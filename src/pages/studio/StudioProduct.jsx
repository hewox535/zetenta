import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import './studio.css';
import {
  fetchProducts, fetchMarketingJobs, generateProductImage, mediaUrl, setMainProductMedia,
} from '../../lib/api';
import { CATEGORIES, USES } from '../../lib/studioPrompts';
import { Foto } from './Foto';

const PENDIENTE = new Set(['queued', 'in_progress']);
// Mientras el proveedor trabaja no hay nada que mirar, así que se pregunta
// cada pocos segundos. Se deja de preguntar en cuanto no queda nada
// pendiente: un intervalo que nadie apaga es una fuga silenciosa.
const CADA = 6000;

export default function StudioProduct() {
  const { id } = useParams();
  const nav = useNavigate();

  const [product, setProduct] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const [purpose, setPurpose] = useState('catalogo');
  const [category, setCategory] = useState('prenda_colgada');
  const [texto, setTexto] = useState('');
  const [baseId, setBaseId] = useState(null);

  // La caja de abajo va fija, así que hay que dejarle sitio o tapa lo último
  // del hilo. Un relleno fijo no sirve: la caja crece al escribir, y en el
  // teléfono los controles se apilan y mide el doble. Se mide y punto.
  const dock = useRef(null);
  const lienzo = useRef(null);
  useEffect(() => {
    const d = dock.current, l = lienzo.current;
    if (!d || !l || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => {
      l.style.setProperty('--ms-dock-h', `${Math.ceil(e.contentRect.height)}px`);
    });
    ro.observe(d);
    return () => ro.disconnect();
  }, []);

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

  // El hilo: las fotos que subió el negocio y, detrás, cada generación en el
  // orden en que salió. A las generadas se les pone «v1, v2…» y se dice de
  // cuál partieron — ahí está el hilo, sin dibujar un árbol que nadie pidió.
  const versiones = useMemo(() => {
    const media = [...(product?.product_media || [])];
    const subidas = media.filter((m) => m.source !== 'generated')
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    const gen = media.filter((m) => m.source === 'generated')
      .sort((a, b) => String(a.generated_at || a.created_at).localeCompare(String(b.generated_at || b.created_at)));
    const etiq = new Map();
    subidas.forEach((m, i) => etiq.set(m.id, subidas.length > 1 ? `Tu foto ${i + 1}` : 'Tu foto'));
    gen.forEach((m, i) => etiq.set(m.id, `v${i + 1}`));
    return [...subidas, ...gen].map((m) => ({
      ...m,
      etiqueta: etiq.get(m.id),
      desde: m.generated_from ? etiq.get(m.generated_from) : null,
    }));
  }, [product]);

  // La principal del producto es la de menor sort_order: la que ya eligió el
  // negocio. Es la que lleva el contorno encendido.
  const elegidaId = versiones.length
    ? versiones.reduce((a, b) => ((a.sort_order ?? 0) <= (b.sort_order ?? 0) ? a : b)).id
    : null;

  // Por defecto se parte de la última generada; si no hay ninguna, de la foto.
  const base = versiones.find((v) => v.id === baseId)
    || [...versiones].reverse()[0]
    || null;

  const enCurso = jobs.filter((j) => PENDIENTE.has(j.status));
  const fallidos = jobs.filter((j) => j.status === 'failed' || j.status === 'nsfw');

  async function generar() {
    setError(null); setEnviando(true);
    try {
      await generateProductImage({
        product_id: id, media_id: base?.id, purpose, category,
        details: texto.trim() || undefined,
      });
      setTexto('');
      await cargar();
    } catch (e) { setError(e.message); } finally { setEnviando(false); }
  }

  async function quedarme() {
    if (!base) return;
    setError(null); setGuardando(true);
    try {
      await setMainProductMedia(base, versiones);
      await cargar();
    } catch (e) { setError(e.message); } finally { setGuardando(false); }
  }

  if (!product) {
    return (
      <div className="ms-canvas">
        <header className="ms-head"><h1 className="ms-title">Fotos de producto</h1></header>
        {error && <div className="form-error">{error}</div>}
      </div>
    );
  }

  const sinFoto = !versiones.some((v) => v.source !== 'generated');

  return (
    <div className="ms-canvas con-dock" ref={lienzo}>
      <header className="ms-head">
        <p className="ms-eyebrow">
          <span className="ms-dot" aria-hidden="true" />
          <button type="button" className="ms-crumb" onClick={() => nav('/studio')}>Fotos de producto</button>
        </p>
        <h1 className="ms-title">{product.name}</h1>
        <p className="ms-sub">
          {sinFoto
            ? 'Este producto no tiene foto. Cárgale una en Inventario: sin foto, lo que salga no será tu producto.'
            : 'Cada imagen sale de la anterior. Prueba, compara y quédate con la que te guste.'}
        </p>
      </header>

      {/* ---- El hilo de versiones ---- */}
      {(versiones.length > 0 || enCurso.length > 0) && (
        <div className="ms-hilo" role="radiogroup" aria-label="Versiones">
          {versiones.map((v) => (
            <div className="ms-ver" key={v.id}>
              <button type="button" role="radio" aria-checked={base?.id === v.id}
                className={`ms-ver-img${base?.id === v.id ? ' activa' : ''}${elegidaId === v.id ? ' elegida' : ''}`}
                onClick={() => setBaseId(v.id)}>
                <Foto src={mediaUrl(v)} alt={`${v.etiqueta} de ${product.name}`} />
                {elegidaId === v.id && <span className="ms-ver-flag">Elegida</span>}
              </button>
              <p className="ms-ver-tag">{v.etiqueta}</p>
              {v.desde && <p className="ms-ver-de">desde {v.desde}</p>}
            </div>
          ))}
          {enCurso.map((j) => (
            <div className="ms-ver" key={j.id}>
              <div className="ms-ver-img ms-wip" />
              <p className="ms-ver-tag">Preparando</p>
              <p className="ms-ver-de">{USES[j.purpose]?.label || ''}</p>
            </div>
          ))}
        </div>
      )}

      {versiones.length === 0 && enCurso.length === 0 && (
        <div className="ms-empty">
          <h3>Todavía no has generado ninguna</h3>
          <p>Escribe abajo cómo es el producto de verdad y genera la primera. Tu foto original no
            se toca nunca: queda al lado, en el hilo.</p>
        </div>
      )}

      {/* ---- El compositor ---- */}
      <div className="ms-dock" ref={dock}>
        <div className="ms-dock-caja">
          <div className="ms-dock-top">
            {base && (
              <span className="ms-desde" title={`Se parte de ${base.etiqueta}`}>
                <img src={mediaUrl(base)} alt="" />
                <span>Desde {base.etiqueta}</span>
              </span>
            )}
            <textarea value={texto} onChange={(e) => setTexto(e.target.value)}
              aria-label="Qué quieres cambiar"
              placeholder={versiones.some((v) => v.source === 'generated')
                ? 'Qué cambiar: «más luz de tarde», «fondo blanco», «que se vea el forro»…'
                : 'Cómo es de verdad: color exacto, material, acabado de los herrajes, el largo.'} />
          </div>
          <div className="ms-dock-bar">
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
            {base && elegidaId !== base.id && (
              <button type="button" className="ms-quedarme" onClick={quedarme} disabled={guardando}>
                {guardando ? 'Guardando…' : `Quedarme con ${base.etiqueta}`}
              </button>
            )}
            <button type="button" className={`ms-go${enviando ? ' trabajando' : ''}`}
              onClick={generar} disabled={enviando || sinFoto}>
              {enviando ? 'Enviando…' : 'Generar'}<span>1 foto</span>
            </button>
          </div>
        </div>
        <p className={error ? 'ms-dock-err' : 'ms-dock-note'}>
          {error || <>Lo que no se nombra, el modelo lo reinventa: di el color y el acabado.
            {fallidos.length > 0 && ` · ${fallidos.length} intento${fallidos.length === 1 ? '' : 's'} sin éxito, no se descuenta.`}</>}
        </p>
      </div>
    </div>
  );
}
