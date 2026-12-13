import { useEffect, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import Brand from './Brand';

// Selector de app, arriba del menú lateral.
//
// Zetenta ya no es una sola cosa: está el panel de siempre (vender, cobrar,
// cuadrar) y el Marketing Studio, y vendrán más. Meterlas todas como ítems del
// menú no escala — a catorce ítems el POS compite con una herramienta que se
// usa una vez al mes — y un botón suelto en medio de la navegación tampoco:
// parece otra pantalla cuando en realidad es otro sitio.
//
// Así que el nombre de dónde estás se vuelve el control para cambiar de sitio.
// Es lo que hacen las plataformas que cargan varias apps bajo un mismo techo.
// Si el negocio solo tiene el panel, no hay nada que elegir y esto es
// exactamente lo que era antes: su marca.
export default function AppSwitcher({ apps, onPick, mini }) {
  const nav = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const caja = useRef(null);

  const actual = apps.find((a) => pathname.startsWith(a.to)) || apps[0];

  useEffect(() => {
    if (!open) return;
    const fuera = (e) => { if (!caja.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', fuera); document.removeEventListener('keydown', esc); };
  }, [open]);

  // Una sola app: no hay nada que conmutar, así que ni botón ni chevron.
  if (apps.length < 2) return <Brand className="sidebar-brand" />;

  return (
    <div className={`as${mini ? ' mini' : ''}`} ref={caja}>
      <button type="button" className="as-btn" aria-haspopup="menu" aria-expanded={open}
        onClick={() => setOpen((o) => !o)}>
        <span className="as-now">
          <Brand className="as-brand" />
          {actual.id !== 'panel' && <span className="as-tag">{actual.short}</span>}
        </span>
        <svg className="as-chev" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8 10l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8"
            strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div className="as-menu" role="menu">
          {apps.map((a) => (
            <button type="button" key={a.id} role="menuitem"
              className={`as-item${a.id === actual.id ? ' on' : ''}`}
              onClick={() => { setOpen(false); onPick?.(); nav(a.to); }}>
              <span className={`as-ico as-ico-${a.id}`}>{a.icon}</span>
              <span className="as-item-txt">
                <b>{a.label}</b>
                <em>{a.hint}</em>
              </span>
              {a.id === actual.id && (
                <svg className="as-check" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor"
                    strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
