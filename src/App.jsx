import NotFound from './components/NotFound';
import TrialGate from './pages/TrialGate';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { BranchProvider } from './context/BranchContext';
import { BrandingProvider, useBranding } from './context/BrandingContext';
import { isStandalone } from './lib/pwa';
import Brand from './components/Brand';
import { ConfirmProvider } from './components/Confirm';
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import Shell from './pages/Shell';
import Retentions from './pages/Retentions';
import RetentionNew from './pages/RetentionNew';
import RetentionView from './pages/RetentionView';
import Suppliers from './pages/Suppliers';
import Customers from './pages/Customers';
import Inventory from './pages/Inventory';
import InventoryHistory from './pages/InventoryHistory';
import StudioShell from './pages/studio/StudioShell';
import Studio from './pages/studio/Studio';
import StudioProduct from './pages/studio/StudioProduct';
import StudioGallery from './pages/studio/StudioGallery';
import Orders from './pages/Orders';
import OrdersHistory from './pages/OrdersHistory';
import OrderView from './pages/OrderView';
import Invoices from './pages/Invoices';
import InvoiceView from './pages/InvoiceView';
import Stats from './pages/Stats';
import Accounts from './pages/Accounts';
import Expenses from './pages/Expenses';
import Settings from './pages/Settings';
import Account from './pages/Account';
import Admin from './pages/Admin';
import Catalog from './pages/catalog/Catalog';
import CatalogHome from './pages/catalog/CatalogHome';
import CatalogProduct from './pages/catalog/CatalogProduct';

function Splash() {
  return <div className="splash"><Brand className="splash-brand" /></div>;
}

// Anti-parpadeo de marca: hasta resolver el white-label del dominio (o tenerlo en
// caché), mostramos un splash neutro en vez de la marca Zetenta por defecto, para
// no enseñar una marca y luego cambiarla.
function BrandGate({ children }) {
  const { ready, fromCache, notFound } = useBranding();
  if (!ready && !fromCache) return <div className="brand-splash"><span className="brand-spinner" /></div>;
  // Host sin marca activa (subdominio inventado, negocio pendiente o desactivado):
  // página genérica, sin login ni catálogo ni marca de nadie.
  if (notFound) return <NotFound />;
  return children;
}

// En dominios white-label (el host resuelve a un negocio) no se permite crear
// cuentas nuevas: el registro es solo para la plataforma Zetenta.
function RequirePublicSignup({ children }) {
  const { businessId } = useBranding();
  if (businessId) return <Navigate to="/login" replace />;
  return children;
}

// En el dominio de un negocio, la entrada (/) es su catálogo público; el panel
// queda detrás de /login. Quien ya tiene sesión sigue entrando directo al panel.
function RootGate({ children }) {
  const { loading, session } = useAuth();
  const { businessId } = useBranding();
  const { pathname } = useLocation();
  if (pathname !== '/') return children;
  if (loading) return <Splash />;
  // App instalada en el celular (modo standalone): se comporta como panel, no
  // como vitrina, así que sin sesión va siempre al login.
  if (!session && businessId && !isStandalone()) return <Navigate to="/catalogo" replace />;
  return children;
}

function RequireAuth({ children }) {
  const { loading, session, account, isAdmin } = useAuth();
  if (loading) return <Splash />;
  if (!session) return <Navigate to="/login" replace />;
  // Negocio pendiente de aprobación (o desactivado): no entra al panel.
  if (account && account.status !== 'active' && !isAdmin) return <TrialGate />;
  return children;
}

function RequireAdmin({ children }) {
  const { isAdmin } = useAuth();
  if (!isAdmin) return <Navigate to="/" replace />;
  return children;
}

// Pantallas de administración del negocio (configuración): la vendedora no
// accede a ellas.
// Módulos de administración delegables: entra el admin del negocio o una
// vendedora con el permiso otorgado (inventory/stats/retentions/cash/accounts/expenses).
function RequirePermission({ name, children }) {
  const { isBusinessAdmin, permissions } = useAuth();
  if (!isBusinessAdmin && !permissions?.[name]) return <Navigate to="/" replace />;
  return children;
}

function RequireCapability({ name, children }) {
  const { capabilities, isAdmin } = useAuth();
  if (!isAdmin && !capabilities[name]) return <Navigate to="/" replace />;
  return children;
}

// Punto de entrada tras el login: primer módulo disponible según rol y capabilities
function Home() {
  const { isAdmin, isSeller, capabilities } = useAuth();
  if (isAdmin) return <Navigate to="/admin" replace />;
  if (isSeller) return <Navigate to="/orders" replace />;
  if (capabilities.orders) return <Navigate to="/orders" replace />;
  if (capabilities.retentions) return <Navigate to="/retentions" replace />;
  if (capabilities.inventory) return <Navigate to="/inventory" replace />;
  return <Navigate to="/settings" replace />;
}

export default function App() {
  return (
    <BrowserRouter>
    <BrandingProvider>
    <BrandGate>
    <AuthProvider>
      <BranchProvider>
      <ConfirmProvider>
        <Routes>
          {/* Catálogo público: sin sesión, con la marca del dominio */}
          <Route path="/catalogo" element={<Catalog />}>
            <Route index element={<CatalogHome />} />
            <Route path=":id" element={<CatalogProduct />} />
          </Route>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<RequirePublicSignup><Register /></RequirePublicSignup>} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          {/* El Studio es otro panel, no una pantalla del de ventas: su propio
              esqueleto, su propia navegación y su camino de vuelta. */}
          <Route path="/studio" element={
            <RequireAuth>
              <RequirePermission name="inventory">
                <RequireCapability name="studio"><StudioShell /></RequireCapability>
              </RequirePermission>
            </RequireAuth>
          }>
            <Route index element={<Studio />} />
            <Route path="galeria" element={<StudioGallery />} />
            <Route path=":id" element={<StudioProduct />} />
          </Route>
          <Route path="/" element={<RootGate><RequireAuth><Shell /></RequireAuth></RootGate>}>
            <Route index element={<Home />} />
            {/* Entrada al panel en zetenta.app, cuya raíz es la landing */}
            <Route path="inicio" element={<Home />} />
            <Route path="retentions" element={<RequirePermission name="retentions"><RequireCapability name="retentions"><Retentions /></RequireCapability></RequirePermission>} />
            <Route path="retentions/new" element={<RequirePermission name="retentions"><RequireCapability name="retentions"><RetentionNew /></RequireCapability></RequirePermission>} />
            <Route path="retentions/:id/edit" element={<RequirePermission name="retentions"><RequireCapability name="retentions"><RetentionNew /></RequireCapability></RequirePermission>} />
            <Route path="retentions/:id" element={<RequirePermission name="retentions"><RetentionView /></RequirePermission>} />
            <Route path="suppliers" element={<RequirePermission name="retentions"><RequireCapability name="retentions"><Suppliers /></RequireCapability></RequirePermission>} />
            <Route path="customers" element={<RequireCapability name="customers"><Customers /></RequireCapability>} />
            <Route path="inventory" element={<RequirePermission name="inventory"><RequireCapability name="inventory"><Inventory /></RequireCapability></RequirePermission>} />
            <Route path="inventory/history" element={<RequirePermission name="inventory"><RequireCapability name="inventory"><InventoryHistory /></RequireCapability></RequirePermission>} />
            <Route path="orders" element={<RequireCapability name="orders"><Orders /></RequireCapability>} />
            <Route path="orders/history" element={<RequireCapability name="orders"><OrdersHistory /></RequireCapability>} />
            <Route path="orders/:id" element={<RequireCapability name="orders"><OrderView /></RequireCapability>} />
            <Route path="invoices" element={<RequireCapability name="orders"><Invoices /></RequireCapability>} />
            <Route path="invoices/:id" element={<RequireCapability name="orders"><InvoiceView /></RequireCapability>} />
            {/* La caja ya no es una pantalla: se abre y se cierra desde el menú lateral */}
            <Route path="cash" element={<Navigate to="/" replace />} />
            <Route path="accounts" element={<RequirePermission name="accounts"><RequireCapability name="accounts"><Accounts /></RequireCapability></RequirePermission>} />
            <Route path="expenses" element={<RequirePermission name="expenses"><RequireCapability name="expenses"><Expenses /></RequireCapability></RequirePermission>} />
            <Route path="stats" element={<RequirePermission name="stats"><RequireCapability name="stats"><Stats /></RequireCapability></RequirePermission>} />
            {/* Dentro se filtra por rol: «Mi cuenta» la ve cualquiera y las
                secciones del negocio solo quien lo administra. */}
            <Route path="settings" element={<Settings />} />
            <Route path="account" element={<Account />} />
            <Route path="admin" element={<RequireAdmin><Admin /></RequireAdmin>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </ConfirmProvider>
      </BranchProvider>
    </AuthProvider>
    </BrandGate>
    </BrandingProvider>
    </BrowserRouter>
  );
}
