import { useEffect, useState } from 'react';

import { useNavigate, useLocation, Link } from 'react-router-dom';

import { useStore } from '../../store';

import { toast } from '../../lib/toast';

import Icon from '../../components/Icon';

import SocialLoginButtons from '../../components/auth/SocialLoginButtons.jsx';
import { t as translate } from '../../i18n/core';
import { LanguageSettings } from '../../i18n/react.jsx';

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

      // No /admin route in the shopper app (admins use the separate
      // admin app) — that path dead-ended on the catch-all redirect.
      if (from && from !== '/login' && !from.startsWith('/admin')) {

        navigate(from, { replace: true });

      } else navigate('/home');

    } catch (e) {

      setErr(humanizeError(e));

    } finally {

      setBusy(false);

    }

  }

  return (
    <div className="pt-2 pb-6 auth-page w-full max-w-[440px] mx-auto px-1">

      {/* Full Yobou Express logo on the approved navy brand panel,
          with the FR/EN chooser Issa loved on launch kept right here. */}
      <div className="reveal reveal-fade-up rounded-3xl overflow-hidden shadow-pop" style={{ background: 'linear-gradient(135deg,#091F52 0%,#0a2a8f 62%,#123a9e 100%)' }}>
        <div className="px-6 pt-7 pb-5 text-center">
          <img src="/yobou-logo-express-horizontal-800.png" alt="Yobou Express" className="mx-auto w-full max-w-[280px] h-auto rounded-2xl bg-white p-2" />
          <p className="mt-4 text-white font-extrabold text-lg leading-snug">{translate("Welcome to Yobou Express")}</p>
          <p className="mt-1 text-white/80 text-sm">{translate("Your market, delivered with care.")}</p>
          <div className="mx-auto mt-4 h-1 w-16 rounded-full" style={{ background: '#F58220' }} aria-hidden="true" />
        </div>
        <div className="px-5 pb-5">
          <LanguageSettings className="[&_button]:bg-white/10 [&_button]:text-white [&_button]:border-white/30 [&_button]:min-h-[48px]" />
        </div>
      </div>

      <div className="reveal-stagger stagger-up card p-6 sm:p-8 mt-4" style={{ "--stagger-step": "70ms" }}>

        <h1 className="page-title">{translate("Welcome back")}</h1>

        <p className="page-subtitle">{translate("Sign in to track orders, save favourites and check out faster.")}</p>

        {/* Role switcher removed — this is the customer app. Vendors sign in
            via the standalone Yobou Partner app. */}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">

          <div>
            <label htmlFor="login-email" className="text-label-md font-semibold text-on-surface">{translate("Email address")}</label>
            <input
              id="login-email"
              className="input mt-1 min-h-[52px]"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              autoFocus
              placeholder={translate("you@example.com")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="login-password" className="text-label-md font-semibold text-on-surface">{translate("Password")}</label>
            <div className="relative mt-1">
              <input
                id="login-password"
                className="input pr-12 min-h-[52px]"
                autoComplete="current-password"
                aria-describedby={err ? 'login-error' : undefined}
                type={show ? 'text' : 'password'}
                required
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                className="absolute right-1 top-1/2 -translate-y-1/2 p-3 min-w-[44px] min-h-[44px] text-on-surface-variant"
                aria-label={show ? translate("Hide password") : translate("Show password")}
                aria-pressed={show}
              >
                <Icon name={show ? 'visibility_off' : 'visibility'} className="text-[20px]" />
              </button>
            </div>

          </div>

          {err && <div id="login-error" role="alert" className="flex items-start gap-2 rounded-xl border border-error/30 bg-error/5 px-3 py-2.5 text-error text-sm font-medium"><Icon name="error" className="text-[18px] shrink-0 mt-px" /><span>{err}</span></div>}

          <button type="submit" disabled={busy} className="btn-primary w-full min-h-[52px] py-3 text-base font-bold disabled:opacity-60" style={{ background: 'linear-gradient(90deg,#091F52,#123a9e)' }}>
            {busy && <Icon name="progress_activity" className="text-[18px] animate-spin" />} {translate("Sign in")} </button>

          <div className="text-center">
            <Link to="/forgot-password" className="text-sm text-primary font-medium inline-flex items-center min-h-[44px] px-3">{translate("Forgot password?")}</Link>
          </div>

        </form>

        {/* Google / Apple sign-in is NOT wired yet (NS-006): the buttons
            below are rendered disabled with "Bientôt disponible" by
            SocialLoginButtons. The old mock links to /auth/google and
            /auth/apple (fake sign-in screens) were removed. */}
        <SocialLoginButtons />

        {/* Face ID prototype entry — honest simulation + device passkey
            shape, no server verification yet (docs/FACE-ID.md). */}
        <Link to="/face-id" className="mt-3 w-full btn-secondary py-3 text-primary border-primary/30">
          Face ID · Prototype <Icon name="arrow_forward" className="text-[18px]" />
        </Link>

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
            className="w-full text-sm text-on-surface-variant hover:text-primary py-2 min-h-[44px] disabled:opacity-50"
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

    return translate("This app is not allowed to reach the server. Please contact Yobou support.");

  }

  if (code === 'NETWORK_ERROR') return translate('Cannot reach the server. Check your internet connection.');

  if (code === 'INVALID_CREDENTIALS') return translate('Email or password is incorrect.');

  if (code === 'TOO_MANY_ATTEMPTS') return translate('Too many wrong passwords. Wait 15 minutes or reset your password.');

  if (code === 'RATE_LIMITED') return translate('Too many attempts. Please wait a few minutes and try again.');

  if (code === 'ACCOUNT_DISABLED') return translate('This account is disabled. Contact Yobou support.');

  if (code === 'VENDOR_PENDING') return translate('Your vendor account is awaiting admin approval.');

  if (code === 'VENDOR_REJECTED') return translate('Your vendor application was rejected. Contact support.');

  if (code === 'EMAIL_TAKEN') return translate('An account with that email already exists.');

  // Network-level failure (no `e.data`) — usually CORS preflight rejection or
  // the server being down. The TypeError is the browser's generic "Failed to
  // fetch" message.

  if (e instanceof TypeError) {

    return translate('Cannot reach the server. Check your internet connection, or contact support if this keeps happening.');

  }

  if (msg) return msg;

  return translate('Something went wrong. Try again.');

}
