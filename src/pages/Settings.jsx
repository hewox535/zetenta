import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBranch } from '../context/BranchContext';
import { useBranding } from '../context/BrandingContext';
import {
  updateBusinessProfile, setWithholdingSeq,
  fetchTaxonomies, createTaxonomy, deleteTaxonomy, createTerm, updateTerm, deleteTerm,
  fetchBankAccounts, createBankAccount, updateBankAccount, deleteBankAccount,
  uploadStamp, setStampUrl,
  createPaymentMethod, updatePaymentMethod, deletePaymentMethod,
  setCancelPin, hasCancelPin,
  updateOrderSettings, updateBusinessSettings, updateCustomerConfig, setCasheaInitialPercent,
  fetchBranches, createBranch, updateBranch, deleteBranch,
  fetchUserBranches, setUserBranches,
  fetchStaff, createStaff, deleteStaff, setStaffRole, setStaffPermissions,
  updateNotificationPrefs, setCatalogSettings,
  setCashMode,
} from '../lib/api';
import { pushSupported, isPushEnabled, enablePush, disablePush } from '../lib/push';
import { fetchBcvRates } from '../lib/rates';
import { money } from '../lib/calc';
import { useConfirm } from '../components/Confirm';
import ChangeLog from '../components/ChangeLog';
import FiscalSetup from '../components/FiscalSetup';
import { AccountSection } from './Account';
import SessionsSection from '../components/SessionsSection';
import DiscountsManager from '../components/DiscountsManager';

// Iconos limpios para acciones (editar, eliminar, agregar).
const ICON = {
  edit: <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 20h4l10-10-4-4L4 16v4z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/><path d="M13.5 6.5l4 4" fill="none" stroke="currentColor" strokeWidth="1.6"/></svg>,
  trash: <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M6 7l1 12a1 1 0 0 0 1 .9h8a1 1 0 0 0 1-.9L18 7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  plus: <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>,
};

// ¿Pantalla angosta? (en el teléfono la configuración es lista → sección).
function useNarrow(query = '(max-width: 900px)') {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setNarrow(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return narrow;
}

export default function Settings() {
  const { business, capabilities, refreshBusiness, profile, isBusinessAdmin } = useAuth();
  // ?seccion=facturacion abre esa sección directo (enlaces desde Facturas).
  const [params] = useSearchParams();
  const fromUrl = { facturacion: 'invoicing', actividad: 'activity' }[params.get('seccion')];
  const [section, setSection] = useState(fromUrl || (isBusinessAdmin ? 'fiscal' : 'account'));
  // En el teléfono: primero la lista de secciones; al tocar una, se abre.
  const narrow = useNarrow();
  const [mobileOpen, setMobileOpen] = useState(!!fromUrl);
  const openSection = (key) => { setSection(key); setMobileOpen(true); window.scrollTo?.(0, 0); };

  if (!business) {
    return <div className="page"><div className="empty">Tu usuario no tiene un negocio asociado.</div></div>;
  }

  const tabs = [
    // Primero porque es lo único de esta pantalla que puede tocar cualquiera:
    // un vendedor entra aquí a cambiar su clave y no debería tener que pasar
    // por ocho secciones del negocio que ni puede abrir.
    { key: 'account', label: 'Mi cuenta', desc: 'Tu nombre, tu correo y tu contraseña',
      icon: 'M12 11.5a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2zM4.5 20c.9-3.6 3.6-5.5 7.5-5.5s6.6 1.9 7.5 5.5' },
    ...(isBusinessAdmin ? [
    { key: 'fiscal', label: 'Datos fiscales', desc: 'Nombre, RIF, dirección y sello', icon: 'M4 5h16v14H4zM8 9h8M8 13h5' },
    capabilities?.invoicing && { key: 'invoicing', label: 'Facturación', desc: 'Facturas digitales válidas ante el SENIAT', icon: 'M6 3h12v18l-3-1.8-3 1.8-3-1.8L6 21zM9 8h6M9 11.5h6M9 15h3.5' },
    capabilities?.retentions && { key: 'retentions', label: 'Retenciones', desc: 'Numeración de los comprobantes', icon: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6' },
    capabilities?.inventory && { key: 'inventory', label: 'Inventario', desc: 'Categorías, tallas y stock bajo', icon: 'M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10' },
    capabilities?.inventory && { key: 'catalog', label: 'Catálogo', desc: 'Tu tienda en línea y WhatsApp', icon: 'M5 4h14v4H5zM5 8v12h14V8M9 12h6' },
    { key: 'branches', label: 'Sucursales', desc: 'Sucursales y acceso del personal', icon: 'M4 21V9l8-5 8 5v12M9 21v-6h6v6' },
    capabilities?.orders && { key: 'orders', label: 'Ventas', desc: 'Cuentas de cobro, descuentos y caja', icon: 'M4 6h2l2 10h10l2-7H7M10 20h.01M17 20h.01' },
    { key: 'staff', label: 'Personal', desc: 'Usuarios, roles y permisos', icon: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14c2 .8 3 3 3 6' },
    { key: 'sessions', label: 'Sesiones', desc: 'Dispositivos con la sesión abierta', icon: 'M4 5h16v11H4zM9 20h6M12 16v4' },
    { key: 'notifications', label: 'Notificaciones', desc: 'Avisos en este dispositivo', icon: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4' },
    { key: 'activity', label: 'Actividad', desc: 'Quién cambió qué y cuándo', icon: 'M12 8v4l2.5 2.5M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z' },
    ] : []),
  ].filter(Boolean);

  const current = tabs.find((t) => t.key === section) || tabs[0];

  // Teléfono, sin sección abierta: lista de secciones (sin barra con scroll horizontal).
  if (narrow && !mobileOpen) {
    return (
      <div className="page settings-page">
        <header className="page-head">
          <div>
            <h1>Configuración</h1>
            <p className="page-sub">Tu cuenta y los ajustes de {business.name}.</p>
          </div>
        </header>
        <nav className="settings-list card" aria-label="Secciones de configuración">
          {tabs.map((t) => (
            <button key={t.key} type="button" className="settings-list-row" onClick={() => openSection(t.key)}>
              <span className="settings-list-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d={t.icon} /></svg></span>
              <span className="settings-list-text">
                <strong>{t.label}</strong>
                <span>{t.desc}</span>
              </span>
              <svg className="settings-list-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </button>
          ))}
        </nav>
      </div>
    );
  }

  return (
    <div className="page settings-page">
      {narrow ? (
        <header className="page-head settings-mhead">
          <button type="button" className="settings-back" onClick={() => setMobileOpen(false)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
            Configuración
          </button>
          <h1>{current.label}</h1>
        </header>
      ) : (
        <header className="page-head">
          <div>
            <h1>Configuración</h1>
            <p className="page-sub">Tu cuenta y los ajustes de {business.name}.</p>
          </div>
        </header>
      )}

      <div className="settings-layout">
      <nav className="settings-nav" aria-label="Secciones de configuración" hidden={narrow}>
        {tabs.map((t) => (
          <button key={t.key} type="button" className={`settings-tab${section === t.key ? ' active' : ''}`}
            aria-current={section === t.key ? 'page' : undefined}
            onClick={() => setSection(t.key)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={t.icon} /></svg>
            {t.label}
          </button>
        ))}
      </nav>

      <div className="settings-body">

      {section === 'account' && <AccountSection />}
      {section === 'fiscal' && <FiscalSection business={business} refreshBusiness={refreshBusiness} />}
      {section === 'invoicing' && <FiscalSetup business={business} />}
      {section === 'retentions' && <RetentionSection business={business} refreshBusiness={refreshBusiness} />}
      {section === 'inventory' && <InventorySection business={business} refreshBusiness={refreshBusiness} />}
      {section === 'catalog' && <CatalogSection business={business} refreshBusiness={refreshBusiness} />}
      {section === 'branches' && <BranchesSection business={business} />}
      {section === 'orders' && <OrdersSection business={business} refreshBusiness={refreshBusiness} />}
      {section === 'staff' && <StaffSection profile={profile} />}
      {section === 'sessions' && <SessionsSection />}
      {section === 'notifications' && <NotificationsSection />}
      {section === 'activity' && (
        <section className="vsection settings-activity">
          <p className="hint">
            Cada cambio de precios, productos, descuentos, cuentas de cobro, sucursales, personal, configuración,
            gastos y clientes queda aquí con quién lo hizo y cuándo. Los movimientos de stock están en Inventario → Historial.
          </p>
          <ChangeLog mode="activity" />
        </section>
      )}
      </div>
      </div>
    </div>
  );
}

// ---------- Notificaciones push ----------
// La suscripción es por dispositivo/navegador; las preferencias por tipo son
// del usuario (aplican a todos sus dispositivos suscritos).
const NOTIFICATION_TYPES = [
  ['sale', 'Venta registrada', 'Cada vez que alguien de tu negocio registra una venta (no se te avisa de las tuyas).'],
  ['low_stock', 'Stock bajo', 'Cuando una venta deja una variante en o por debajo del umbral de stock bajo.'],
];

function NotificationsSection() {
  const { profile, refreshProfile } = useAuth();
  const [enabled, setEnabled] = useState(null); // null = detectando
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const prefs = profile?.notification_prefs || {};

  useEffect(() => {
    if (!pushSupported()) { setEnabled(false); return; }
    isPushEnabled().then(setEnabled).catch(() => setEnabled(false));
  }, []);

  async function onToggleDevice() {
    setError(null); setBusy(true);
    try {
      if (enabled) { await disablePush(); setEnabled(false); }
      else { await enablePush(profile); setEnabled(true); }
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function onTogglePref(key) {
    setError(null);
    try {
      await updateNotificationPrefs(profile.id, { ...prefs, [key]: prefs[key] === false });
      await refreshProfile();
    } catch (err) { setError(err.message); }
  }

  return (
    <div className="vform">
      <section className="card vsection">
        <h2>Notificaciones</h2>
        {!pushSupported() ? (
          <p className="hint">
            Este navegador no soporta notificaciones push. En iPhone/iPad funciona a partir
            de iOS 16.4 y solo con la app agregada a la pantalla de inicio.
          </p>
        ) : (
          <div className="method-row">
            <div className="module-info">
              <span className="method-name">Este dispositivo</span>
              <span className="muted">Recibir notificaciones del navegador en este dispositivo, aun con la app cerrada.</span>
            </div>
            <button type="button" className={`switch${enabled ? ' on' : ''}`} role="switch"
              aria-checked={!!enabled} disabled={busy || enabled === null} onClick={onToggleDevice}>
              <span className="switch-knob" />
            </button>
          </div>
        )}
        <p className="hint">Qué te avisamos (aplica a todos tus dispositivos con notificaciones activas):</p>
        {NOTIFICATION_TYPES.map(([key, label, hint]) => (
          <div className="method-row" key={key}>
            <div className="module-info">
              <span className="method-name">{label}</span>
              <span className="muted">{hint}</span>
            </div>
            <button type="button" className={`switch${prefs[key] !== false ? ' on' : ''}`} role="switch"
              aria-checked={prefs[key] !== false} onClick={() => onTogglePref(key)}>
              <span className="switch-knob" />
            </button>
          </div>
        ))}
        {error && <div className="form-error">{error}</div>}
      </section>
    </div>
  );
}

// ---------- Datos fiscales ----------
function FiscalSection({ business, refreshBusiness }) {
  const [name, setName] = useState(business.name ?? '');
  const [rif, setRif] = useState(business.rif ?? '');
  const [address, setAddress] = useState(business.fiscal_address ?? '');
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setError(null); setSaved(false); setBusy(true);
    try {
      await updateBusinessProfile({ name: name.trim(), rif: rif.trim().toUpperCase(), fiscalAddress: address.trim() });
      await refreshBusiness();
      setSaved(true);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={onSubmit} className="vform">
      <section className="card vsection">
        <label>Razón social<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
        <label>RIF<input value={rif} onChange={(e) => setRif(e.target.value)} required placeholder="J-313620220" /></label>
        <label>Dirección fiscal<input value={address} onChange={(e) => setAddress(e.target.value)} required /></label>
      </section>
      {error && <div className="form-error">{error}</div>}
      {saved && <div className="form-ok">Datos guardados.</div>}
      <button className="btn primary lg block" disabled={busy}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>
    </form>
  );
}

// ---------- Retenciones ----------
function RetentionSection({ business, refreshBusiness }) {
  const ask = useConfirm();
  const [lastSeq, setLastSeq] = useState(String(business.withholding_seq - 1));
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  // El sello se guarda al momento, no con el botón de abajo: es una imagen, no
  // un campo del formulario.
  async function onPickStamp(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null); setUploading(true);
    try {
      await setStampUrl(await uploadStamp(business.id, file));
      await refreshBusiness();
    } catch (err) { setError(err.message); } finally { setUploading(false); }
  }
  async function onClearStamp() {
    if (!await ask({
      title: '¿Quitar el sello?',
      message: 'Los comprobantes marcados con sello dejarán de mostrarlo hasta que cargues otro.',
      confirmLabel: 'Quitar sello',
    })) return;
    setError(null);
    try { await setStampUrl(''); await refreshBusiness(); }
    catch (err) { setError(err.message); }
  }

  async function onSubmit(e) {
    e.preventDefault();
    setError(null); setSaved(false); setBusy(true);
    try {
      const last = Number(lastSeq);
      if (Number.isInteger(last) && last >= 0 && last !== business.withholding_seq - 1) {
        await setWithholdingSeq(last);
        await refreshBusiness();
      }
      setSaved(true);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={onSubmit} className="vform">
      <section className="card vsection">
        <h2>Numeración de comprobantes</h2>
        <label>
          Último comprobante emitido
          <input type="number" min="0" max="99999999" step="1" value={lastSeq}
            onChange={(e) => setLastSeq(e.target.value)} required />
        </label>
        <p className="hint">
          El próximo comprobante será el Nº {Number.isInteger(Number(lastSeq)) && Number(lastSeq) >= 0
            ? String(Number(lastSeq) + 1).padStart(8, '0')
            : String(business.withholding_seq).padStart(8, '0')}.
          Si ya emitiste retenciones fuera del sistema (por ejemplo, van 137), colócalo aquí y la siguiente será la 138.
        </p>
      </section>
      <section className="card vsection">
        <h2>Sello de la empresa</h2>
        <p className="hint">
          Al emitir o editar un comprobante eliges si lleva el sello; cuando lo lleva, se
          imprime en la esquina inferior derecha. Usa un PNG con el fondo transparente para
          que se vea como un sello puesto sobre el papel y no como un recuadro blanco.
        </p>
        <div className="asset-field">
          <div className="asset-row">
            <span className="asset-preview sello-preview">
              {business.stamp_url
                ? <img src={business.stamp_url} alt="Sello de la empresa" />
                : <span className="asset-empty">Sin sello</span>}
            </span>
            <label className={`btn ghost sm${uploading ? ' disabled' : ''}`}>
              {uploading ? 'Subiendo…' : (business.stamp_url ? 'Cambiar' : 'Subir sello')}
              <input type="file" accept="image/png,image/webp" hidden
                disabled={uploading} onChange={onPickStamp} />
            </label>
            {business.stamp_url && !uploading && (
              <button type="button" className="btn ghost sm" onClick={onClearStamp}>Quitar</button>
            )}
          </div>
        </div>
      </section>
      {error && <div className="form-error">{error}</div>}
      {saved && <div className="form-ok">Datos guardados.</div>}
      <button className="btn primary lg block" disabled={busy}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>
    </form>
  );
}

// ---------- Catálogo público ----------
// El catálogo vive en /catalogo del dominio del negocio. Aquí se publica o se
// oculta, se pone el WhatsApp al que escriben los clientes y se copia el enlace.
function CatalogSection({ business, refreshBusiness }) {
  const { businessId } = useBranding();
  const [enabled, setEnabled] = useState(!!business.catalog_enabled);
  const [whatsapp, setWhatsapp] = useState(business.catalog_whatsapp || '');
  const [tagline, setTagline] = useState(business.catalog_tagline || '');
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  // En el dominio del negocio el enlace es /catalogo; en el de la plataforma
  // se apoya en el slug. Sin ninguno de los dos no hay a dónde apuntar.
  const path = businessId === business.id ? '/catalogo'
    : business.slug ? `/catalogo?tienda=${encodeURIComponent(business.slug)}` : null;
  const link = path ? `${window.location.origin}${path}` : null;

  async function onSubmit(e) {
    e.preventDefault();
    setError(null); setSaved(false); setBusy(true);
    try {
      await setCatalogSettings({ enabled, whatsapp, tagline });
      await refreshBusiness();
      setSaved(true);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { /* sin portapapeles */ }
  }

  return (
    <form onSubmit={onSubmit} className="vform">
      <section className="card vsection">
        <h2>Catálogo público</h2>
        <p className="hint">
          Una vitrina con la marca de tu negocio para compartir con tus clientes: ven tus productos,
          sus variantes y si están <strong>disponibles o agotados</strong>. Nunca se muestran
          cantidades de stock, costos ni notas internas.
        </p>
        <PermSwitch label="Publicar el catálogo" hint="Apagado, el enlace muestra que el catálogo no está disponible."
          on={enabled} onToggle={() => { setEnabled((v) => !v); setSaved(false); }} />
      </section>

      <section className="card vsection">
        <h2>Contacto y portada</h2>
        <label>
          WhatsApp de ventas
          <input type="tel" inputMode="tel" placeholder="584141234567" value={whatsapp}
            onChange={(e) => { setWhatsapp(e.target.value); setSaved(false); }} />
        </label>
        <p className="hint">
          Con código de país y sin signos (Venezuela: 58 + número sin el 0). Con él, cada producto muestra
          el botón “Pedir por WhatsApp” con el producto y la variante ya escritos.
        </p>
        <label>
          Frase bajo el título
          <input type="text" maxLength={140} placeholder="Ropa para cada momento" value={tagline}
            onChange={(e) => { setTagline(e.target.value); setSaved(false); }} />
        </label>
      </section>

      <section className="card vsection">
        <h2>Enlace para compartir</h2>
        {link ? (
          <>
            <div className="asset-row">
              <input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Enlace del catálogo" />
              <button type="button" className="btn ghost sm" onClick={copy}>{copied ? 'Copiado' : 'Copiar'}</button>
              <a className="btn ghost sm" href={link} target="_blank" rel="noreferrer">Abrir</a>
            </div>
            <p className="hint">
              {enabled && business.catalog_enabled ? 'Listo para compartir.' : 'Guarda con el catálogo publicado para que el enlace funcione.'}
            </p>
          </>
        ) : (
          <p className="hint">Este negocio aún no tiene dominio ni subdominio configurado; pídele al administrador de la plataforma que lo asigne para generar el enlace.</p>
        )}
      </section>

      {error && <div className="form-error">{error}</div>}
      {saved && <div className="form-ok">Catálogo actualizado.</div>}
      <button className="btn primary lg block" disabled={busy}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>
    </form>
  );
}

// ---------- Inventario: umbral de stock bajo + categorías + variaciones ----------
function InventorySection({ business, refreshBusiness }) {
  const ask = useConfirm();
  const [taxonomies, setTaxonomies] = useState([]);
  const [newCat, setNewCat] = useState('');
  const [newVar, setNewVar] = useState('');
  const [taxError, setTaxError] = useState(null);

  const [lowPct, setLowPct] = useState(String(business.low_stock_percent ?? 20));
  const [lowBusy, setLowBusy] = useState(false);
  const [lowSaved, setLowSaved] = useState(false);
  const [lowError, setLowError] = useState(null);

  useEffect(() => { fetchTaxonomies().then(setTaxonomies).catch((e) => setTaxError(e.message)); }, []);

  async function saveLowStock() {
    setLowError(null); setLowSaved(false); setLowBusy(true);
    try {
      await updateBusinessSettings({
        foreignDiscountPercent: business.foreign_discount_percent ?? 0,
        lowStockPercent: Number(lowPct) || 0,
      });
      await refreshBusiness();
      setLowSaved(true);
    } catch (e) { setLowError(e.message); } finally { setLowBusy(false); }
  }

  async function onAddTaxonomy(kind) {
    const name = (kind === 'variant' ? newVar : newCat).trim();
    if (!name) return;
    setTaxError(null);
    try {
      const created = await createTaxonomy(business.id, name, kind);
      setTaxonomies((prev) => [...prev, created]);
      if (kind === 'variant') setNewVar(''); else setNewCat('');
    } catch (e) {
      setTaxError(e.message.includes('duplicate') ? `Ya existe algo llamado "${name}".` : e.message);
    }
  }
  async function onDeleteTaxonomy(t) {
    const what = t.kind === 'variant' ? 'el eje de variación' : 'la categoría';
    if (!await ask({ title: `¿Eliminar ${what} "${t.name}"?`, message: 'Se eliminan todos sus valores y los productos perderán esa clasificación.', confirmLabel: 'Eliminar' })) return;
    try {
      await deleteTaxonomy(t.id);
      setTaxonomies((prev) => prev.filter((x) => x.id !== t.id));
    } catch (e) { setTaxError(e.message); }
  }
  async function onDeleteTerm(t, term) {
    if (!await ask({ title: `¿Eliminar "${term.name}" de ${t.name}?`, message: 'Se quitará de los productos que lo usan.', confirmLabel: 'Eliminar' })) return;
    try {
      await deleteTerm(term.id);
      setTaxonomies((prev) => prev.map((x) => (
        x.id === t.id ? { ...x, taxonomy_terms: x.taxonomy_terms.filter((y) => y.id !== term.id) } : x
      )));
    } catch (e) { setTaxError(e.message); }
  }
  async function onAddTerm(t, name) {
    const value = name.trim();
    if (!value) return;
    setTaxError(null);
    try {
      const created = await createTerm(t.id, value);
      setTaxonomies((prev) => prev.map((x) => (
        x.id === t.id ? { ...x, taxonomy_terms: [...x.taxonomy_terms, created] } : x
      )));
    } catch (e) {
      setTaxError(e.message.includes('duplicate') ? `"${value}" ya existe en ${t.name}.` : e.message);
    }
  }
  async function onRenameTerm(t, term, name) {
    const value = name.trim();
    if (!value || value === term.name) return;
    setTaxError(null);
    try {
      const updated = await updateTerm(term.id, value);
      setTaxonomies((prev) => prev.map((x) => (
        x.id === t.id ? { ...x, taxonomy_terms: x.taxonomy_terms.map((y) => (y.id === term.id ? updated : y)) } : x
      )));
    } catch (e) {
      setTaxError(e.message.includes('duplicate') ? `"${value}" ya existe en ${t.name}.` : e.message);
    }
  }

  return (
    <div className="vform">
    <section className="card vsection">
      <h2>Alerta de stock bajo</h2>
      <p className="hint">
        Se marca una variante como stock bajo cuando su existencia cae al porcentaje
        indicado de su <strong>stock objetivo</strong> (el objetivo se define por
        variante en Inventario). Las variantes sin objetivo no generan alerta.
      </p>
      <label className="short">
        Umbral (%)
        <input type="number" min="0" max="100" step="1" value={lowPct}
          onChange={(e) => setLowPct(e.target.value)} />
      </label>
      {lowError && <div className="form-error">{lowError}</div>}
      {lowSaved && <div className="form-ok">Umbral guardado.</div>}
      <button type="button" className="btn primary" disabled={lowBusy} onClick={saveLowStock}>
        {lowBusy ? 'Guardando…' : 'Guardar umbral'}
      </button>
    </section>

    <TaxGroup
      title="Categorías de productos"
      hint="Cómo clasificas el producto (Marca, Modelo, Categoría…). Aparecen como campos al crear/editar un producto."
      taxonomies={taxonomies.filter((t) => t.kind !== 'variant')}
      placeholder="Categoría, Marca, Modelo…"
      addLabel="Nueva categoría"
      value={newCat} onChange={setNewCat} onAdd={() => onAddTaxonomy('category')}
      onDeleteTaxonomy={onDeleteTaxonomy} onAddTerm={onAddTerm} onRenameTerm={onRenameTerm} onDeleteTerm={onDeleteTerm}
    />

    <TaxGroup
      title="Variaciones (ejes)"
      hint="Por qué varía un producto (Color, Talla…) y sus valores. Al crear un producto eliges por cuáles varía y agregas cada combinación con su stock."
      taxonomies={taxonomies.filter((t) => t.kind === 'variant')}
      placeholder="Color, Talla…"
      addLabel="Nuevo eje de variación"
      value={newVar} onChange={setNewVar} onAdd={() => onAddTaxonomy('variant')}
      onDeleteTaxonomy={onDeleteTaxonomy} onAddTerm={onAddTerm} onRenameTerm={onRenameTerm} onDeleteTerm={onDeleteTerm}
    />

    {taxError && <div className="form-error">{taxError}</div>}
    </div>
  );
}

// Grupo reutilizable de taxonomías con gestión de valores (agregar/editar/eliminar).
function TaxGroup({ title, hint, taxonomies, placeholder, addLabel, value, onChange, onAdd, onDeleteTaxonomy, onAddTerm, onRenameTerm, onDeleteTerm }) {
  const [newVals, setNewVals] = useState({});      // { taxId: 'texto' }
  const [editing, setEditing] = useState(null);    // { termId, text }
  const setVal = (id, v) => setNewVals((s) => ({ ...s, [id]: v }));

  return (
    <section className="card vsection tax-section">
      <h2>{title}</h2>
      <p className="hint">{hint}</p>
      {taxonomies.length === 0 && <p className="hint">Aún no hay nada aquí.</p>}
      {taxonomies.map((t) => (
        <div className="tax-row" key={t.id}>
          <div className="tax-head">
            <strong>{t.name}</strong>
            <button type="button" className="btn danger sm" onClick={() => onDeleteTaxonomy(t)}>Eliminar</button>
          </div>
          <div className="chips">
            {t.taxonomy_terms.length === 0 && <span className="hint">Sin valores todavía.</span>}
            {[...t.taxonomy_terms].sort((a, b) => a.name.localeCompare(b.name)).map((term) => (
              editing?.termId === term.id ? (
                <span className="chip editing" key={term.id}>
                  <input autoFocus value={editing.text}
                    onChange={(e) => setEditing({ termId: term.id, text: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') { e.preventDefault(); onRenameTerm(t, term, editing.text); setEditing(null); }
                      if (e.key === 'Escape') setEditing(null);
                    }}
                    onBlur={() => { onRenameTerm(t, term, editing.text); setEditing(null); }} />
                </span>
              ) : (
                <span className="chip" key={term.id}>
                  <button type="button" className="chip-name" title="Editar valor"
                    onClick={() => setEditing({ termId: term.id, text: term.name })}>{term.name}</button>
                  <button type="button" aria-label={`Eliminar ${term.name}`} onClick={() => onDeleteTerm(t, term)}>×</button>
                </span>
              )
            ))}
          </div>
          <div className="tax-add-term">
            <input value={newVals[t.id] || ''} placeholder={`Agregar valor a ${t.name}…`}
              onChange={(e) => setVal(t.id, e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onAddTerm(t, newVals[t.id] || ''); setVal(t.id, ''); } }} />
            <button type="button" className="btn sm" onClick={() => { onAddTerm(t, newVals[t.id] || ''); setVal(t.id, ''); }}>+ Valor</button>
          </div>
        </div>
      ))}
      <div className="inline-form">
        <label>
          {addLabel}
          <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onAdd(); } }} />
        </label>
        <div className="inline-form-actions">
          <button type="button" className="btn" onClick={onAdd}>Agregar</button>
        </div>
      </div>
    </section>
  );
}

// ---------- Ventas: tasa de cambio + descuento + cuentas bancarias ----------
function OrdersSection({ business, refreshBusiness }) {
  const cfg = business.rate_config || { mode: 'bcv', currency: 'USD' };
  const [mode, setMode] = useState(cfg.mode || 'bcv');
  const [currency, setCurrency] = useState(cfg.currency || 'USD');
  const [manual, setManual] = useState(cfg.mode === 'manual' ? String(cfg.value ?? '') : '');
  const [bcv, setBcv] = useState(null);
  const [rateSaved, setRateSaved] = useState(false);
  const [rateBusy, setRateBusy] = useState(false);
  const [rateError, setRateError] = useState(null);

  const [discount, setDiscount] = useState(String(business.foreign_discount_percent ?? 0));
  const [localDiscount, setLocalDiscount] = useState(String(business.local_discount_percent ?? 0));
  const [discBusy, setDiscBusy] = useState(false);
  const [discSaved, setDiscSaved] = useState(false);
  const [discError, setDiscError] = useState(null);

  const [custCfg, setCustCfg] = useState(business.customer_config || {});
  const [custError, setCustError] = useState(null);

  async function saveCustCfg(next) {
    setCustError(null);
    setCustCfg(next); // optimista; se revierte si falla
    try {
      const updated = await updateCustomerConfig(next);
      setCustCfg(updated.customer_config || {});
      await refreshBusiness();
    } catch (e) {
      setCustError(e.message);
      setCustCfg(business.customer_config || {});
    }
  }

  useEffect(() => {
    fetchBcvRates().then(setBcv).catch(() => {});
  }, []);

  async function saveDiscount() {
    setDiscError(null); setDiscSaved(false); setDiscBusy(true);
    try {
      await updateBusinessSettings({
        foreignDiscountPercent: Number(discount) || 0,
        localDiscountPercent: Number(localDiscount) || 0,
        lowStockPercent: business.low_stock_percent ?? 20,
      });
      await refreshBusiness();
      setDiscSaved(true);
    } catch (e) { setDiscError(e.message); } finally { setDiscBusy(false); }
  }

  async function saveRate() {
    setRateError(null); setRateSaved(false); setRateBusy(true);
    try {
      const rateConfig = mode === 'manual'
        ? { mode: 'manual', value: Number(manual) || 0 }
        : { mode: 'bcv', currency };
      await updateOrderSettings(rateConfig);
      await refreshBusiness();
      setRateSaved(true);
    } catch (e) { setRateError(e.message); } finally { setRateBusy(false); }
  }

  return (
    <div className="vform">
      <section className="card vsection">
        <h2>Tasa de cambio</h2>
        <p className="hint">Cómo se calculan los bolívares a partir de los precios en dólares.</p>
        <label className="radio-row">
          <input type="radio" name="ratemode" checked={mode === 'bcv'} onChange={() => setMode('bcv')} />
          <span>Tasa oficial del BCV (automática)</span>
        </label>
        {mode === 'bcv' && (
          <div className="rate-currency">
            <label className="radio-row inline">
              <input type="radio" name="cur" checked={currency === 'USD'} onChange={() => setCurrency('USD')} />
              <span>Dólar {bcv?.USD ? `· ${money(bcv.USD)} Bs` : ''}</span>
            </label>
            <label className="radio-row inline">
              <input type="radio" name="cur" checked={currency === 'EUR'} onChange={() => setCurrency('EUR')} />
              <span>Euro {bcv?.EUR ? `· ${money(bcv.EUR)} Bs` : ''}</span>
            </label>
          </div>
        )}
        <label className="radio-row">
          <input type="radio" name="ratemode" checked={mode === 'manual'} onChange={() => setMode('manual')} />
          <span>Tasa manual</span>
        </label>
        {mode === 'manual' && (
          <label>
            Bolívares por 1 dólar
            <input inputMode="decimal" value={manual} onChange={(e) => setManual(e.target.value)} placeholder="40,00" />
          </label>
        )}
        {rateError && <div className="form-error">{rateError}</div>}
        {rateSaved && <div className="form-ok">Tasa actualizada.</div>}
        <button type="button" className="btn primary" disabled={rateBusy} onClick={saveRate}>
          {rateBusy ? 'Guardando…' : 'Guardar tasa'}
        </button>
      </section>

      <section className="card vsection">
        <h2>Descuentos de contado</h2>
        <p className="hint">
          Descuento para quien paga de contado, según la moneda. Se aplica solo a la parte de la
          venta que se paga con esa moneda y se calcula sobre el saldo que se liquida con ella.
          Las ventas con Cashea van a precio de lista, sin estos descuentos.
        </p>
        <div className="disc-grid">
          <label>
            En divisa (%)
            <input type="number" min="0" max="99" step="0.5" value={discount}
              onChange={(e) => setDiscount(e.target.value)} placeholder="0" />
            <span className="field-hint">Efectivo en dólares, Zelle, USDT…</span>
          </label>
          <label>
            En bolívares (%)
            <input type="number" min="0" max="99" step="0.5" value={localDiscount}
              onChange={(e) => setLocalDiscount(e.target.value)} placeholder="0" />
            <span className="field-hint">Pago móvil, transferencia, punto…</span>
          </label>
        </div>
        {(Number(discount) > 0 || Number(localDiscount) > 0) && (
          <p className="hint">
            Ejemplo: un producto de $100 queda en{' '}
            <strong>${(100 * (1 - (Number(localDiscount) || 0) / 100)).toFixed(2)}</strong> pagando en bolívares y en{' '}
            <strong>${(100 * (1 - (Number(discount) || 0) / 100)).toFixed(2)}</strong> pagando en divisa.
          </p>
        )}
        {discError && <div className="form-error">{discError}</div>}
        {discSaved && <div className="form-ok">Descuentos guardados.</div>}
        <button type="button" className="btn primary" disabled={discBusy} onClick={saveDiscount}>
          {discBusy ? 'Guardando…' : 'Guardar descuentos'}
        </button>
      </section>

      <DiscountsManager business={business} />

      <CasheaSection business={business} refreshBusiness={refreshBusiness} />

      {business.capabilities?.cash && <CashModeSection business={business} refreshBusiness={refreshBusiness} />}

      <CancelPinSection />

      <section className="card vsection">
        <h2>Cliente en la venta</h2>
        <p className="hint">
          Qué exige el punto de venta al finalizar. El nombre siempre es obligatorio al
          crear un cliente nuevo; documento y teléfono aplican al crearlo desde el POS.
        </p>
        {[
          ['required', 'Cliente obligatorio', 'No se puede finalizar una venta sin elegir o crear el cliente.', custCfg.required,
            () => saveCustCfg({ ...custCfg, required: !custCfg.required })],
          ['document', 'Documento obligatorio', 'Cédula/RIF requerido al crear el cliente en el POS.', custCfg.fields?.document,
            () => saveCustCfg({ ...custCfg, fields: { ...custCfg.fields, document: !custCfg.fields?.document } })],
          ['phone', 'Teléfono obligatorio', 'Teléfono requerido al crear el cliente en el POS.', custCfg.fields?.phone,
            () => saveCustCfg({ ...custCfg, fields: { ...custCfg.fields, phone: !custCfg.fields?.phone } })],
        ].map(([key, label, hint, on, onToggle]) => (
          <div className="method-row" key={key}>
            <div className="module-info">
              <span className="method-name">{label}</span>
              <span className="muted">{hint}</span>
            </div>
            <button type="button" className={`switch${on ? ' on' : ''}`} role="switch" aria-checked={!!on} onClick={onToggle}>
              <span className="switch-knob" />
            </button>
          </div>
        ))}
        {custError && <div className="form-error">{custError}</div>}
      </section>

      <BankAccountsManager business={business} />
    </div>
  );
}

// ---------- Caja: cierre del día (siempre abierta) o turnos ----------
const CASH_MODES = [
  ['daily', 'Cierre del día', 'La caja está siempre abierta. Al final del día se hace el cierre con el conteo del efectivo; la del día siguiente se abre sola con lo que quedó.'],
  ['shift', 'Abrir y cerrar caja', 'Cada turno se abre declarando el fondo inicial y se cierra con el conteo. Lo que se venda con la caja cerrada no entra en ningún cierre.'],
];
function CashModeSection({ business, refreshBusiness }) {
  const mode = business.cash_mode || 'daily';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function pick(next) {
    if (next === mode || busy) return;
    setBusy(true); setError(null);
    try { await setCashMode(next); await refreshBusiness(); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return (
    <section className="card vsection">
      <h2>Caja</h2>
      <p className="hint">Cómo se cuadra la caja de cada sucursal. Se puede cambiar en cualquier momento; los cierres anteriores no cambian.</p>
      <div className="cash-mode-opts" role="radiogroup" aria-label="Modo de caja">
        {CASH_MODES.map(([k, title, hint]) => (
          <button key={k} type="button" role="radio" aria-checked={mode === k} disabled={busy}
            className={`cash-mode-opt${mode === k ? ' on' : ''}`} onClick={() => pick(k)}>
            <span className="cash-mode-radio" aria-hidden="true" />
            <span className="cash-mode-text">
              <strong>{title}{k === 'daily' && <span className="cash-mode-tag">Recomendado</span>}</strong>
              <span className="muted">{hint}</span>
            </span>
          </button>
        ))}
      </div>
      {error && <div className="form-error">{error}</div>}
    </section>
  );
}

// ---------- PIN de seguridad: autoriza cancelar una venta ----------
// Cashea: inicial que trae el POS al elegirlo. Solo aparece si el negocio
// tiene un método de pago Cashea configurado en sus cuentas.
function CasheaSection({ business, refreshBusiness }) {
  const [hasCashea, setHasCashea] = useState(false);
  const [pct, setPct] = useState(String(business.cashea_initial_percent ?? 40));
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchBankAccounts()
      .then((a) => setHasCashea(a.some((x) => (x.payment_methods || []).some((m) => m.kind === 'cashea'))))
      .catch(() => {});
  }, []);
  if (!hasCashea) return null;

  async function save() {
    setBusy(true); setError(null); setSaved(false);
    try { await setCasheaInitialPercent(pct); await refreshBusiness(); setSaved(true); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  return (
    <section className="card vsection">
      <h2>Cashea</h2>
      <p className="hint">
        Inicial que aparece ya puesta al elegir Cashea en una venta. El estándar de Cashea es 40%;
        en cada venta se puede cambiar si la app de Cashea indica otro porcentaje.
      </p>
      <label className="short">
        Inicial por defecto (%)
        <input type="number" min="1" max="99" step="1" value={pct} onChange={(e) => setPct(e.target.value)} />
      </label>
      {error && <div className="form-error">{error}</div>}
      {saved && <div className="form-ok">Inicial guardada.</div>}
      <button type="button" className="btn primary" disabled={busy || !(Number(pct) > 0 && Number(pct) < 100)} onClick={save}>
        {busy ? 'Guardando…' : 'Guardar inicial'}
      </button>
    </section>
  );
}

function CancelPinSection() {
  const [has, setHas] = useState(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => { hasCancelPin().then(setHas).catch(() => setHas(false)); }, []);

  async function save(e) {
    e.preventDefault();
    setBusy(true); setError(null); setSaved(false);
    try {
      await setCancelPin(pin.trim());
      setHas(!!pin.trim());
      setPin('');
      setSaved(true);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <section className="card vsection">
      <h2>PIN de seguridad</h2>
      <p className="hint">
        Una venta hecha por error se cancela desde el historial: los productos vuelven al
        inventario y queda registrado quién la canceló. Para hacerlo hace falta este PIN.
        Se guarda cifrado: ni aquí se puede volver a ver, solo cambiarlo.
      </p>
      <form onSubmit={save} className="vform">
        <label>
          {has ? 'Nuevo PIN' : 'PIN'}
          <input type="password" inputMode="numeric" autoComplete="new-password"
            value={pin} onChange={(e) => setPin(e.target.value)} placeholder="4 a 8 dígitos" />
          <span className="field-hint">
            {has === null ? '' : has
              ? 'Ya hay un PIN configurado. Escribe uno nuevo para reemplazarlo, o guarda vacío para quitarlo (nadie podrá cancelar ventas).'
              : 'Sin PIN no se pueden cancelar ventas.'}
          </span>
        </label>
        {error && <div className="form-error">{error}</div>}
        {saved && <div className="form-ok">PIN guardado.</div>}
        <button className="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar PIN'}</button>
      </form>
    </section>
  );
}

// ---------- Cuentas bancarias: cada cuenta agrupa métodos y reporta su ingreso ----------
function BankAccountsManager({ business }) {
  const ask = useConfirm();
  const [accounts, setAccounts] = useState([]);
  const [error, setError] = useState(null);
  const [aName, setAName] = useState('');
  const [aCurrency, setACurrency] = useState('VES');
  const [mDraft, setMDraft] = useState({});         // { accountId: { name, description } }
  const [edit, setEdit] = useState(null);           // { kind:'account'|'method', id, name, description }

  useEffect(() => { fetchBankAccounts().then(setAccounts).catch((e) => setError(e.message)); }, []);

  const patchAccount = (id, fn) => setAccounts((prev) => prev.map((x) => (x.id === id ? fn(x) : x)));
  const draftOf = (id) => mDraft[id] || { name: '', description: '' };
  const setDraft = (id, k, v) => setMDraft((d) => ({ ...d, [id]: { ...draftOf(id), [k]: v } }));

  async function addAccount() {
    const name = aName.trim(); if (!name) return;
    setError(null);
    try {
      const created = await createBankAccount(business.id, { name, currency: aCurrency });
      setAccounts((prev) => [...prev, { ...created, payment_methods: created.payment_methods || [] }]);
      setAName(''); setACurrency('VES');
    } catch (e) { setError(e.message); }
  }
  async function toggleAccount(a) {
    try { const u = await updateBankAccount(a.id, { active: !a.active });
      patchAccount(a.id, (x) => ({ ...u, payment_methods: x.payment_methods }));
    } catch (e) { setError(e.message); }
  }
  // Las cuentas de efectivo son las que se cuentan en el arqueo del cierre de
  // caja; las demás solo quedan como referencia de lo que entró por ahí.
  async function toggleCash(a) {
    try { const u = await updateBankAccount(a.id, { is_cash: !a.is_cash });
      patchAccount(a.id, (x) => ({ ...u, payment_methods: x.payment_methods }));
    } catch (e) { setError(e.message); }
  }
  async function saveAccountEdit() {
    const name = (edit.name || '').trim(); if (!name) { setEdit(null); return; }
    try { const u = await updateBankAccount(edit.id, { name });
      patchAccount(edit.id, (x) => ({ ...u, payment_methods: x.payment_methods }));
    } catch (e) { setError(e.message); } finally { setEdit(null); }
  }
  async function removeAccount(a) {
    if (!await ask({ title: `¿Eliminar la cuenta "${a.name}"?`, message: 'Se eliminan sus métodos de pago. Las ventas ya registradas conservan su información.', confirmLabel: 'Eliminar cuenta' })) return;
    try { await deleteBankAccount(a.id); setAccounts((prev) => prev.filter((x) => x.id !== a.id)); }
    catch (e) { setError(e.message); }
  }
  async function addMethod(a) {
    const d = draftOf(a.id); const name = d.name.trim(); if (!name) return;
    setError(null);
    try {
      const created = await createPaymentMethod(business.id, a.id, { name, description: d.description.trim(), currency: a.currency });
      patchAccount(a.id, (x) => ({ ...x, payment_methods: [...(x.payment_methods || []), created] }));
      setMDraft((m) => ({ ...m, [a.id]: { name: '', description: '' } }));
    } catch (e) { setError(e.message); }
  }
  async function saveMethodEdit(a) {
    const name = (edit.name || '').trim(); if (!name) { setEdit(null); return; }
    try { const u = await updatePaymentMethod(edit.id, {
        name, description: (edit.description || '').trim(), kind: edit.cashea ? 'cashea' : 'normal',
      });
      patchAccount(a.id, (x) => ({ ...x, payment_methods: x.payment_methods.map((y) => (y.id === edit.id ? u : y)) }));
    } catch (e) { setError(e.message); } finally { setEdit(null); }
  }
  async function removeMethod(a, m) {
    if (!await ask({ title: `¿Eliminar el método "${m.name}"?`, message: 'Dejará de aparecer al cobrar.', confirmLabel: 'Eliminar método' })) return;
    try { await deletePaymentMethod(m.id);
      patchAccount(a.id, (x) => ({ ...x, payment_methods: x.payment_methods.filter((y) => y.id !== m.id) }));
    } catch (e) { setError(e.message); }
  }

  return (
    <section className="card vsection">
      <h2>Cuentas bancarias</h2>
      <p className="hint">
        Cada cuenta agrupa sus métodos de pago (transferencia, pago móvil…). Así sabes
        cuánto entra a cada cuenta. Si una cuenta no tiene métodos, la cuenta misma se
        usa como forma de pago al cobrar.
      </p>
      <p className="hint">
        Marca como <strong>efectivo</strong> las cuentas que son dinero en mano: son las que se
        cuentan al cerrar la caja. Las demás quedan en el cierre como referencia de lo que
        entró por ese medio.
      </p>
      <p className="hint">
        Un método marcado como <strong>compra a cuotas (Cashea)</strong> es el que recibe la parte
        que financia Cashea: al cobrar eliges el nivel del cliente y el POS deja ahí el resto de
        la inicial. Esa parte no recibe el descuento por pago en divisa.
      </p>
      <div className="acct-list">
        {accounts.map((a) => (
          <div className={`acct${a.active ? '' : ' inactive'}`} key={a.id}>
            <div className="acct-head">
              {edit?.kind === 'account' && edit.id === a.id ? (
                <input autoFocus value={edit.name}
                  onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                  onKeyDown={(e) => { if (e.key === 'Enter') saveAccountEdit(); if (e.key === 'Escape') setEdit(null); }}
                  onBlur={saveAccountEdit} />
              ) : (
                <div className="acct-title">
                  <strong>{a.name}</strong>
                  <span className="badge adjustment">{a.currency === 'USD' ? 'Dólares' : 'Bolívares'}</span>
                  <label className="acct-cash" title="Se cuenta al cerrar la caja">
                    <input type="checkbox" checked={!!a.is_cash} onChange={() => toggleCash(a)} />
                    Efectivo
                  </label>
                </div>
              )}
              <div className="acct-actions">
                <button type="button" className={`switch${a.active ? ' on' : ''}`} role="switch"
                  aria-checked={a.active} title={a.active ? 'Activa' : 'Inactiva'}
                  onClick={() => toggleAccount(a)}><span className="switch-knob" /></button>
                <button type="button" className="icon-btn" title="Editar cuenta"
                  onClick={() => setEdit({ kind: 'account', id: a.id, name: a.name })}>{ICON.edit}</button>
                <button type="button" className="icon-btn danger" title="Eliminar cuenta"
                  onClick={() => removeAccount(a)}>{ICON.trash}</button>
              </div>
            </div>

            <div className="acct-methods">
              {(a.payment_methods || []).map((m) => (
                edit?.kind === 'method' && edit.id === m.id ? (
                  <div className="acct-method editing" key={m.id}>
                    <input autoFocus placeholder="Método" value={edit.name}
                      onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
                    <input placeholder="Descripción (opcional)" value={edit.description}
                      onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
                    <label className="acct-method-kind">
                      <input type="checkbox" checked={!!edit.cashea}
                        onChange={(e) => setEdit({ ...edit, cashea: e.target.checked })} />
                      Compra a cuotas (Cashea)
                    </label>
                    <button type="button" className="btn sm" onClick={() => saveMethodEdit(a)}>Guardar</button>
                    <button type="button" className="btn ghost sm" onClick={() => setEdit(null)}>Cancelar</button>
                  </div>
                ) : (
                  <div className="acct-method" key={m.id}>
                    <div className="acct-method-info">
                      <span className="acct-method-name">
                        {m.name}
                        {m.kind === 'cashea' && <span className="badge adjustment">Cuotas</span>}
                      </span>
                      {m.description && <span className="muted">{m.description}</span>}
                    </div>
                    <div className="acct-method-actions">
                      <button type="button" className="icon-btn" title="Editar método"
                        onClick={() => setEdit({ kind: 'method', id: m.id, name: m.name,
                          description: m.description || '', cashea: m.kind === 'cashea' })}>{ICON.edit}</button>
                      <button type="button" className="icon-btn danger" title="Eliminar método"
                        onClick={() => removeMethod(a, m)}>{ICON.trash}</button>
                    </div>
                  </div>
                )
              ))}
              <div className="acct-add-method">
                <input placeholder="Agregar método (transferencia, pago móvil…)" value={draftOf(a.id).name}
                  onChange={(e) => setDraft(a.id, 'name', e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addMethod(a); } }} />
                <input placeholder="Descripción (opcional)" value={draftOf(a.id).description}
                  onChange={(e) => setDraft(a.id, 'description', e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addMethod(a); } }} />
                <button type="button" className="btn sm" onClick={() => addMethod(a)}>{ICON.plus} Método</button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="inline-form">
        <label>Nueva cuenta<input value={aName} onChange={(e) => setAName(e.target.value)}
          placeholder="Banesco Bs, Zelle, Efectivo $…"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addAccount(); } }} /></label>
        <label className="short">Moneda
          <select value={aCurrency} onChange={(e) => setACurrency(e.target.value)}>
            <option value="VES">Bolívares</option>
            <option value="USD">Dólares</option>
          </select>
        </label>
        <div className="inline-form-actions">
          <button type="button" className="btn" onClick={addAccount}>Agregar cuenta</button>
        </div>
      </div>
      {error && <div className="form-error">{error}</div>}
    </section>
  );
}

// ---------- Sucursales: alta/edición + acceso del personal ----------
function BranchesSection({ business }) {
  const ask = useConfirm();
  const { reload } = useBranch();
  const [branches, setBranches] = useState([]);
  const [staff, setStaff] = useState([]);
  const [access, setAccess] = useState({});   // userId -> { all, ids:Set }
  const [error, setError] = useState(null);
  const [bName, setBName] = useState('');
  const [bAddr, setBAddr] = useState('');
  const [edit, setEdit] = useState(null);     // { id, name, address }

  const loadAccess = () => Promise.all([fetchStaff(), fetchUserBranches()]).then(([s, ub]) => {
    setStaff(s.filter((u) => u.role !== 'platform_admin'));
    const map = {};
    s.forEach((u) => { map[u.id] = { all: u.all_branches !== false, ids: new Set(ub.filter((x) => x.user_id === u.id).map((x) => x.branch_id)) }; });
    setAccess(map);
  });

  useEffect(() => {
    fetchBranches().then(setBranches).catch((e) => setError(e.message));
    loadAccess().catch(() => {});
  }, []);

  async function addBranch() {
    const name = bName.trim(); if (!name) return;
    setError(null);
    try {
      const created = await createBranch(business.id, { name, address: bAddr.trim() });
      setBranches((prev) => [...prev, created]); setBName(''); setBAddr(''); reload();
    } catch (e) { setError(e.message); }
  }
  async function saveEdit() {
    const name = (edit.name || '').trim(); if (!name) { setEdit(null); return; }
    try {
      const u = await updateBranch(edit.id, { name, address: (edit.address || '').trim() });
      setBranches((prev) => prev.map((x) => (x.id === edit.id ? u : x))); reload();
    } catch (e) { setError(e.message); } finally { setEdit(null); }
  }
  async function toggleActive(b) {
    try { const u = await updateBranch(b.id, { active: !b.active });
      setBranches((prev) => prev.map((x) => (x.id === b.id ? u : x))); reload();
    } catch (e) { setError(e.message); }
  }
  async function removeBranch(b) {
    if (b.is_default) { setError('No se puede eliminar la sucursal principal.'); return; }
    if (!await ask({ title: `¿Eliminar la sucursal "${b.name}"?`, message: 'Su stock y su historial se eliminan.', confirmLabel: 'Eliminar sucursal' })) return;
    try { await deleteBranch(b.id); setBranches((prev) => prev.filter((x) => x.id !== b.id)); reload(); }
    catch (e) { setError(e.message); }
  }

  const setUserAll = (uid, all) => setAccess((a) => ({ ...a, [uid]: { ...a[uid], all } }));
  const toggleUserBranch = (uid, bid) => setAccess((a) => {
    const ids = new Set(a[uid].ids); if (ids.has(bid)) ids.delete(bid); else ids.add(bid);
    return { ...a, [uid]: { ...a[uid], ids } };
  });
  async function saveAccess(u) {
    const a = access[u.id];
    setError(null);
    try { await setUserBranches(u.id, a.all, [...a.ids]); await loadAccess(); }
    catch (e) { setError(e.message); }
  }

  return (
    <div className="vform">
      <section className="card vsection">
        <h2>Sucursales</h2>
        <p className="hint">
          Cada sucursal tiene su propio stock. El stock total de un producto es la suma de todas las
          sucursales. En Inventario puedes trasladar stock entre ellas.
        </p>
        <div className="acct-list">
          {branches.map((b) => (
            <div className="acct" key={b.id}>
              <div className="acct-head">
                {edit?.id === b.id ? (
                  <div className="acct-method editing" style={{ flex: 1 }}>
                    <input autoFocus value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Nombre" />
                    <input value={edit.address} onChange={(e) => setEdit({ ...edit, address: e.target.value })} placeholder="Dirección (opcional)" />
                    <button type="button" className="btn sm" onClick={saveEdit}>Guardar</button>
                    <button type="button" className="btn ghost sm" onClick={() => setEdit(null)}>Cancelar</button>
                  </div>
                ) : (
                  <>
                    <div className="acct-title">
                      <strong>{b.name}</strong>
                      {b.is_default && <span className="badge adjustment">Principal</span>}
                      {b.address && <span className="muted">{b.address}</span>}
                    </div>
                    <div className="acct-actions">
                      <button type="button" className={`switch${b.active ? ' on' : ''}`} role="switch"
                        aria-checked={b.active} title={b.active ? 'Activa' : 'Inactiva'} onClick={() => toggleActive(b)}><span className="switch-knob" /></button>
                      <button type="button" className="icon-btn" title="Editar" onClick={() => setEdit({ id: b.id, name: b.name, address: b.address || '' })}>{ICON.edit}</button>
                      {!b.is_default && <button type="button" className="icon-btn danger" title="Eliminar" onClick={() => removeBranch(b)}>{ICON.trash}</button>}
                    </div>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="inline-form">
          <label>Nueva sucursal<input value={bName} onChange={(e) => setBName(e.target.value)} placeholder="Sucursal Centro"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addBranch(); } }} /></label>
          <label>Dirección (opcional)<input value={bAddr} onChange={(e) => setBAddr(e.target.value)} placeholder="Av. Principal…" /></label>
          <div className="inline-form-actions"><button type="button" className="btn" onClick={addBranch}>Agregar</button></div>
        </div>
      </section>

      <section className="card vsection">
        <h2>Acceso del personal</h2>
        <p className="hint">
          Define a qué sucursales puede acceder cada vendedora: solo verá y registrará ventas, caja, inventario,
          gastos y cuentas de esas sucursales. “Todas” incluye las que crees a futuro. Los administradores ven todas.
        </p>
        {staff.length === 0 ? <div className="empty">Cargando…</div> : (
          <div className="acct-list">
            {staff.map((u) => {
              const a = access[u.id] || { all: true, ids: new Set() };
              if (u.business_role === 'admin') {
                return (
                  <div className="acct" key={u.id}>
                    <div className="acct-head">
                      <div className="acct-title"><strong>{u.full_name || u.email}</strong><span className="muted">{u.email}</span></div>
                      <span className="muted">Administrador · todas las sucursales</span>
                    </div>
                  </div>
                );
              }
              return (
                <div className="acct" key={u.id}>
                  <div className="acct-head">
                    <div className="acct-title"><strong>{u.full_name || u.email}</strong><span className="muted">{u.email}</span></div>
                    <button type="button" className="btn sm" onClick={() => saveAccess(u)}>Guardar</button>
                  </div>
                  <div className="acct-methods">
                    <label className="radio-row">
                      <input type="checkbox" checked={a.all} onChange={(e) => setUserAll(u.id, e.target.checked)} />
                      <span>Todas las sucursales</span>
                    </label>
                    {!a.all && (
                      <div className="chips">
                        {branches.map((b) => (
                          <label key={b.id} className={`chip${a.ids.has(b.id) ? ' on' : ''}`} style={{ cursor: 'pointer' }}>
                            <input type="checkbox" checked={a.ids.has(b.id)} onChange={() => toggleUserBranch(u.id, b.id)} style={{ width: 'auto', marginRight: 6 }} />
                            {b.name}
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      {error && <div className="form-error">{error}</div>}
    </div>
  );
}

// ---------- Personal: administradores y vendedoras ----------
const EMPTY_STAFF = { username: '', email: '', password: '', fullName: '' };
const ROLE_LABEL = { admin: 'Administrador', seller: 'Vendedora' };
// Módulos de administración que el admin puede delegar a una vendedora.
const PERM_OPTIONS = [
  ['inventory', 'Inventario'],
  ['cash', 'Caja'],
  ['accounts', 'Cuentas por cobrar/pagar'],
  ['expenses', 'Gastos'],
  ['stats', 'Estadísticas'],
  ['retentions', 'Retenciones'],
];
// Qué puede hacer dentro del inventario (con el módulo activado). Sin
// ninguno, la vendedora solo ve productos y existencias.
const INV_PERM_OPTIONS = [
  ['inv_edit_info', 'Editar nombre y datos', 'Nombre, SKU, nota y categorías'],
  ['inv_edit_media', 'Imágenes', 'Subir y quitar fotos'],
  ['inv_edit_price', 'Precios y ofertas', 'Precio, costo y descuentos'],
  ['inv_edit_stock', 'Cantidades', 'Entradas, salidas, ajustes y traslados'],
  ['inv_create', 'Crear productos', 'Producto nuevo, importar CSV y variaciones'],
  ['inv_delete', 'Eliminar', 'Borrar productos y variaciones'],
];

// Una fila del modal de permisos: nombre, explicación y su interruptor.
function PermSwitch({ label, hint, on, onToggle }) {
  return (
    <div className="perm-line">
      <div className="perm-line-text">
        <span className="perm-line-label">{label}</span>
        {hint && <span className="muted">{hint}</span>}
      </div>
      <button type="button" className={`switch${on ? ' on' : ''}`} role="switch"
        aria-checked={on} aria-label={label} onClick={onToggle}>
        <span className="switch-knob" />
      </button>
    </div>
  );
}

function StaffSection({ profile }) {
  const ask = useConfirm();
  const { capabilities } = useAuth();
  const [staff, setStaff] = useState(null);
  const [form, setForm] = useState(EMPTY_STAFF);
  const [showNew, setShowNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [ok, setOk] = useState(null);
  const [permFor, setPermFor] = useState(null); // usuario con el modal de permisos abierto

  useEffect(() => { fetchStaff().then(setStaff).catch((e) => setError(e.message)); }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function onCreate(e) {
    e.preventDefault();
    setError(null); setOk(null); setBusy(true);
    try {
      await createStaff({
        username: form.username.trim().toLowerCase(),
        email: form.email.trim(),
        password: form.password,
        fullName: form.fullName.trim(),
      });
      setStaff(await fetchStaff());
      setForm(EMPTY_STAFF); setShowNew(false);
      setOk('Vendedora creada. Ya puede iniciar sesión con ese usuario y contraseña.');
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function onChangeRole(u, role) {
    setError(null); setOk(null);
    try {
      await setStaffRole(u.id, role);
      setStaff((prev) => prev.map((x) => (x.id === u.id ? { ...x, business_role: role } : x)));
    } catch (err) { setError(err.message); }
  }

  async function onTogglePerm(u, key) {
    setError(null); setOk(null);
    const permissions = { ...(u.permissions || {}), [key]: !u.permissions?.[key] };
    try {
      const updated = await setStaffPermissions(u.id, permissions);
      setStaff((prev) => prev.map((x) => (x.id === u.id ? { ...x, permissions: updated.permissions } : x)));
    } catch (err) { setError(err.message); }
  }

  async function onDelete(u) {
    if (!await ask({ title: `¿Eliminar a ${u.full_name || u.email || u.username}?`, message: 'Perderá el acceso al sistema.', confirmLabel: 'Eliminar usuario' })) return;
    setError(null); setOk(null);
    try {
      await deleteStaff(u.id);
      setStaff((prev) => prev.filter((x) => x.id !== u.id));
    } catch (err) { setError(err.message); }
  }

  return (
    <div className="vform">
      <section className="card vsection">
        <h2>Personal</h2>
        <p className="hint">
          El <strong>administrador</strong> tiene acceso completo (inventario, estadísticas,
          configuración). La <strong>vendedora</strong> accede a Ventas y Clientes, más los
          módulos que le actives en <strong>Permisos</strong>. En Inventario eliges además
          qué puede cambiar.
        </p>
        {staff === null ? (
          <div className="empty">Cargando…</div>
        ) : (
          <div className="method-list">
            {staff.map((u) => {
              const isMe = u.id === profile?.id;
              const isPlatform = u.role === 'platform_admin';
              const grantable = u.business_role === 'seller' && !isPlatform
                ? PERM_OPTIONS.filter(([key]) => capabilities?.[key]) : [];
              const granted = grantable.filter(([key]) => u.permissions?.[key]).map(([, label]) => label);
              return (
                <div className="staff-item" key={u.id}>
                  <div className="method-row">
                    <div className="method-info">
                      <span className="method-name">
                        {u.full_name || u.email || (u.username ? `@${u.username}` : '')}{isMe && <span className="muted"> · tú</span>}
                      </span>
                      <span className="muted">
                        {u.email || (u.username ? `@${u.username}` : '')}
                        {grantable.length > 0 && ` · ${granted.length ? `Acceso a ${granted.join(', ')}` : 'Solo Ventas y Clientes'}`}
                      </span>
                    </div>
                    <div className="method-actions">
                      {isPlatform ? (
                        <span className="badge adjustment">Plataforma</span>
                      ) : (
                        <select value={u.business_role} disabled={isMe}
                          onChange={(e) => onChangeRole(u, e.target.value)}>
                          <option value="admin">{ROLE_LABEL.admin}</option>
                          <option value="seller">{ROLE_LABEL.seller}</option>
                        </select>
                      )}
                      {grantable.length > 0 && (
                        <button type="button" className="btn ghost sm" onClick={() => setPermFor(u.id)}>Permisos</button>
                      )}
                      {!isMe && !isPlatform && (
                        <button type="button" className="btn danger sm" onClick={() => onDelete(u)}>Eliminar</button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {permFor && (() => {
          const u = staff?.find((x) => x.id === permFor);
          if (!u) return null;
          const modules = PERM_OPTIONS.filter(([key]) => capabilities?.[key]);
          return (
            <div className="modal-backdrop" onClick={() => setPermFor(null)}>
              <div className="modal card perm-modal" role="dialog" aria-modal="true"
                onClick={(e) => e.stopPropagation()}>
                <div className="modal-head">
                  <h2>Permisos de {u.full_name || u.username || u.email}</h2>
                  <button type="button" className="btn ghost sm" onClick={() => setPermFor(null)}>Cerrar</button>
                </div>
                <p className="hint">
                  Ventas y Clientes están siempre disponibles para una vendedora; aquí le das
                  acceso a los módulos de administración.
                </p>
                <div className="perm-group">
                  <div className="oc-label">Módulos</div>
                  {modules.map(([key, label]) => (
                    <PermSwitch key={key} label={label} hint={`Acceso al módulo ${label}`}
                      on={!!u.permissions?.[key]} onToggle={() => onTogglePerm(u, key)} />
                  ))}
                </div>
                {capabilities?.inventory && u.permissions?.inventory && (
                  <div className="perm-group">
                    <div className="oc-label">Qué puede hacer en Inventario</div>
                    <p className="hint">Sin ninguno activo, solo puede ver los productos y sus existencias.</p>
                    {INV_PERM_OPTIONS.map(([key, label, hint]) => (
                      <PermSwitch key={key} label={label} hint={hint}
                        on={!!u.permissions?.[key]} onToggle={() => onTogglePerm(u, key)} />
                    ))}
                  </div>
                )}
                {error && <div className="form-error">{error}</div>}
                <div className="inline-form-actions" style={{ marginTop: 18 }}>
                  <button type="button" className="btn primary" onClick={() => setPermFor(null)}>Listo</button>
                </div>
              </div>
            </div>
          );
        })()}

        {error && !permFor && <div className="form-error">{error}</div>}
        {ok && <div className="form-ok">{ok}</div>}

        {showNew ? (
          <form onSubmit={onCreate} className="vform" style={{ marginTop: 16 }}>
            <label>Nombre<input value={form.fullName} onChange={set('fullName')} placeholder="Nombre de la vendedora" /></label>
            <label>
              Usuario
              <input value={form.username} onChange={set('username')} required spellCheck={false} placeholder="usuario para iniciar sesión" />
              <span className="field-hint">3–30 caracteres: letras, números y . _ - (sin espacios).</span>
            </label>
            <label>
              Correo (opcional)
              <input type="email" value={form.email} onChange={set('email')} placeholder="vendedora@correo.com" />
              <span className="field-hint">Sin correo también puede entrar; el correo solo hace falta para recuperar la contraseña.</span>
            </label>
            <label>Contraseña<input type="text" value={form.password} onChange={set('password')} required minLength={6} placeholder="Mínimo 6 caracteres" /></label>
            <div className="inline-form-actions">
              <button className="btn primary" disabled={busy}>{busy ? 'Creando…' : 'Crear vendedora'}</button>
              <button type="button" className="btn ghost" onClick={() => { setShowNew(false); setForm(EMPTY_STAFF); }}>Cancelar</button>
            </div>
          </form>
        ) : (
          <button type="button" className="btn primary" style={{ marginTop: 12 }} onClick={() => setShowNew(true)}>
            + Agregar vendedora
          </button>
        )}
      </section>
    </div>
  );
}
