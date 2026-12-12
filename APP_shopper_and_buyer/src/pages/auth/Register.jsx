import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useStore } from '../../store';
import Icon from '../../components/Icon';
import { termsUrl, privacyUrl } from '../../lib/legal';
import { t as translate } from '../../i18n/core';

export default function Register() {
  const navigate = useNavigate();
  const register = useStore((s) => s.register);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!acceptTerms) {
      setErr(translate("Please accept the Terms of Service to create your account."));
      return;
    }
    setErr(''); setBusy(true);
    try {
      await register({ name, email, password, acceptTerms: true });
      navigate('/home');
    } catch (e) {
      setErr(humanizeError(e.data?.error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pt-2 pb-6 auth-page">
      {/* Header row used to carry a Y+ 'Yobou' wordmark above the
          <h1>Create account</h1> below it — duplicate brand chrome.
          The card already brands the page via the welcome message;
          the wordmark atop it was repetition. Help affordance
          stays, end-aligned, with reduced top padding to claw back
          vertical real estate. */}
      {/* Brand + help live in TransactionLayout's header. */}
      <div className="reveal-stagger stagger-blur card p-6 sm:p-8" style={{ "--stagger-step": "70ms" }}>
        <h1 className="page-title">{translate("Create account")}</h1>
        <p className="page-subtitle">{translate("Join Yobou — free delivery over $50 and pay on delivery.")}</p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="text-label-md text-on-surface-variant">{translate("Full name")}</label>
            <input
              className="input mt-1"
              type="text"
              required
              placeholder={translate("Jane Doe")}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label className="text-label-md text-on-surface-variant">{translate("Email")}</label>
            <input
              className="input mt-1"
              type="email"
              required
              placeholder={translate("you@example.com")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div>
            <label className="text-label-md text-on-surface-variant">{translate("Password (min 8 chars)")}</label>
            <div className="relative mt-1">
              <input
                className="input pr-10"
                type={show ? 'text' : 'password'}
                required
                minLength={8}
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

          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} />
            <span> {translate("I agree to the")}{' '}
              <a href={termsUrl} target="_blank" rel="noopener noreferrer" className="text-primary font-semibold">{translate("Terms of Service")}</a>
              {' '}{translate("and")}{' '}
              <a href={privacyUrl} target="_blank" rel="noopener noreferrer" className="text-primary font-semibold">{translate("Privacy Policy")}</a>.
            </span>
          </label>

          {err && <div className="text-error text-sm">{err}</div>}

          <button type="submit" disabled={busy || !acceptTerms} className="btn-primary w-full py-3 disabled:opacity-60">
            {busy && <Icon name="progress_activity" className="text-[18px] animate-spin" />} {translate("Create account")} </button>
        </form>

        <div className="mt-6 text-center text-sm text-on-surface-variant"> {translate("Already have an account?")}{' '}
          <Link to="/login" className="text-primary font-semibold">{translate("Sign in")}</Link>
        </div>
      </div>
    </div>
  );
}

function humanizeError(code) {
  switch (code) {
    case 'EMAIL_TAKEN': return translate('An account with that email already exists.');
    case 'INVALID_INPUT': return translate('Please check your details and try again.');
    case 'RATE_LIMITED': return translate('Too many sign-ups from this network. Please try again later.');
    default: return translate('Something went wrong. Try again.');
  }
}
