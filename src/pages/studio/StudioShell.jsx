import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import './studio.css';
import Brand from '../../components/Brand';
import { useAuth } from '../../context/AuthContext';

// El Studio no vive dentro del panel de ventas: tiene su propio esqueleto.
//
// La razón no es estética. Son dos trabajos distintos con dos cabezas
// distintas: en el panel se cuentan unidades y se cuadra la caja, aquí se
// miran fotos. Mezclarlos obliga a un menú donde el POS, que se usa cien
// veces al día, comparte lista con algo que se usa una vez al mes. Y cuando
// entren los videos y lo que venga detrás, ese menú se vuelve inmanejable.
//
// Así que el Studio es otro sitio, con su propia navegación agrupada por lo
// que uno viene a hacer, y en el encabezado siempre está el camino de vuelta.

const Ico = {
  foto: <svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.7"/><circle cx="8.5" cy="10" r="1.6" fill="currentColor"/><path d="M4 17l4.5-4.5 3 3L15 12l5 5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  video: <svg viewBox="0 0 24 24"><rect x="3" y="6" width="12.5" height="12" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.7"/><path d="M15.5 10.5L21 7.5v9l-5.5-3z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/></svg>,
  galeria: <svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="7" height="7" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.7"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.7"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.7"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.6" fill="currentColor" stroke="currentColor" strokeWidth="1.7"/></svg>,
  salir: <svg viewBox="0 0 24 24"><path d="M13 5l-7 7 7 7M6 12h14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  menu: <svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>,
};

export default function StudioShell() {
  const nav = useNavigate();
  const { profile } = useAuth();
  const [open, setOpen] = useState(false);
  const cerrar = () => setOpen(false);

  // Agrupado por lo que uno viene a hacer, no por cómo está construido.
  // «Videos» aparece apagado a propósito: enseña hacia dónde va esto sin
  // prometer una fecha, y evita rehacer el menú cuando llegue.
  const grupos = [
    { titulo: 'Crear', items: [
      { to: '/studio', end: true, label: 'Fotos de producto', icon: Ico.foto },
      { label: 'Videos', icon: Ico.video, pronto: true },
    ] },
    { titulo: 'Biblioteca', items: [
      { to: '/studio/galeria', label: 'Todo lo generado', icon: Ico.galeria },
    ] },
  ];

  return (
    <div className={`ms-shell${open ? ' abierto' : ''}`}>
      <header className="ms-top">
        <button type="button" className="ms-burger" aria-label="Abrir menú" onClick={() => setOpen(true)}>
          {Ico.menu}
        </button>
        <div className="ms-id">
          <Brand className="ms-brand" />
          <span className="ms-sep" aria-hidden="true" />
          <span className="ms-app">Marketing Studio</span>
        </div>
        {/* Siempre visible: desde aquí nunca se queda uno encerrado. */}
        <button type="button" className="ms-salir" onClick={() => nav('/')}>
          {Ico.salir}<span>Ir a Ventas</span>
        </button>
      </header>

      {open && <div className="ms-velo" onClick={cerrar} />}

      <aside className="ms-rail" aria-label="Secciones del Studio">
        {grupos.map((g) => (
          <div className="ms-group" key={g.titulo}>
            <p className="ms-group-t">{g.titulo}</p>
            {g.items.map((it) => (it.pronto ? (
              <span className="ms-nav pronto" key={it.label} aria-disabled="true">
                <span className="ms-ico">{it.icon}</span>
                {it.label}<em>Pronto</em>
              </span>
            ) : (
              <NavLink key={it.to} to={it.to} end={it.end} onClick={cerrar}
                className={({ isActive }) => `ms-nav${isActive ? ' on' : ''}`}>
                <span className="ms-ico">{it.icon}</span>
                {it.label}
              </NavLink>
            )))}
          </div>
        ))}
        <div className="ms-rail-foot">
          <p className="ms-who">{profile?.full_name || profile?.username || profile?.email}</p>
        </div>
      </aside>

      <main className="ms-main"><Outlet /></main>
    </div>
  );
}
