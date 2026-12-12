import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useEffect, Component, lazy, Suspense } from 'react';
import { useAuthStore } from './components/store/authStore';
import { ToastContainer } from './components/common/Toast';

// Every lazy page's loader, so the app can download them in the background after login.
const pageLoaders = [];
const lazyPage = (loader, exportName) => {
  pageLoaders.push(loader);
  return lazy(() => loader().then((m) => ({ default: m[exportName] })));
};

// Auth & Shared Pages
const MainLayout = lazyPage(() => import('./components/layout/MainLayout'), 'MainLayout');
const AuthLayout = lazyPage(() => import('./components/layout/AuthLayout'), 'AuthLayout');
const LandingPage = lazyPage(() => import('./pages/LandingPage'), 'LandingPage');
const LoginPage = lazyPage(() => import('./pages/shared/LoginPage'), 'LoginPage');
const RegisterPage = lazyPage(() => import('./pages/shared/RegisterPage'), 'RegisterPage');
const ForgotPasswordPage = lazyPage(() => import('./pages/shared/ForgotPasswordPage'), 'ForgotPasswordPage');
const DashboardPage = lazyPage(() => import('./pages/shared/DashboardPage'), 'DashboardPage');
const ProductsPage = lazyPage(() => import('./pages/shared/ProductsPage'), 'ProductsPage');
const AlertsPage = lazyPage(() => import('./pages/shared/AlertsPage'), 'AlertsPage');
const AIAssistantPage = lazyPage(() => import('./pages/shared/AIAssistantPage'), 'AIAssistantPage');
const SupportPage = lazyPage(() => import('./pages/shared/SupportPage'), 'SupportPage');

// Owner Pages
const OrdersPage = lazyPage(() => import('./pages/owner/OrdersPage'), 'OrdersPage');
const PricingPage = lazyPage(() => import('./pages/owner/PricingPage'), 'PricingPage');
const AnalyticsPage = lazyPage(() => import('./pages/owner/AnalyticsPage'), 'AnalyticsPage');
const SettingsPage = lazyPage(() => import('./pages/owner/SettingsPage'), 'SettingsPage');
const StaffPage = lazyPage(() => import('./pages/owner/StaffPage'), 'StaffPage');
const ImportDataPage = lazyPage(() => import('./pages/owner/ImportDataPage'), 'ImportDataPage');

// Staff Pages
const PosPage = lazyPage(() => import('./pages/staff/PosPage'), 'PosPage');
const InventoryPage = lazyPage(() => import('./pages/staff/InventoryPage'), 'InventoryPage');

// Admin Pages
const AdminUsersPage = lazyPage(() => import('./pages/admin/AdminUsersPage'), 'AdminUsersPage');
const AdminStoresPage = lazyPage(() => import('./pages/admin/AdminStoresPage'), 'AdminStoresPage');
const AdminAuditPage = lazyPage(() => import('./pages/admin/AdminAuditPage'), 'AdminAuditPage');
const AdminLeadsPage = lazyPage(() => import('./pages/admin/AdminLeadsPage'), 'AdminLeadsPage');
const AdminSystemPage = lazyPage(() => import('./pages/admin/AdminSystemPage'), 'AdminSystemPage');
const AdminSupportPage = lazyPage(() => import('./pages/admin/AdminSupportPage'), 'AdminSupportPage');
const AdminOpsPage = lazyPage(() => import('./pages/admin/AdminOpsPage'), 'AdminOpsPage');
const AdminSecurityPage = lazyPage(() => import('./pages/admin/AdminSecurityPage'), 'AdminSecurityPage');
const LegalPage = lazyPage(() => import('./pages/LegalPage'), 'LegalPage');

function PageRouteFallback() {
  return (
    <div style={{ minHeight: '50vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{
        width: '32px', height: '32px', border: '3px solid #e2e8f0',
        borderTopColor: '#2563eb', borderRadius: '50%', animation: 'spin 0.8s linear infinite',
      }} />
    </div>
  );
}

// ─── Error Boundary: bắt lỗi render, hiển thị thông báo thay vì màn trắng ───
class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, info) {
    console.error('[StockPilot ErrorBoundary]', error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: '100vh', display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center',
          background: '#f0f6ff', fontFamily: 'Inter, sans-serif', padding: '24px'
        }}>
          <div style={{
            background: '#fff', borderRadius: '16px', padding: '32px',
            maxWidth: '480px', width: '100%', boxShadow: '0 4px 24px rgba(0,0,0,0.1)',
            border: '1px solid #e2e8f0', textAlign: 'center'
          }}>
            <div style={{ fontSize: '48px', marginBottom: '12px' }}>⚠️</div>
            <h2 style={{ color: '#1e40af', fontWeight: 700, marginBottom: '8px' }}>
              Đã xảy ra lỗi
            </h2>
            <p style={{ color: '#64748b', fontSize: '14px', marginBottom: '20px' }}>
              {this.state.error?.message || 'Lỗi không xác định'}
            </p>
            <button
              onClick={() => { this.setState({ hasError: false, error: null }); window.location.href = '/dashboard'; }}
              style={{
                background: '#2563eb', color: '#fff', border: 'none',
                borderRadius: '10px', padding: '10px 24px', fontWeight: 600,
                cursor: 'pointer', fontSize: '14px'
              }}
            >
              Tải lại trang
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ─── Protected route: yêu cầu đăng nhập ───
export function ProtectedRoute({ children }) {
  const { user, token, isHydrated } = useAuthStore();

  if (!isHydrated) {
    return (
      <div style={{
        minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: '#f8fafc'
      }}>
        <div style={{
          width: '36px', height: '36px', border: '3px solid #e2e8f0',
          borderTopColor: '#2563eb', borderRadius: '50%',
          animation: 'spin 0.8s linear infinite'
        }} />
      </div>
    );
  }

  if (!user || !token) return <Navigate to="/login" replace />;
  return children;
}

// ─── Role guard: chỉ cho phép role cụ thể ───
export function RequireRole({ roles, children }) {
  const { user, isHydrated } = useAuthStore();
  if (!isHydrated) return null;
  if (!user) return <Navigate to="/login" replace />;

  const userRole = (user.role || '').toLowerCase().replace('shop_owner', 'store_owner');
  const allowed = roles.map((r) => r.toLowerCase().replace('shop_owner', 'store_owner'));

  if (!allowed.includes(userRole)) {
    // If warehouse staff attempts restricted routes, redirect to POS
    const fallbackPath = userRole === 'warehouse_staff' ? '/pos' : '/dashboard';
    return <Navigate to={fallbackPath} replace />;
  }
  return children;
}

export default function App() {
  const { token, fetchMe } = useAuthStore();

  // Khi reload trang: nếu có token thì cập nhật thông tin user mới nhất từ server ở chế độ nền
  useEffect(() => {
    document.documentElement.classList.remove('dark');
    if (token) {
      fetchMe().catch((err) => {
        console.warn('[StockPilot] Background session check:', err?.message || err);
      });
    }
  }, [token, fetchMe]);

  // After login, fetch every page's code while the browser is idle: switching pages then renders
  // at once instead of waiting for a chunk (and flashing a loader).
  useEffect(() => {
    if (!token) return undefined;
    const prefetch = () => pageLoaders.forEach((load) => load().catch(() => {}));
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(prefetch, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(prefetch, 2000);
    return () => clearTimeout(id);
  }, [token]);

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Suspense fallback={<PageRouteFallback />}>
        <Routes>
          {/* Auth Routes */}
          <Route element={<AuthLayout />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          </Route>

          {/* Protected App Routes */}
          <Route
            element={
              <ProtectedRoute>
                <ErrorBoundary>
                  <MainLayout />
                </ErrorBoundary>
              </ProtectedRoute>
            }
          >
            <Route path="/dashboard" element={<ErrorBoundary><DashboardPage /></ErrorBoundary>} />
            <Route
              path="/products"
              element={
                <RequireRole roles={['store_owner', 'warehouse_staff']}>
                  <ErrorBoundary><ProductsPage /></ErrorBoundary>
                </RequireRole>
              }
            />
            <Route
              path="/pos"
              element={
                <RequireRole roles={['store_owner', 'warehouse_staff']}>
                  <ErrorBoundary><PosPage /></ErrorBoundary>
                </RequireRole>
              }
            />
            <Route path="/pos/success" element={<Navigate to="/pos" replace />} />
            <Route path="/pos/cancel" element={<Navigate to="/pos" replace />} />
            <Route path="/categories" element={<Navigate to="/pos" replace />} />
            <Route
              path="/orders"
              element={
                <RequireRole roles={['store_owner', 'warehouse_staff']}>
                  <ErrorBoundary><OrdersPage /></ErrorBoundary>
                </RequireRole>
              }
            />
            <Route
              path="/inventory"
              element={
                <RequireRole roles={['store_owner', 'warehouse_staff']}>
                  <ErrorBoundary><InventoryPage /></ErrorBoundary>
                </RequireRole>
              }
            />
            <Route
              path="/alerts"
              element={
                <RequireRole roles={['store_owner', 'warehouse_staff']}>
                  <ErrorBoundary><AlertsPage /></ErrorBoundary>
                </RequireRole>
              }
            />
            <Route
              path="/pricing"
              element={
                <RequireRole roles={['store_owner']}>
                  <ErrorBoundary><PricingPage /></ErrorBoundary>
                </RequireRole>
              }
            />
            <Route
              path="/analytics"
              element={
                <RequireRole roles={['store_owner']}>
                  <ErrorBoundary><AnalyticsPage /></ErrorBoundary>
                </RequireRole>
              }
            />
            <Route
              path="/ai-assistant"
              element={
                <RequireRole roles={['store_owner']}>
                  <ErrorBoundary><AIAssistantPage /></ErrorBoundary>
                </RequireRole>
              }
            />
            <Route
              path="/settings"
              element={
                <RequireRole roles={['store_owner']}>
                  <ErrorBoundary><SettingsPage /></ErrorBoundary>
                </RequireRole>
              }
            />
            <Route
              path="/staff"
              element={
                <RequireRole roles={['store_owner']}>
                  <ErrorBoundary><StaffPage /></ErrorBoundary>
                </RequireRole>
              }
            />

            {/* Admin-only routes */}
            <Route
              path="/admin/users"
              element={
                <RequireRole roles={['admin']}>
                  <ErrorBoundary><AdminUsersPage /></ErrorBoundary>
                </RequireRole>
              }
            />
            <Route
              path="/admin/stores"
              element={
                <RequireRole roles={['admin']}>
                  <ErrorBoundary><AdminStoresPage /></ErrorBoundary>
                </RequireRole>
              }
            />
            <Route
              path="/admin/audit-log"
              element={
                <RequireRole roles={['admin']}>
                  <ErrorBoundary><AdminAuditPage /></ErrorBoundary>
                </RequireRole>
              }
            />
            <Route
              path="/admin/leads"
              element={
                <RequireRole roles={['admin']}>
                  <ErrorBoundary><AdminLeadsPage /></ErrorBoundary>
                </RequireRole>
              }
            />
            <Route
              path="/support"
              element={
                <RequireRole roles={['store_owner', 'warehouse_staff']}>
                  <ErrorBoundary><SupportPage /></ErrorBoundary>
                </RequireRole>
              }
            />
            <Route
              path="/import"
              element={
                <RequireRole roles={['store_owner']}>
                  <ErrorBoundary><ImportDataPage /></ErrorBoundary>
                </RequireRole>
              }
            />
            <Route
              path="/admin/support"
              element={
                <RequireRole roles={['admin']}>
                  <ErrorBoundary><AdminSupportPage /></ErrorBoundary>
                </RequireRole>
              }
            />
            <Route
              path="/admin/system"
              element={
                <RequireRole roles={['admin']}>
                  <ErrorBoundary><AdminSystemPage /></ErrorBoundary>
                </RequireRole>
              }
            />
            <Route
              path="/admin/ops"
              element={
                <RequireRole roles={['admin']}>
                  <ErrorBoundary><AdminOpsPage /></ErrorBoundary>
                </RequireRole>
              }
            />
            <Route
              path="/admin/security"
              element={
                <RequireRole roles={['admin']}>
                  <ErrorBoundary><AdminSecurityPage /></ErrorBoundary>
                </RequireRole>
              }
            />
          </Route>

          {/* Landing page for root path */}
          <Route path="/" element={<ErrorBoundary><LandingPage /></ErrorBoundary>} />
          <Route path="/dieu-khoan/:slug" element={<ErrorBoundary><LegalPage /></ErrorBoundary>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>

        {/* Global Toast Notifications */}
        <ToastContainer />
      </BrowserRouter>
    </ErrorBoundary>
  );
}
