import { lazy, Suspense, useEffect } from 'react';

import { Routes, Route, Navigate, useLocation } from 'react-router-dom';

import { useStore } from './store';

import { useScrollReveal } from './lib/motion';

// Layouts — kept eager because they wrap nearly every route and the shell
// needs to render synchronously on first paint to avoid a layout shift
// when the lazy-loaded page mounts.

import MobileShell from './components/MobileShell.jsx';

import TransactionLayout from './components/TransactionLayout.jsx';

// Auth — eager so the splash transitions straight into the login screen
// without waiting for a network/disk fetch on cold start.

import Login from './pages/auth/Login.jsx';

import Register from './pages/auth/Register.jsx';

import Logout from './pages/auth/Logout.jsx';

// Pages below are lazy-loaded: each route downloads its chunk only when
// the user navigates there. On cold start the WebView only parses the
// critical bundle + Login/Register — meaningful on mid-range Android.

const Onboarding = lazy(() => import('./pages/onboarding/Onboarding.jsx'));

const Home = lazy(() => import('./pages/home/Home.jsx'));

const Search = lazy(() => import('./pages/home/Search.jsx'));

const PhotoSearch = lazy(() => import('./pages/home/PhotoSearch.jsx'));

const Help = lazy(() => import('./pages/home/Help.jsx'));
const VoiceAssistant = lazy(() => import('./pages/voice/VoiceAssistant.jsx'));
const FaceIdVerify = lazy(() => import('./pages/auth/FaceIdVerify.jsx'));

const Categories = lazy(() => import('./pages/categories/Categories.jsx'));

const CategoryDetail = lazy(() => import('./pages/categories/CategoryDetail.jsx'));

const StorePage = lazy(() => import('./pages/stores/StorePage.jsx'));

const CollectionPage = lazy(() => import('./pages/collections/CollectionPage.jsx'));

const ProductDetails = lazy(() => import('./pages/product/ProductDetails.jsx'));

const Cart = lazy(() => import('./pages/cart/Cart.jsx'));

const CheckoutShipping = lazy(() => import('./pages/checkout/CheckoutShipping.jsx'));

const CheckoutPayment = lazy(() => import('./pages/checkout/CheckoutPayment.jsx'));

const CheckoutCardNew = lazy(() => import('./pages/checkout/CheckoutCardNew.jsx'));

const CheckoutSuccess = lazy(() => import('./pages/checkout/CheckoutSuccess.jsx'));

const Orders = lazy(() => import('./pages/orders/Orders.jsx'));

const TrackOrder = lazy(() => import('./pages/orders/TrackOrder.jsx'));

const Profile = lazy(() => import('./pages/profile/Profile.jsx'));

const ProfileAddresses = lazy(() => import('./pages/profile/ProfileAddresses.jsx'));

const ProfileCards = lazy(() => import('./pages/profile/ProfileCards.jsx'));

const ProfilePreferences = lazy(() => import('./pages/profile/ProfilePreferences.jsx'));

const Wishlist = lazy(() => import('./pages/wishlist/Wishlist.jsx'));

const Notifications = lazy(() => import('./pages/Notifications.jsx'));

// NOTE (2026-12, NS-006): the mock Google / Apple sign-in screens
// (GooglePicker / AppleConfirm, routes /auth/google and /auth/apple)
// were removed — the OAuth flows were never wired and the screens
// faked a sign-in. SocialLoginButtons now renders disabled
// "Bientôt disponible" buttons instead. Do not re-add these routes
// until a real OAuth integration exists.

const ForgotPassword = lazy(() => import('./pages/auth/PasswordReset.jsx').then((m) => ({ default: m.ForgotPassword })));

const ResetPassword = lazy(() => import('./pages/auth/PasswordReset.jsx').then((m) => ({ default: m.ResetPassword })));
const VerifyEmail = lazy(() => import('./pages/auth/PasswordReset.jsx').then((m) => ({ default: m.VerifyEmail })));

import ErrorBoundary from './components/ErrorBoundary.jsx';

import ToastHost from './components/ToastHost.jsx';
import { t as translate } from './i18n/core';

// Route-level fallback so React.Suspense has a placeholder while a lazy
// chunk downloads. Uses the same brand mark as the pre-JS splash so the
// visual transition feels continuous.

function RouteFallback() {

  return (
    <div className="min-h-screen flex items-center justify-center text-on-surface-variant">
      <span className="material-symbols-outlined text-4xl animate-spin">{translate("progress_activity")}</span>
    </div>

  );

}

function Boot() {

  const boot = useStore((s) => s.boot);

  useEffect(() => { boot(); }, [boot]);

  // Scroll-triggered section animations (styles/motion.css).

  useScrollReveal();

  return null;

}

function RequireAuth({ children }) {

  const user = useStore((s) => s.user);

  const bootDone = useStore((s) => s.bootDone);

  const location = useLocation();

  if (!bootDone) return <FullPageSpinner />;

  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;

  return children;

}

function FullPageSpinner() {

  return (
    <div className="min-h-screen flex items-center justify-center text-on-surface-variant">
      <span className="material-symbols-outlined text-4xl animate-spin">{translate("progress_activity")}</span>
    </div>

  );

}

export default function App() {

  return (
    <>

      <Boot />

      <ToastHost />

      <Suspense fallback={<RouteFallback />}>

        <Routes>

          {/* Public root */}

          <Route path="/" element={<Navigate to="/onboarding" replace />} />

          <Route path="/onboarding" element={<Onboarding />} />

          {/* Auth */}

          <Route path="/login" element={<TransactionLayout><Login /></TransactionLayout>} />

          <Route path="/register" element={<TransactionLayout><Register /></TransactionLayout>} />

          <Route path="/logout" element={<TransactionLayout><Logout /></TransactionLayout>} />

          <Route path="/forgot-password" element={<TransactionLayout><ForgotPassword /></TransactionLayout>} />

          <Route path="/reset-password" element={<TransactionLayout><ResetPassword /></TransactionLayout>} />
          <Route path="/verify-email" element={<TransactionLayout><VerifyEmail /></TransactionLayout>} />
          <Route path="/face-id" element={<FaceIdVerify />} />

          {/* Voice assistant: its own full-screen world on every device. */}
          <Route path="/assistant-vocal" element={<ErrorBoundary><VoiceAssistant /></ErrorBoundary>} />

          {/* Public / customer pages — full-screen on phones (no tab bar),
              with the site header on laptops. */}

          <Route element={<MobileShell tabs={false} />}>
            <Route path="/search" element={<Search />} />
            <Route path="/search/photo" element={<PhotoSearch />} />
            <Route path="/help" element={<Help />} />
          </Route>

          {/* Browsing + cart — PUBLIC. Guests (anonymous shoppers) hit
              /api/auth/guest on first cart-add so they get a server-side
              user behind the scenes and the existing /api/cart + /api/orders
              endpoints work without any client-side branching. */}

          <Route element={<MobileShell />}>
            <Route path="/home" element={<Home />} />
            <Route path="/categories" element={<Categories />} />
            <Route path="/categories/:slug" element={<CategoryDetail />} />
            <Route path="/categories/:slug/:sub" element={<CategoryDetail />} />
            <Route path="/stores/:id" element={<StorePage />} />
            <Route path="/collections/:slug" element={<CollectionPage />} />
            {/* ErrorBoundary on PDP prevents a child-render crash (e.g.
                a malformed live-sync event or a related-product card
                missing a field) from blanking the whole page. Without
                this, a single unguarded `.stock` access can take the
                sticky "Add to cart" button down with it and the
                shopper sees a silent dead-Page — misinterpreted as
                "add to cart doesn't work". With the boundary the
                failure is contained, the shopper sees a retry CTA,
                and the rest of the UI keeps rendering. */}
            <Route path="/product/:id" element={<ErrorBoundary><ProductDetails /></ErrorBoundary>} />
            <Route path="/cart" element={<ErrorBoundary><Cart /></ErrorBoundary>} />
          </Route>

          {/* Account-only (orders, profile, wishlist, notifications).
              Guests still see these in the bottom nav but tapping them
              routes through RequireAuth which redirects to /login. */}
          <Route element={<RequireAuth><MobileShell /></RequireAuth>}>
            <Route path="/orders" element={<ErrorBoundary><Orders /></ErrorBoundary>} />
            <Route path="/orders/:id/track" element={<ErrorBoundary><TrackOrder /></ErrorBoundary>} />
            <Route path="/profile" element={<ErrorBoundary><Profile /></ErrorBoundary>} />
            <Route path="/profile/addresses" element={<ErrorBoundary><ProfileAddresses /></ErrorBoundary>} />
            <Route path="/profile/cards" element={<ErrorBoundary><ProfileCards /></ErrorBoundary>} />
            <Route path="/profile/preferences" element={<ErrorBoundary><ProfilePreferences /></ErrorBoundary>} />
            <Route path="/wishlist" element={<ErrorBoundary><Wishlist /></ErrorBoundary>} />
            <Route path="/notifications" element={<ErrorBoundary><Notifications /></ErrorBoundary>} />
          </Route>

          {/* Checkout — sticky CTA, no bottom nav. Public so a guest
              can deep-link straight here; each page bootstraps its own
              guest session via ensureGuestSession() on mount so the
              server-side user exists before the first auth-gated call.
              This mirrors Amazon's "checkout without an account" model
              and is required for the new "select / save-for-later"
              cart UX where guests routinely arrive at checkout with a
              mix of selected + unselected rows. */}

          <Route element={<TransactionLayout />}>
            <Route path="/checkout/shipping" element={<ErrorBoundary><CheckoutShipping /></ErrorBoundary>} />
            <Route path="/checkout/payment" element={<ErrorBoundary><CheckoutPayment /></ErrorBoundary>} />
            <Route path="/checkout/card/new" element={<ErrorBoundary><CheckoutCardNew /></ErrorBoundary>} />
            <Route path="/checkout/success/:orderId" element={<ErrorBoundary><CheckoutSuccess /></ErrorBoundary>} />
          </Route>

          <Route path="*" element={<Navigate to="/home" replace />} />

        </Routes>

      </Suspense>

    </>

  );

}
