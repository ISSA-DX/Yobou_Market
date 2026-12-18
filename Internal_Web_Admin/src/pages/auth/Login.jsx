import { useEffect, useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useStore } from '../../store';
import { wakeApi } from '../../api';
import Icon from '../../components/Icon';
import { t as translate } from '../../i18n/core';
import { LanguageSettings } from '../../i18n/react.jsx';

// Admin sign-in — same brand treatment as the shopper login (PR #17):
// full Yobou Express logo on the approved navy panel (#091F52, orange
// #F58220 accent), FR/EN chooser kept on the screen, labelled 52px
// fields that fit a 360px phone, show/hide password and alert errors.
// Auth logic is unchanged: admin role only, honour the return route.
export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const login = useStore((s) => s.login);
  const user = useStore((s) => s.user);
  useEffect(() => { wakeApi(); }, []);
  useEffect(() => {
    if (user?.role === 'ADMIN') navigate(location.state?.from?.pathname || '/dashboard', { replace: true });
  }, [user, navigate, location]);
  const registerAdmin = useStore((s) => s.registerAdmin);
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [inviteKey, setInviteKey] = useState('');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [remember, setRemember] = useState(true);

  async function handleSubmit(e) {
    e.preventDefault();
    setErr('');
    if (mode === 'register') {
      if (password.length < 8) { setErr(translate("Password must be at least 8 characters.")); return; }
      if (password !== confirm) { setErr(translate("Passwords do not match.")); return; }
    }
    setBusy(true);
    try {
      const user = mode === 'register'
        ? await registerAdmin(name.trim(), email, password, inviteKey.trim(), remember)
        : await login(email, password, remember);
      if (user.role !== 'ADMIN') {
        // This portal is admin-only. Bounce non-admins immediately.
        await useStore.getState().logout();
        setErr(translate("This portal is for administrators only."));
        return;
      }
      const from = location.state?.from?.pathname;
      navigate(from && from !== '/login' ? from : '/dashboard', { replace: true });
    } catch (e) {
      if (e?.data?.error === 'ACCOUNT_EXISTS_USE_LOGIN' || e?.data?.error === 'EMAIL_TAKEN') setMode('login');
      setErr(humanizeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-surface lg:grid lg:grid-cols-[minmax(420px,44%)_1fr]">
      {/* Brand platform panel (desktop) / header (mobile) */}
      <section
        className="relative overflow-hidden px-6 py-8 sm:px-10 lg:min-h-screen lg:flex lg:flex-col lg:justify-between"
        style={{ background: 'linear-gradient(145deg,#091F52 0%,#0a2a8f 62%,#123a9e 100%)' }}
      >
        <div>
          <img
            src={`${import.meta.env.BASE_URL}yobou-admin-express-horizontal-800.png`}
            alt="Yobou Express"
            className="w-full max-w-[340px] h-auto rounded-2xl"
          />
          <p className="mt-8 text-white font-extrabold text-2xl lg:text-4xl leading-tight">{translate("Welcome to Yobou Admin")}</p>
          <p className="mt-3 text-white/80 text-sm lg:text-base max-w-md">{translate("Desktop admin platform for the Yobou team.")}</p>
          <p className="mt-2 text-white/70 text-sm max-w-md">{translate("Manage products, bazin fabric, orders and vendors from your laptop.")}</p>
          <div className="mt-6 h-1 w-16 rounded-full" style={{ background: '#F58220' }} aria-hidden="true" />
        </div>
        <div className="mt-8 lg:mt-12 max-w-md">
          <LanguageSettings className="[&_button]:bg-white/10 [&_button]:text-white [&_button]:border-white/30 [&_button]:min-h-[48px]" />
          <p className="mt-4 text-white/60 text-label-md">{translate("Cash on delivery only")} · {translate("Delivery fee to be confirmed")}</p>
        </div>
      </section>

      <main className="flex items-center justify-center p-4 sm:p-8 lg:p-12">
        <div className="w-full max-w-[520px]">
          <div className="card p-6 sm:p-8">
            <h1 className="page-title">{mode === 'register' ? translate("Create your admin account") : translate("Sign in")}</h1>
            <p className="page-subtitle">{translate("Administrator access only.")}</p>
            <p className="mt-1 text-sm text-on-surface-variant">{mode === 'register' ? translate("Admin access is by invitation only: enter the access key given by the main admin.") : translate("Sign in to manage the marketplace.")}</p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {mode === 'register' && (
                <div>
                  <label htmlFor="register-name" className="text-label-md font-semibold text-on-surface">{translate("Full name")}</label>
                  <input id="register-name" className="input mt-1 min-h-[52px]" type="text" autoComplete="name" required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
                </div>
              )}
              <div>
                <label htmlFor="login-email" className="text-label-md font-semibold text-on-surface">{translate("Email address")}</label>
                <input id="login-email" className="input mt-1 min-h-[52px]" type="email" autoComplete="email" inputMode="email" required autoFocus={mode === 'login'} aria-describedby={err ? 'login-error' : undefined} placeholder={translate("you@example.com")} value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div>
                <label htmlFor="login-password" className="text-label-md font-semibold text-on-surface">{translate("Password")}</label>
                <div className="relative mt-1">
                  <input id="login-password" className="input pr-12 min-h-[52px]" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} aria-describedby={err ? 'login-error' : undefined} type={show ? 'text' : 'password'} required placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />
                  <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-1 top-1/2 -translate-y-1/2 p-3 min-w-[44px] min-h-[44px] text-on-surface-variant" aria-label={show ? translate("Hide password") : translate("Show password")} aria-pressed={show}>
                    <Icon name={show ? 'visibility_off' : 'visibility'} className="text-[20px]" />
                  </button>
                </div>
              </div>
              {mode === 'register' && (
                <div>
                  <label htmlFor="invite-key" className="text-label-md font-semibold text-on-surface">{translate("Invitation access key")}</label>
                  <input id="invite-key" className="input mt-1 min-h-[52px]" type="text" autoComplete="off" required value={inviteKey} onChange={(e) => setInviteKey(e.target.value)} placeholder="yobou_inv_…" />
                </div>
              )}
              {mode === 'register' && (
                <div>
                  <label htmlFor="register-confirm" className="text-label-md font-semibold text-on-surface">{translate("Confirm password")}</label>
                  <input id="register-confirm" className="input mt-1 min-h-[52px]" type={show ? 'text' : 'password'} autoComplete="new-password" required placeholder="••••••••" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
                </div>
              )}
              {err && (
                <div id="login-error" role="alert" className="flex items-start gap-2 rounded-xl border border-error/30 bg-error/5 px-3 py-2.5 text-error text-sm font-medium">
                  <Icon name="error" className="text-[18px] shrink-0 mt-px" /><span>{err}</span>
                </div>
              )}
              <label className="flex items-center gap-3 min-h-[44px] text-sm font-medium cursor-pointer">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-5 w-5 accent-[#F58220]" />
                {translate("Keep me signed in on this device (90 days)")}
              </label>
              <button type="submit" disabled={busy} className="btn-primary w-full min-h-[52px] py-3 text-base font-bold disabled:opacity-60">
                {busy && <Icon name="progress_activity" className="text-[18px] animate-spin" />} {mode === 'register' ? translate("Create admin account") : translate("Sign in")}
              </button>
              <div className="text-center">
                {mode === 'login' ? (
                  <>
                    <p className="text-sm text-on-surface-variant">{translate("New administrator?")}</p>
                    <button type="button" onClick={() => { setMode('register'); setErr(''); }} className="inline-flex items-center min-h-[44px] px-2 text-sm text-primary font-semibold">{translate("Create admin account")}</button>
                    <div><Link to="/forgot-password" className="inline-flex items-center min-h-[44px] px-2 text-sm text-primary font-medium">{translate("Forgot password?")}</Link></div>
                  </>
                ) : (
                  <>
                    <p className="text-sm text-on-surface-variant">{translate("Already have an admin account?")}</p>
                    <button type="button" onClick={() => { setMode('login'); setErr(''); }} className="inline-flex items-center min-h-[44px] px-2 text-sm text-primary font-semibold">{translate("Sign in")}</button>
                  </>
                )}
              </div>
            </form>
          </div>
          {import.meta.env.DEV && (
            <p className="mt-4 text-center text-label-md text-on-surface-variant"> {translate("Demo: admin@yobou.test / Admin123!")} </p>
          )}
        </div>
      </main>
    </div>
  );
}

function humanizeError(e) {
  // Map server codes to translated copy. The server's English `message`
  // is deliberately NOT shown verbatim: in French mode it would leak
  // untranslated text (and occasionally internal detail) to the admin.
  const code = e?.data?.error;
  if (code === 'CORS_BLOCKED') {
    return translate("This portal is not allowed to reach the server. The operator must add this origin to CORS_ORIGIN.");
  }
  if (code === 'NETWORK_ERROR') return translate('Cannot reach the server. Check your internet connection.');
  if (code === 'INVALID_CREDENTIALS') return translate('Email or password is incorrect.');
  if (code === 'ADMIN_REGISTRATION_NOT_AUTHORISED') return translate('This email is not authorised to create an admin account.');
  if (code === 'EMAIL_TAKEN' || code === 'ACCOUNT_EXISTS_USE_LOGIN') return translate('An account already exists for this email. Sign in or reset your password.');
  if (code === 'INVALID_INPUT') return translate('Check the form and try again.');
  if (code === 'TOO_MANY_ATTEMPTS') return translate('Too many wrong passwords. Wait 15 minutes or reset your password.');
  if (code === 'RATE_LIMITED') return translate('Too many attempts. Please wait a few minutes and try again.');
  if (code === 'VENDOR_PENDING' || code === 'VENDOR_REJECTED') return translate('This portal is for administrators only.');
  if (e instanceof TypeError) {
    return translate('Cannot reach the server. Check your internet connection, or contact the operator if this keeps happening.');
  }
  return translate('Something went wrong. Try again.');
}
