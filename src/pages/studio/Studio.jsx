import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './studio.css';
import { fetchProducts, mediaUrl } from '../../lib/api';

// Primero lo que tiene foto. Al principio los puse al revés, poniendo delante
// lo que falta porque es lo que más urge, y la galería abría con una pared de
// cuadros vacíos: una galería tiene que abrir con fotos. Lo pendiente se
// alcanza con el filtro «Sin foto», que ya lleva su cuenta al lado.
const ORDEN = { ia: 0, foto: 0, sin: 1 };

function estadoDe(p) {
  const media = p.product_media || [];
  if (media.some((m) => m.source === 'generated')) return 'ia';
  if (media.length) return 'foto';
  return 'sin';
}

function portada(p) {
  const media = [...(p.product_media || [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  return media[0] ? mediaUrl(media[0]) : null;
}

// Las fotos entran fundiéndose cuando el navegador ya las tiene. Antes había
// un esqueleto gris parpadeando en cada hueco: con veinte productos eso es
// una pantalla temblando, y además promete una foto donde a veces no hay
// ninguna. Un hueco quieto que se ilumina al llegar la imagen dice lo mismo
// sin ruido.
function Foto({ src, alt }) {
  const [listo, setListo] = useState(false);
  return <img src={src} alt={alt} loading="lazy" className={listo ? 'visible' : ''}
    onLoad={() => setListo(true)} />;
}

export default function Studio() {
  const nav = useNavigate();
  const [products, setProducts] = useState(null);
  const [error, setError] = useState(null);
  const [filtro, setFiltro] = useState('todos');

  useEffect(() => {
    fetchProducts().then(setProducts).catch((e) => setError(e.message));
  }, []);

  const { lista, cuenta } = useMemo(() => {
    const todos = (products || []).map((p) => ({ ...p, _e: estadoDe(p) }));
    const cuenta = { todos: todos.length, sin: 0, foto: 0, ia: 0 };
    todos.forEach((p) => { cuenta[p._e] += 1; });
    const lista = todos
      .filter((p) => filtro === 'todos' || p._e === filtro)
      .sort((a, b) => ORDEN[a._e] - ORDEN[b._e] || a.name.localeCompare(b.name, 'es'));
    return { lista, cuenta };
  }, [products, filtro]);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="ms-eyebrow"><span className="ms-dot" aria-hidden="true" />Marketing Studio</p>
          <h1>Tus productos, listos para vender.</h1>
          <p className="page-sub">
            Toma la foto que ya tienes y la deja como foto de catálogo. El producto no cambia;
            cambia la foto.
          </p>
        </div>
      </header>

      {error && <div className="form-error">{error}</div>}

      {products && (
        <div className="ms-filters" role="group" aria-label="Filtrar productos">
          {[['todos', 'Todos', cuenta.todos], ['sin', 'Sin foto', cuenta.sin],
            ['foto', 'Con foto', cuenta.foto], ['ia', 'Ya generadas', cuenta.ia]]
            .map(([id, label, n]) => (
              <button type="button" key={id} className="ms-chip"
                aria-pressed={filtro === id} onClick={() => setFiltro(id)}>
                {label} <b>{n}</b>
              </button>
            ))}
        </div>
      )}

      {products === null ? null : lista.length === 0 ? (
        <div className="ms-stage"><div className="ms-empty">
          <h3>{cuenta.todos === 0 ? 'Todavía no hay productos' : 'Nada con ese filtro'}</h3>
          <p>{cuenta.todos === 0
            ? 'Carga tus productos en Inventario y vuelve: aquí aparecen todos, con su foto.'
            : 'Prueba con otro filtro para ver el resto del catálogo.'}</p>
        </div></div>
      ) : (
        <div className="ms-stage"><div className="ms-grid">
          {lista.map((p) => {
            const src = portada(p);
            const gen = (p.product_media || []).filter((m) => m.source === 'generated').length;
            return (
              <button type="button" key={p.id} className={`ms-tile${src ? '' : ' vacio'}`}
                onClick={() => nav(`/studio/${p.id}`)}
                title={`Generar imágenes de ${p.name}`}>
                {gen > 0 && (
                  <span className="ms-pill"><span className="ms-dot" aria-hidden="true" />{gen}</span>
                )}
                {src ? (
                  <>
                    <Foto src={src} alt="" />
                    <span className="ms-tile-name">{p.name}</span>
                  </>
                ) : (
                  <span className="ms-tile-hueco">
                    <b>{p.name}</b>
                    Sin foto
                  </span>
                )}
              </button>
            );
          })}
        </div></div>
      )}
    </div>
  );
}
