import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './studio.css';
import { fetchProducts, mediaUrl } from '../../lib/api';

// Qué le falta a cada producto. El orden importa: la cuadrícula pone primero
// lo que más urge, que es lo que no tiene ninguna foto. Un catálogo con huecos
// se nota más que uno sin retocar.
const ESTADOS = {
  sin:  { label: 'Sin foto',  orden: 0 },
  foto: { label: 'Con foto',  orden: 1 },
  ia:   { label: 'Con imagen generada', orden: 2 },
};

function estadoDe(p) {
  const media = p.product_media || [];
  if (media.some((m) => m.source === 'generated')) return 'ia';
  if (media.length) return 'foto';
  return 'sin';
}

// Concordancia: «sin fotos», «1 foto», «3 fotos». Decirlo mal en la primera
// pantalla que ve el negocio desluce todo lo demás.
function contarFotos(p) {
  const n = (p.product_media || []).length;
  return n === 0 ? 'Sin fotos' : n === 1 ? '1 foto' : `${n} fotos`;
}

// La foto que representa al producto en la reja: la de menor sort_order, que
// es la que el negocio dejó de principal.
function portada(p) {
  const media = [...(p.product_media || [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  return media[0] ? mediaUrl(media[0]) : null;
}

export default function Studio() {
  const nav = useNavigate();
  const [products, setProducts] = useState(null);
  const [error, setError] = useState(null);
  const [filtro, setFiltro] = useState('todos');
  const sala = useRef(null);

  useEffect(() => {
    fetchProducts().then(setProducts).catch((e) => setError(e.message));
  }, []);

  // La luz de estudio sigue al puntero. Se escribe en dos variables CSS en vez
  // de re-renderizar: mover el ratón no tiene por qué costar un render de React.
  useEffect(() => {
    const el = sala.current;
    if (!el) return;
    if (!window.matchMedia('(pointer: fine)').matches) return;
    let pedido = 0;
    const mover = (e) => {
      if (pedido) return;                     // una sola vez por cuadro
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

  const { lista, cuenta } = useMemo(() => {
    const todos = (products || []).map((p) => ({ ...p, _estado: estadoDe(p) }));
    const cuenta = { todos: todos.length, sin: 0, foto: 0, ia: 0 };
    todos.forEach((p) => { cuenta[p._estado] += 1; });
    const lista = todos
      .filter((p) => filtro === 'todos' || p._estado === filtro)
      .sort((a, b) => ESTADOS[a._estado].orden - ESTADOS[b._estado].orden
                   || a.name.localeCompare(b.name, 'es'));
    return { lista, cuenta };
  }, [products, filtro]);

  const chips = [
    ['todos', 'Todos', cuenta.todos],
    ['sin', 'Sin foto', cuenta.sin],
    ['foto', 'Con foto', cuenta.foto],
    ['ia', 'Ya generadas', cuenta.ia],
  ];

  return (
    <div className="ms" ref={sala}>
      <header className="ms-head">
        <div className="ms-head-main">
          <p className="ms-eyebrow"><span className="ms-dot" aria-hidden="true" />Marketing <b>Studio</b></p>
          <h1 className="ms-title">Tus productos, listos para vender.</h1>
          <p className="ms-sub">
            Toma la foto que ya tienes y la deja como foto de catálogo. El producto no cambia;
            cambia la foto.
          </p>
        </div>
        {products && (
          <div className="ms-stats">
            <div className="ms-stat"><b>{cuenta.sin}</b><span>Sin foto</span></div>
            <div className="ms-stat"><b>{cuenta.ia}</b><span>Generadas</span></div>
          </div>
        )}
      </header>

      {error && <div className="form-error">{error}</div>}

      {products === null ? (
        <div className="ms-grid" aria-busy="true" aria-label="Cargando productos">
          {Array.from({ length: 10 }, (_, i) => (
            <div className="ms-skel" key={i}><div className="ms-shot" /><div className="ms-card-body">&nbsp;</div></div>
          ))}
        </div>
      ) : (
        <>
          <div className="ms-filters" role="group" aria-label="Filtrar productos">
            {chips.map(([id, label, n]) => (
              <button type="button" key={id} className="ms-chip"
                aria-pressed={filtro === id} onClick={() => setFiltro(id)}>
                {label} <b>{n}</b>
              </button>
            ))}
          </div>

          {lista.length === 0 ? (
            <div className="ms-empty">
              <h3>{cuenta.todos === 0 ? 'Todavía no hay productos' : 'Nada con ese filtro'}</h3>
              <p>
                {cuenta.todos === 0
                  ? 'Carga tus productos en Inventario y vuelve: aquí aparecen todos, con su foto.'
                  : 'Prueba con otro filtro para ver el resto del catálogo.'}
              </p>
            </div>
          ) : (
            <div className="ms-grid">
              {lista.map((p) => {
                const src = portada(p);
                const generadas = (p.product_media || []).filter((m) => m.source === 'generated').length;
                return (
                  <button type="button" className="ms-card" key={p.id}
                    onClick={() => nav(`/studio/${p.id}`)}
                    title={`Generar imágenes de ${p.name}`}>
                    <div className={`ms-shot${src ? '' : ' vacio'}`}>
                      {src
                        ? <img src={src} alt="" loading="lazy" />
                        : <span className="ms-shot-empty">Sin foto todavía</span>}
                      {generadas > 0 && (
                        <span className="ms-badge ia">{generadas} generada{generadas > 1 ? 's' : ''}</span>
                      )}
                    </div>
                    <div className="ms-card-body">
                      <p className="ms-card-name">{p.name}</p>
                      <p className="ms-card-meta">{contarFotos(p)}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
