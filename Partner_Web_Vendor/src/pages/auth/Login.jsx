import { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useStore } from '../../store';
import Icon from '../../components/Icon';
import { t as translate } from '../../i18n/core';
import { registerPushDevice } from '../../lib/registerPushDevice'; // stage-3b wiring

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
    setErr(''); setBusy(true);
    try {
      const user = await login(email, password);
      // Yobou couriers share this app and land on their delivery list.
      if (user.role === 'DRIVER') {
        registerPushDevice('partner').catch(() => {}); // stage-3b wiring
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
        registerPushDevice('partner').catch(() => {}); // stage-3b wiring
        navigate('/onboarding-pending', { replace: true });
        return;
      }
      if (user.vendor?.status === 'REJECTED' || user.vendor?.status === 'SUSPENDED') {
        await useStore.getState().logout();
        setErr(translate("Your vendor account is not active. Contact the Yobou team for help."));
        return;
      }
      registerPushDevice('partner').catch(() => {}); // stage-3b wiring
      const from = location.state?.from?.pathname;
      navigate(from && from !== '/login' ? from : '/dashboard', { replace: true });
    } catch (e) {
      setErr(humanizeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-surface p-6">
      <div className="w-full max-w-md">
        <div className="flex items-center gap-2 mb-6">
          <div className="w-10 h-10 rounded-md bg-gradient-to-br from-primary-container to-primary text-white flex items-center justify-center font-black shadow-pop text-lg">Y</div>
          <div>
            <div className="font-bold text-xl">{translate("Yobou Partner")}</div>
            <div className="text-label-md text-on-surface-variant">{translate("Vendor portal")}</div>
          </div>
        </div>

        <div className="card p-6">
          <h1 className="text-headline-lg font-bold">{translate("Sign in")}</h1>
          <p className="mt-1 text-on-surface-variant text-sm">{translate("Manage your products, orders, and analytics — or your deliveries if you're a Yobou courier.")}</p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="text-label-md text-on-surface-variant">{translate("Email")}</label>
              <input
                className="input mt-1"
                type="email"
                required
                autoFocus
                placeholder={translate("vendor@example.com")}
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

            {err && (
              <div className="text-error text-sm flex items-start gap-2">
                <Icon name="error" className="text-[18px] shrink-0" />
                <span>{err}</span>
              </div>
            )}

            <button type="submit" disabled={busy} className="btn-primary w-full py-3 disabled:opacity-60">
              {busy && <Icon name="progress_activity" className="text-[18px] animate-spin" />} {translate("Sign in")} </button>
            <div className="text-center">
              <Link to="/forgot-password" className="text-sm text-primary font-medium">{translate("Forgot password?")}</Link>
            </div>
          </form>

          <div className="mt-6 text-center text-sm text-on-surface-variant"> {translate("Not a partner yet?")}{' '}
            <Link to="/register" className="text-primary font-semibold">{translate("Apply to be a partner →")}</Link>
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
    return msg || "This portal is not allowed to reach the server. The operator must add this origin to CORS_ORIGIN.";
  }
  if (code === 'NETWORK_ERROR') return msg || 'Cannot reach the server. Check your internet connection.';
  if (code === 'INVALID_CREDENTIALS') return 'Email or password is incorrect.';
  if (code === 'TOO_MANY_ATTEMPTS') return 'Too many wrong passwords. Wait 15 minutes or reset your password.';
  if (code === 'RATE_LIMITED') return 'Too many attempts. Please wait a few minutes and try again.';
  if (code === 'VENDOR_PENDING') return 'Your application is under review. We will email you once approved.';
  if (code === 'VENDOR_REJECTED') return 'Your vendor application was not accepted. Contact the Yobou team.';
  if (code === 'VENDOR_SUSPENDED') return 'Your vendor account is suspended. Contact the Yobou team.';
  if (code === 'ACCOUNT_DISABLED') return 'Your account is disabled. Contact the Yobou team.';
  if (e instanceof TypeError) {
    return 'Cannot reach the server. Check your internet connection, or contact the operator if this keeps happening.';
  }
  if (msg) return msg;
  return 'Something went wrong. Try again.';
}