import { Suspense, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useStore } from './store';
import ErrorBoundary from './components/ErrorBoundary';
import Login from './pages/auth/Login';
import Logout from './pages/auth/Logout';
import { ForgotPassword, ResetPassword, VerifyEmail } from './pages/auth/PasswordReset';
import {
  AdminShell, Dashboard, Products, ProductNew, Vendors, VendorNew, Orders,
  OrderDetail, Changes, Deliveries, Finance, Promotions, CategoriesAdmin,
  HomeSections, Campaigns, Refunds, Users, Broadcast, AuditLog,
  NotificationPrefs, Appearance, PlatformRules, Team,
} from './routes';

export function PageSkeleton({ message }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-surface p-6" role="status" aria-live="polite">
      <div className="w-full max-w-md space-y-3 animate-pulse" aria-hidden="true">
        <div className="h-8 w-2/5 rounded-lg bg-on-surface/10" />
        <div className="h-24 rounded-2xl bg-on-surface/10" />
        <div className="h-24 rounded-2xl bg-on-surface/10" />
      </div>
      <p className="text-sm text-on-surface-variant">{message || 'Chargement… / Loading…'}</p>
    </div>
  );
}

function Boot() {
  const boot = useStore((s) => s.boot);
  useEffect(() => { boot(); }, [boot]);
  return null;
}

function RequireAuth({ children }) {
  const user = useStore((s) => s.user);
  const bootDone = useStore((s) => s.bootDone);
  const sessionPending = useStore((s) => s.sessionPending);
  const hasSessionHint = useStore((s) => s.hasSessionHint);
  const logout = useStore((s) => s.logout);
  const location = useLocation();
  // No known session: show login instantly, never wait for the API.
  if (!user && !hasSessionHint) return <Navigate to="/login" state={{ from: location }} replace />;
  if (!bootDone || (sessionPending && !user)) {
    return <PageSkeleton message="Réveil du serveur, quelques secondes… / Waking the server, a few seconds…" />;
  }
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
  if (user.role !== 'ADMIN') {
    // Wrong role for this portal — sign out (in an effect, not during
    // render) and bounce to login.
    return <WrongRole logout={logout} />;
  }
  return children;
}

function WrongRole({ logout }) {
  useEffect(() => { logout(); }, [logout]);
  return <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <>
      <Boot />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/logout" element={<Logout />} />
        <Route path="/forgot-password" element={<div className="min-h-screen flex items-center justify-center bg-surface p-6"><ForgotPassword /></div>} />
        <Route path="/reset-password" element={<div className="min-h-screen flex items-center justify-center bg-surface p-6"><ResetPassword /></div>} />
               <Route path="/verify-email" element={<VerifyEmail/>}/>                                 
        <Route element={<RequireAuth><Suspense fallback={<PageSkeleton />}><AdminShell /></Suspense></RequireAuth>}>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<Suspense fallback={<PageSkeleton />}><Dashboard /></Suspense>} />
          <Route path="/products" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><Products /></Suspense></ErrorBoundary>} />
          <Route path="/products/new" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><ProductNew /></Suspense></ErrorBoundary>} />
          <Route path="/products/:id/edit" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><ProductNew /></Suspense></ErrorBoundary>} />
          <Route path="/categories" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><CategoriesAdmin /></Suspense></ErrorBoundary>} />
          <Route path="/home-sections" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><HomeSections /></Suspense></ErrorBoundary>} />
          <Route path="/campaigns" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><Campaigns /></Suspense></ErrorBoundary>} />
          <Route path="/vendors" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><Vendors /></Suspense></ErrorBoundary>} />
          <Route path="/vendors/new" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><VendorNew /></Suspense></ErrorBoundary>} />
          <Route path="/orders" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><Orders /></Suspense></ErrorBoundary>} />
          <Route path="/orders/:id/track" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><OrderDetail /></Suspense></ErrorBoundary>} />
          <Route path="/deliveries" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><Deliveries /></Suspense></ErrorBoundary>} />
          <Route path="/finance" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><Finance /></Suspense></ErrorBoundary>} />
          <Route path="/promotions" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><Promotions /></Suspense></ErrorBoundary>} />
          <Route path="/changes"element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><Changes /></Suspense></ErrorBoundary>} />
          <Route path="/refunds" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><Refunds /></Suspense></ErrorBoundary>} />
          <Route path="/users" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><Users /></Suspense></ErrorBoundary>} />
          <Route path="/broadcast" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><Broadcast /></Suspense></ErrorBoundary>} />
          <Route path="/audit" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><AuditLog /></Suspense></ErrorBoundary>} />
          <Route path="/rules" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><PlatformRules /></Suspense></ErrorBoundary>} />
          <Route path="/team" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><Team /></Suspense></ErrorBoundary>} />
          <Route path="/preferences/notifications" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><NotificationPrefs /></Suspense></ErrorBoundary>} />
          <Route path="/preferences/appearance" element={<ErrorBoundary><Suspense fallback={<PageSkeleton />}><Appearance /></Suspense></ErrorBoundary>} />
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </>
  );
}