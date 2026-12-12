import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Brand from '../components/Brand';
import AppSwitcher from '../components/AppSwitcher';
import { useConfirm } from '../components/Confirm';
import CashToggle from '../components/CashToggle';
import BranchPicker from '../components/BranchPicker';
import { fetchFinanceAlerts, fetchFiscalProfile } from '../lib/api';

const Icon = {
  doc: <svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/><path d="M13.5 3.5V9H19" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/></svg>,
  people: <svg viewBox="0 0 24 24"><circle cx="9" cy="8.5" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.6"/><path d="M3.5 19c.7-3 2.9-4.5 5.5-4.5s4.8 1.5 5.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/><circle cx="16.5" cy="9.5" r="2.4" fill="none" stroke="currentColor" strokeWidth="1.6"/><path d="M16 14.6c2.3.2 4 1.6 4.5 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>,
  box: <svg viewBox="0 0 24 24"><path d="M4 8l8-4 8 4v8l-8 4-8-4V8z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/><path d="M4 8l8 4 8-4M12 12v8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/></svg>,
  gear: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.6"/><path d="M12 2.8l1.2 2.6 2.8-.5 1 2.7 2.7 1-.5 2.8 2.6 1.2-2.6 1.2.5 2.8-2.7 1-1 2.7-2.8-.5L12 21.2l-1.2-2.6-2.8.5-1-2.7-2.7-1 .5-2.8L2.2 12l2.6-1.2-.5-2.8 2.7-1 1-2.7 2.8.5L12 2.8z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/></svg>,
  shield: <svg viewBox="0 0 24 24"><path d="M12 3l7 2.5v5.2c0 4.6-3 8.4-7 10.3-4-1.9-7-5.7-7-10.3V5.5L12 3z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/><path d="M9 12l2.2 2.2L15.5 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  cart: <svg viewBox="0 0 24 24"><path d="M4 5h2l1.6 10.4a1 1 0 0 0 1 .85h8.2a1 1 0 0 0 1-.8L20 8H7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/><circle cx="9.5" cy="19.5" r="1.4" fill="currentColor"/><circle cx="17" cy="19.5" r="1.4" fill="currentColor"/></svg>,
  cash: <svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6"/><circle cx="12" cy="12" r="2.6" fill="none" stroke="currentColor" strokeWidth="1.6"/><path d="M6.5 9.5h.01M17.5 14.5h.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>,
  ledger: <svg viewBox="0 0 24 24"><path d="M7 4h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" fill="none" stroke="currentColor" strokeWidth="1.6"/><path d="M9 9.5l2.5-2.5L14 9.5M11.5 7v6M15 14.5l-2.5 2.5L10 14.5M12.5 17v-6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  receipt: <svg viewBox="0 0 24 24"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/><path d="M9 8h6M9 11.5h6M9 15h3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>,
  invoice: <svg viewBox="0 0 24 24"><path d="M6 3h12v18l-3-1.8-3 1.8-3-1.8L6 21z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/><path d="M9 8h6M9 11.5h6M9 15h3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>,
  chart: <svg viewBox="0 0 24 24"><path d="M4 20V4M4 20h16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/><path d="M8 20v-6M12 20v-9M16 20v-4M20 20V9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>,
  user: <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.6"/><path d="M4.5 20c.9-3.6 3.6-5.5 7.5-5.5s6.6 1.9 7.5 5.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>,
  chevLeft: <svg viewBox="0 0 24 24"><path d="M11.5 6L6 12l5.5 6M18 6l-5.5 6 5.5 6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  chevRight: <svg viewBox="0 0 24 24"><path d="M6 6l5.5 6L6 18M12.5 6L18 12l-5.5 6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  spark: <svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="6" height="6" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.6"/><rect x="14.5" y="3.5" width="6" height="6" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.6"/><rect x="3.5" y="14.5" width="6" height="6" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.6"/><rect x="14.5" y="14.5" width="6" height="6" rx="1.4" fill="currentColor" stroke="currentColor" strokeWidth="1.6"/></svg>,
  logout: <svg viewBox="0 0 24 24"><path d="M14 4H7a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/><path d="M11 12h9m0 0l-3.5-3.5M20 12l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>,
};

export default function Shell() {
  const { profile, business, capabilities, permissions, isAdmin, isBusinessAdmin, signOut } = useAuth();
  const ask = useConfirm();

  async function onSignOut() {
    if (!await ask({
      title: '¿Cerrar sesión?', message: 'Tendrás que iniciar sesión otra vez para volver a entrar.',
      confirmLabel: 'Cerrar sesión', tone: 'default',
    })) return;
    await signOut();
  }
  const [menuOpen, setMenuOpen] = useState(false);
  // Menú lateral contraído a solo íconos (preferencia por dispositivo; el
  // default es abierto). En móvil no aplica: ahí es un cajón deslizante.
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('zt-sidebar') === 'collapsed'; } catch { return false; }
  });
  function toggleCollapsed() {
    setCollapsed((c) => {
      const next = !c;
      try { localStorage.setItem('zt-sidebar', next ? 'collapsed' : 'open'); } catch { /* sin almacenamiento */ }
      return next;
    });
  }

  // Avisos de vencimiento (cuentas y gastos fijos que vencen en 3 días o ya
  // vencieron) de las sucursales a las que el usuario tiene acceso. Se
  // refrescan al cambiar de pantalla.
  const { pathname } = useLocation();
  const [alerts, setAlerts] = useState({});
  const wantsAlerts = !!business && (capabilities.accounts || capabilities.expenses);
  useEffect(() => {
    if (!wantsAlerts) return;
    fetchFinanceAlerts().then((a) => setAlerts(a || {})).catch(() => {});
  }, [wantsAlerts, pathname]);

  const [fiscalStatus, setFiscalStatus] = useState(null);
  useEffect(() => {
    if (!business || !capabilities.invoicing) return;
    fetchFiscalProfile().then((f) => setFiscalStatus(f?.status || null)).catch(() => {});
  }, [business, capabilities.invoicing, pathname === '/settings']); // eslint-disable-line react-hooks/exhaustive-deps

  const items = [];
  if (capabilities.orders) {
    items.push({ to: '/orders', label: 'Ventas', icon: Icon.cart });
  }
  // Facturas: solo con la facturación digital activa.
  if (capabilities.orders && capabilities.invoicing && fiscalStatus === 'active') {
    items.push({ to: '/invoices', label: 'Facturas', icon: Icon.invoice });
  }
  // Módulos de administración del negocio: para el admin, o para la vendedora
  // con el permiso otorgado en Negocio → Personal.
  const canModule = (name) => capabilities[name] && (isBusinessAdmin || !!permissions?.[name]);
  if (capabilities.customers) {
    items.push({ to: '/customers', label: 'Clientes', icon: Icon.user });
  }
  if (canModule('inventory')) {
    items.push({ to: '/inventory', label: 'Inventario', icon: Icon.box });
  }
  if (canModule('accounts')) {
    items.push({ to: '/accounts', label: 'Cuentas por cobrar/pagar', icon: Icon.ledger, alert: alerts.debts });
  }
  if (canModule('expenses')) {
    items.push({ to: '/expenses', label: 'Gastos', icon: Icon.receipt, alert: alerts.recurring });
  }
  if (canModule('stats')) {
    items.push({ to: '/stats', label: 'Estadísticas', icon: Icon.chart });
  }
  if (canModule('retentions')) {
    items.push({ to: '/retentions', label: 'Retenciones', icon: Icon.doc });
    items.push({ to: '/suppliers', label: 'Proveedores', icon: Icon.people });
  }
  if (isBusinessAdmin && business) {
    items.push({ to: '/settings', label: 'Negocio', icon: Icon.gear });
  }
  if (isAdmin) {
    items.push({ to: '/admin', label: 'Administración', icon: Icon.shield });
  }
  // Las apps de la plataforma. El panel siempre está; el resto aparece según
  // lo que el negocio tenga contratado.
  const apps = [{
    id: 'panel', to: '/', label: 'Panel', short: 'Panel',
    hint: 'Vender, cobrar y cuadrar', icon: Icon.cart,
  }];
  if (canModule('studio')) {
    apps.push({
      id: 'studio', to: '/studio', label: 'Marketing Studio', short: 'Studio',
      hint: 'Fotos de tus productos', icon: Icon.spark,
    });
  }

  // Identidad en el pie: nombre del usuario y, debajo, su correo real o su
  // nombre de usuario (el correo sintético del personal sin correo no se muestra).
  const userName = profile?.full_name || (profile?.username ? `@${profile.username}` : profile?.email);
  const userIdent = profile?.email || (profile?.username ? `@${profile.username}` : '');

  return (
    <div className={`shell${collapsed ? ' sidebar-collapsed' : ''}`}>
      {/* Solo visible en móvil: hamburguesa + marca; la barra lateral se vuelve cajón */}
      <header className="mobile-top no-print">
        <button className="menu-btn" aria-label="Abrir menú" onClick={() => setMenuOpen(true)}>
          <svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
        </button>
        <Brand className="sidebar-brand" />
        <BranchPicker compact />
      </header>
      {menuOpen && <div className="sidebar-backdrop no-print" onClick={() => setMenuOpen(false)} />}
      <aside className={`sidebar no-print${menuOpen ? ' open' : ''}${collapsed ? ' collapsed' : ''}`}>
        <div className="sidebar-top">
          <AppSwitcher apps={apps} mini={collapsed} onPick={() => setMenuOpen(false)} />
          <button type="button" className="sidebar-collapse" onClick={toggleCollapsed}
            title={collapsed ? 'Expandir menú' : 'Contraer menú'}
            aria-label={collapsed ? 'Expandir menú' : 'Contraer menú'}>
            {collapsed ? Icon.chevRight : Icon.chevLeft}
          </button>
        </div>
        <BranchPicker onPicked={() => setMenuOpen(false)} />
        {canModule('cash') && <CashToggle onAction={() => setMenuOpen(false)} />}
        <nav className="sidebar-nav">
          {items.map((it) => (
            <NavLink key={it.to} to={it.to} onClick={() => setMenuOpen(false)} title={it.label}
              className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}>
              <span className="nav-icon">{it.icon}</span>
              <span className="nav-label">{it.label}</span>
              {it.alert > 0 && (
                <span className="nav-alert" title={`${it.alert} por vencer o vencidas`}>{it.alert}</span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="sidebar-user-info">
              <div className="sidebar-user-name">{userName}</div>
              <div className="sidebar-user-biz">{userIdent}</div>
            </div>
            <NavLink to="/account" className="sidebar-gear" title="Configuración de la cuenta"
              aria-label="Configuración de la cuenta" onClick={() => setMenuOpen(false)}>
              {Icon.gear}
            </NavLink>
          </div>
          <button className="btn ghost sm sidebar-logout" onClick={onSignOut} title="Cerrar sesión">
            <span className="logout-icon">{Icon.logout}</span>
            <span className="nav-label">Cerrar sesión</span>
          </button>
        </div>
      </aside>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
