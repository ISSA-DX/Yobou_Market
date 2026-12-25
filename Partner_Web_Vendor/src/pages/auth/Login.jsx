import { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useStore } from '../../store';
import Icon from '../../components/Icon';
import { t as translate } from '../../i18n/core';
import { LanguageSettings } from '../../i18n/react.jsx';
import partnerLogo from '../../assets/yobou-partner-logo.svg';
import GeometricBackground from '../../components/GeometricBackground';

// Partner sign-in — same brand treatment as the shopper login
// (APP_shopper_and_buyer, PR #17): full Yobou Express logo on the
// approved navy panel (#091F52) with the orange accent (#F58220),
// FR/EN chooser on the login screen, labelled fields, show/hide
// password, alert errors and 52px targets that flex at 360px.
// Auth logic and API calls are unchanged.
export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const login = useStore((s) => s.login);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (busy) return;
    setErr(''); setBusy(true);
    try {
      const user = await login(email, password);
      // Yobou couriers share this app and land on their delivery list.
      if (user.role === 'DRIVER') {
        navigate('/courier', { replace: true });
        return;
      }
      // Route based on vendor status. PENDING vendors land on the
      // "awaiting approval" page; APPROVED vendors go to the dashboard.
      if (user.role !== 'VENDOR') {
        await useStore.getState().logout();
        setErr(translate("This portal is for partners (vendors) and Yobou couriers only."));
        return;
      }
      if (user.vendor?.status === 'PENDING') {
        navigate('/onboarding-pending', { replace: true });
        return;
      }
      if (user.vendor?.status === 'REJECTED' || user.vendor?.status === 'SUSPENDED') {
        await useStore.getState().logout();
        setErr(translate("Your vendor account is not active. Contact the Yobou team for help."));
        return;
      }
      const from = location.state?.from?.pathname;
      navigate(from && from !== '/login' ? from : '/dashboard', { replace: true });
    } catch (e) {
      setErr(humanizeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative min-h-screen bg-surface px-4 py-6 sm:p-6">
      <GeometricBackground variant="light" className="geo-bg-fixed" />
      <div className="relative z-10 w-full max-w-[440px] mx-auto">
        {/* Full Yobou Express logo on the approved navy brand panel,
            with the FR/EN chooser kept right here. */}
        <div className="relative rounded-3xl overflow-hidden shadow-pop" style={{ background: 'linear-gradient(135deg,#091F52 0%,#0a2a8f 62%,#123a9e 100%)' }}>
          <GeometricBackground variant="dark" density={1.1} />
          <div className="relative z-10 px-5 sm:px-6 pt-7 pb-5 text-center">
            <img
              src={partnerLogo}
              alt="Yobou Partner"
              className="mx-auto w-full max-w-[240px] h-auto rounded-3xl bg-white p-2"
            />
            <div className="partner-awning mx-auto mt-3 max-w-[240px]" aria-hidden="true" />
            <p className="mt-4 text-white font-extrabold text-lg leading-snug">{translate('Your shop, rising — one order at a time.')}</p>
            <p className="mt-1 text-white/80 text-sm">{translate("Vendor portal")}</p>
            <div className="mx-auto mt-4 h-1 w-16 rounded-full" style={{ background: '#F58220' }} aria-hidden="true" />
          </div>
          <div className="relative z-10 px-5 pb-5">
            <LanguageSettings className="[&_button]:bg-white/10 [&_button]:text-white [&_button]:border-white/30 [&_button]:min-h-[48px]" />
          </div>
        </div>

        <div className="card p-5 sm:p-8 mt-4">
          <h1 className="page-title">{translate("Welcome back")}</h1>
          <p className="page-subtitle">{translate("Manage your products, orders, and analytics — or your deliveries if you're a Yobou courier.")}</p>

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
                placeholder={translate("vendor@example.com")}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="login-password" className="text-label-md font-semibold text-on-surface">{translate("Password")}</label>
              <div className="relative mt-1">
                <input
                  id="login-password"
                  className="input pr-14 min-h-[52px]"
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

            {err && (
              <div id="login-error" role="alert" className="flex items-start gap-2 rounded-xl border border-error/30 bg-error/5 px-3 py-2.5 text-error text-sm font-medium">
                <Icon name="error" className="text-[18px] shrink-0 mt-px" />
                <span>{err}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="btn-primary w-full min-h-[52px] py-3 text-base font-bold disabled:opacity-60"
              style={{ background: 'linear-gradient(90deg,#091F52,#123a9e)' }}
            >
              {busy && <Icon name="progress_activity" className="text-[18px] animate-spin" />} {translate("Sign in")}
            </button>

            <div className="text-center">
              <Link to="/forgot-password" className="text-sm text-primary font-medium inline-flex items-center min-h-[44px] px-2">{translate("Forgot password?")}</Link>
            </div>
          </form>

          <div className="mt-4 p-4 rounded-lg bg-primary/[0.05] border border-primary/15">
            <h2 className="text-sm font-bold text-on-surface">{translate("Not a partner yet?")}</h2>
            <Link
              to="/register"
              className="mt-3 w-full btn-secondary min-h-[52px] py-3 text-primary border-primary/30"
            >
              {translate("Apply to be a partner →")} <Icon name="arrow_forward" className="text-[18px]" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function humanizeError(e) {
  const code = e?.data?.error;
  const msg = e?.data?.message;
  if (code === 'CORS_BLOCKED') {
    return translate('This portal is not allowed to reach the server. The operator must add this origin to CORS_ORIGIN.');
  }
  if (code === 'NETWORK_ERROR') return translate('Cannot reach the server. Check your internet connection.');
  if (code === 'INVALID_CREDENTIALS') return translate('Email or password is incorrect.');
  if (code === 'TOO_MANY_ATTEMPTS') return translate('Too many wrong passwords. Wait 15 minutes or reset your password.');
  if (code === 'RATE_LIMITED') return translate('Too many attempts. Please wait a few minutes and try again.');
  if (code === 'VENDOR_PENDING') return translate('Your application is under review. We will email you once approved.');
  if (code === 'VENDOR_REJECTED') return translate('Your vendor application was not accepted. Contact the Yobou team.');
  if (code === 'VENDOR_SUSPENDED') return translate('Your vendor account is suspended. Contact the Yobou team.');
  if (code === 'ACCOUNT_DISABLED') return translate('Your account is disabled. Contact the Yobou team.');
  if (e instanceof TypeError) {
    return translate('Cannot reach the server. Check your internet connection, or contact the operator if this keeps happening.');
  }
  if (msg) return translate(msg);
  return translate('Something went wrong. Try again.');
}
