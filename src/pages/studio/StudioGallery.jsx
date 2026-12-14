import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import './studio.css';
import { fetchProducts, mediaUrl } from '../../lib/api';
import { Foto } from './Foto';

// Todo lo que el negocio ha generado, de lo más nuevo a lo más viejo y sin
// separar por producto. Es la otra forma de buscar: uno recuerda la imagen
// antes que el producto del que salió.
export default function StudioGallery() {
  const [products, setProducts] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => { fetchProducts().then(setProducts).catch((e) => setError(e.message)); }, []);

  const todo = useMemo(() => (products || [])
    .flatMap((p) => (p.product_media || [])
      .filter((m) => m.source === 'generated')
      .map((m) => ({ ...m, producto: p.name, productId: p.id })))
    .sort((a, b) => String(b.generated_at || b.created_at).localeCompare(String(a.generated_at || a.created_at))),
  [products]);

  return (
    <div className="ms-canvas">
      <header className="ms-head">
        <p className="ms-eyebrow"><span className="ms-dot" aria-hidden="true" />Biblioteca</p>
        <h1 className="ms-title">Todo lo generado</h1>
        <p className="ms-sub">
          {todo.length
            ? `${todo.length} ${todo.length === 1 ? 'imagen' : 'imágenes'}, de la más reciente a la más antigua.`
            : 'Aquí se junta todo lo que generes, sin importar de qué producto salió.'}
        </p>
      </header>

      {error && <div className="form-error">{error}</div>}

      {products === null ? null : todo.length === 0 ? (
        <div className="ms-empty">
          <h3>Todavía no hay nada</h3>
          <p>Genera la primera desde «Fotos de producto» y aparecerá aquí.</p>
        </div>
      ) : (
        <div className="ms-grid">
          {todo.map((m) => (
            <Link className="ms-tile" key={m.id} to={`/studio/${m.productId}`}
              title={`Ver ${m.producto}`}>
              <Foto src={mediaUrl(m)} alt={`Imagen generada de ${m.producto}`} />
              <span className="ms-tile-name">{m.producto}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
