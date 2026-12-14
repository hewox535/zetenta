import { useState } from 'react';

// Las fotos entran fundiéndose cuando el navegador ya las tiene. Antes había
// un esqueleto gris parpadeando en cada hueco: con veinte productos eso es una
// pantalla temblando, y además promete una foto donde a veces no hay ninguna.
export function Foto({ src, alt }) {
  const [listo, setListo] = useState(false);
  return <img src={src} alt={alt} loading="lazy" className={listo ? 'visible' : ''}
    onLoad={() => setListo(true)} />;
}
