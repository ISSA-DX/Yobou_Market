import { useEffect, useState } from 'react';

import { useNavigate, useLocation, Link } from 'react-router-dom';

import { useStore } from '../../store';

import { toast } from '../../lib/toast';

import Icon from '../../components/Icon';

import SocialLoginButtons from '../../components/auth/SocialLoginButtons.jsx';
import { t as translate } from '../../i18n/core';

export default function Login() {

  const navigate = useNavigate();

  const location = useLocation();

  const login = useStore((s) => s.login);

  const ensureGuestSession = useStore((s) => s.ensureGuestSession);

  // Renamed from `user` -> `authedUser` so it doesn't shadow the
  // `user` returned by `await login(...)` inside handleSubmit. Both
  // names mean "User row from the API" but in different scopes; the
  // old layout was confusing for readers.

  const authedUser = useStore((s) => s.user);

  // Already-signed-in users land on /login only via deep link, stale
  // back-button, or a share-link. Bounce them straight to /home so
  // they don't see a confusing login form when they're already
  // authenticated.

  useEffect(() => {
    if (authedUser) navigate('/home', { replace: true });
  }, [authedUser, navigate]);

  const [email, setEmail] = useState('');

  const [password, setPassword] = useState('');

  const [show, setShow] = useState(false);

  const [err, setErr] = useState('');

  const [busy, setBusy] = useState(false);

  // Tracks the in-flight POST /api/auth/guest from the "Continue
  // without an account" button so a rapid tapper can't fire parallel
  // mints. `busy` is the login-form spinner, intentionally separate.

  const [guestBusy, setGuestBusy] = useState(false);

  async function handleSubmit(e) {

    e.preventDefault();

    setErr(''); setBusy(true);

    try {

      const user = await login(email, password);

      // Honour the route the user was trying to reach, if any

      const from = location.state?.from?.pathname;

      if (from && from !== '/login') {

        navigate(from, { replace: true });

      } else if (user.role === 'ADMIN') navigate('/admin/dashboard');

      else navigate('/home');

    } catch (e) {

      setErr(humanizeError(e));

    } finally {

      setBusy(false);

    }

  }

  return (
    <div className="pt-2 pb-6 auth-page">

      {/* Brand + help live in TransactionLayout's header. */}

      <div className="reveal-stagger stagger-up card p-6 sm:p-8" style={{ "--stagger-step": "70ms" }}>

        <h1 className="page-title">{translate("Welcome back")}</h1>

        <p className="page-subtitle">{translate("Sign in to track orders, save favourites and check out faster.")}</p>

        {/* Role switcher removed — this is the customer app. Vendors sign in
            via the standalone Yobou Partner app. */}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">

          <div>
            <label className="text-label-md text-on-surface-variant">{translate("Email")}</label>
            <input
              className="input mt-1"
              type="email"
              required
              autoFocus
              placeholder={translate("you@example.com")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div>
            <label className="text-label-md text-on-surface-variant">{translate("Password")}</label>
            <div className="relative mt-1">
              <input
                className="input pr-10"
                type={show ? 'text' : 'password'}
                required
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-on-surface-variant"
                aria-label={translate("Show password")}
              >
                <Icon name={show ? 'visibility_off' : 'visibility'} className="text-[20px]" />
              </button>
            </div>

          </div>

          {err && <div className="text-error text-sm">{err}</div>}

          <button type="submit" disabled={busy} className="btn-primary w-full py-3 disabled:opacity-60">
            {busy && <Icon name="progress_activity" className="text-[18px] animate-spin" />} {translate("Sign in")} </button>

          <div className="text-center">
            <Link to="/forgot-password" className="text-sm text-primary font-medium">{translate("Forgot password?")}</Link>
          </div>

        </form>

        {/* Google / Apple sign-in is NOT wired yet (NS-006): the buttons
            below are rendered disabled with "Bientôt disponible" by
            SocialLoginButtons. The old mock links to /auth/google and
            /auth/apple (fake sign-in screens) were removed. */}
        <SocialLoginButtons />

        {/* Promoted from a tiny inline text-link to a framed card
            so a new visitor can't miss it. The Onboarding splash
            also routes here — making the alternative clear on this
            screen matters because the splash's "Create account"
            button won't be discovered if a returning-typed visitor
            hits Splash → Next × 2 → "Sign in" and never sees the
            secondary CTA. Solid bg-primary-container (not /40
            translucent) + a thicker outline border keeps it clearly
            separated from the .card p-6 wrapper above this div,
            which itself uses a low-opacity surface tint — a
            translucent card inside a translucent card would wash
            out and the new-user path would still look like
            ambient text. The label is an <h2> for screen-reader
            semantics (the parent already has an h1) so the
            alternative-path heading is discoverable to a11y tooling. */}

        {/* New-customer path: a clearly separated panel with a
            readable heading (the old white-on-blue label was invisible). */}

        <div className="mt-6 p-4 rounded-lg bg-primary/[0.05] border border-primary/15">

          <h2 className="text-sm font-bold text-on-surface">{translate("New to Yobou?")}</h2>

          <p className="text-label-md text-on-surface-variant mt-0.5">{translate("Create a free account in under a minute.")}</p>

          <Link
            to="/register"
            className="mt-3 w-full btn-secondary py-3 text-primary border-primary/30"
          > {translate("Create account")} <Icon name="arrow_forward" className="text-[18px]" />

          </Link>

        </div>

        {/* Escape hatch for the anonymous-browse path that Phase 1 made
            possible. Tapping "Continue without an account" transparently
            mints a silent guest-user via /api/auth/guest, so a feature-
            browser who doesn't want to register can still add to cart,
            select items, and start checkout. Keeps the new mandatory
            gate UX honest: sign-in appears, but is not a hard wall.
            Guards: guestBusy prevents the rapid-tap / parallel-mint
            path, and a null/failure return from ensureGuestSession
            surfaces a friendly error rather than silently doing
            nothing (the early version was a tap-and-stare trap). */}

        <div className="mt-3">

          <button
            type="button"
            disabled={busy || guestBusy}
            onClick={async () => {

              setErr('');

              setGuestBusy(true);

              // ensureGuestSession's contract is "returns null on
              // failure". The try/catch is defense-in-depth — a real
              // network / OOM throw bubbles up here and lands in the
              // same failure path. `void 0` instead of a comment-only
              // empty catch keeps strict-ESLint configs quiet. The
              // single `setGuestBusy(false)` below the try hoists
              // the re-enable ABOVE the terminal actions so it
              // always runs first — a cleaner mirror of `finally`
              // semantics and avoids React 18's "setState on
              // unmounted" warning on the fast-success branch
              // (where Login unmounts the moment `/home` mounts).

              let ensured = null;

              try {

                ensured = await ensureGuestSession();

              } catch { void 0; }

              setGuestBusy(false);

              if (ensured) navigate('/home', { replace: true });

              else {

                setErr(translate("Cannot start a guest session. Check your connection and try again."));

                toast.error(translate("Guest session failed."));

              }

            }}
            className="w-full text-sm text-on-surface-variant hover:text-primary py-2 disabled:opacity-50"
          >
            {guestBusy ? '…' : translate("Continue without an account →")}

          </button>

        </div>

      </div>

    </div>

  );

}

function humanizeError(e) {

  // Prefer the server's human-readable `message` when available — it usually
  // names the actual cause ("Email or password is incorrect.", "Origin ... is
  // not allowed...", "User is gone") and is more useful than the code.

  const code = e?.data?.error;

  const msg = e?.data?.message;

  if (code === 'CORS_BLOCKED') {

    return msg || "This app is not allowed to reach the server. The operator must add this app's origin to CORS_ORIGIN.";

  }

  if (code === 'NETWORK_ERROR') return msg || 'Cannot reach the server. Check your internet connection.';

  if (code === 'INVALID_CREDENTIALS') return 'Email or password is incorrect.';

  if (code === 'TOO_MANY_ATTEMPTS') return 'Too many wrong passwords. Wait 15 minutes or reset your password.';

  if (code === 'RATE_LIMITED') return 'Too many attempts. Please wait a few minutes and try again.';

  if (code === 'ACCOUNT_DISABLED') return 'This account is disabled. Contact Yobou support.';

  if (code === 'VENDOR_PENDING') return 'Your vendor account is awaiting admin approval.';

  if (code === 'VENDOR_REJECTED') return 'Your vendor application was rejected. Contact support.';

  if (code === 'EMAIL_TAKEN') return 'An account with that email already exists.';

  // Network-level failure (no `e.data`) — usually CORS preflight rejection or
  // the server being down. The TypeError is the browser's generic "Failed to
  // fetch" message.

  if (e instanceof TypeError) {

    return 'Cannot reach the server. Check your internet connection, or contact support if this keeps happening.';

  }

  if (msg) return msg;

  return 'Something went wrong. Try again.';

}
