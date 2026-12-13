import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '../../store';
import Icon from '../../components/Icon';
import { formatPrice, CURRENCIES, DEFAULT_CURRENCY } from '../../lib/format';
import { LanguageSettings } from '../../i18n/react.jsx';
import { getLanguage } from '../../i18n/core';
import { t as translate } from '../../i18n/core';

const THEMES = [
  { code: 'light', label: 'Light', icon: 'light_mode' },
  { code: 'dark', label: 'Dark', icon: 'dark_mode' },
  { code: 'system', label: 'System default', icon: 'desktop_windows' },
];

export default function ProfilePreferences() {
  const navigate = useNavigate();
  const user = useStore((s) => s.user);
  const theme = useStore((s) => s.theme);
  const dark = useStore((s) => s.dark);
  const dataSaver = useStore((s) => s.dataSaver);
  const toggleDataSaver = useStore((s) => s.toggleDataSaver);
  const setTheme = useStore((s) => s.setTheme);
  const updatePreferences = useStore((s) => s.updatePreferences);

  const [prefs, setPrefs] = useState({
    language: getLanguage(),
    currency: DEFAULT_CURRENCY,
    notifyOrderUpdates: true,
    notifyPromotions: false,
    notifyShipping: true,
    marketingConsent: false,
  });
  const [savingFields, setSavingFields] = useState(new Set());
  const [savedFields, setSavedFields] = useState(new Set());
  const [error, setError] = useState('');

  useEffect(() => {
    if (user) {
      setPrefs({
        // Active UI language is the source of truth (explicit login/
        // settings choice); the profile value is synced to it.
        language: getLanguage(),
        currency: user.currency || DEFAULT_CURRENCY,
        notifyOrderUpdates: user.notifyOrderUpdates ?? true,
        notifyPromotions: user.notifyPromotions ?? false,
        notifyShipping: user.notifyShipping ?? true,
        marketingConsent: user.marketingConsent ?? false,
      });
    }
  }, [user]);

  async function save(field, value) {
    setSavingFields((s) => new Set(s).add(field));
    setError('');
    try {
      await updatePreferences({ [field]: value });
      setSavedFields((s) => new Set(s).add(field));
      setTimeout(() => {
        setSavedFields((s) => {
          const next = new Set(s);
          next.delete(field);
          return next;
        });
      }, 1500);
    } catch (e) {
      setError(translate('Could not save preference. Please try again.'));
      // Revert local state to user value on failure.
      if (user) setPrefs((p) => ({ ...p, [field]: user[field] }));
    } finally {
      setSavingFields((s) => {
        const next = new Set(s);
        next.delete(field);
        return next;
      });
    }
  }

  async function handleTheme(next) {
    const field = 'theme';
    setSavingFields((s) => new Set(s).add(field));
    setError('');
    try {
      setTheme(next, false); // Update UI/localStorage only.
      await updatePreferences({ theme: next }); // Single server save.
      setSavedFields((s) => new Set(s).add(field));
      setTimeout(() => {
        setSavedFields((s) => {
          const nextSet = new Set(s);
          nextSet.delete(field);
          return nextSet;
        });
      }, 1500);
    } catch (e) {
      setError(translate('Could not save theme. Please try again.'));
    } finally {
      setSavingFields((s) => {
        const next = new Set(s);
        next.delete(field);
        return next;
      });
    }
  }

  function change(field, value) {
    setPrefs((p) => ({ ...p, [field]: value }));
    save(field, value);
  }

  function toggle(field) {
    const next = !prefs[field];
    change(field, next);
  }

  const samplePrice = formatPrice(4999, prefs.currency, prefs.language);
  const isSaving = savingFields.size > 0;

  return (
    <div className="min-h-screen bg-surface">
      <header className="sticky top-0 z-10 bg-surface/95 backdrop-blur border-b border-outline-variant/30">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center gap-3">
          <button type="button" onClick={() => navigate('/profile')} className="w-11 h-11 -ml-2 rounded-full hover:bg-surface-low flex items-center justify-center shrink-0" aria-label={translate("Back")}>
            <Icon name="arrow_back" className="text-[22px]" />
          </button>
          {/* text-on-surface dropped — v0.3.20 h1 default = brand blue. */}
          <h1 className="text-lg font-bold">{translate("Preferences")}</h1>
          {isSaving && <span className="ml-auto text-label-sm text-on-surface-variant">{translate("Saving…")}</span>}
          {!isSaving && savedFields.size > 0 && (
            <span className="ml-auto text-label-sm text-green-600 flex items-center gap-1">
              <Icon name="check_circle" className="text-[16px]" /> {translate("Saved")} </span>
          )}
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6 space-y-6 pb-24">
        {error && (
          <div className="rounded-lg bg-red-50 text-red-700 px-4 py-3 text-sm border border-red-100">
            {error}
          </div>
        )}

        {/* Appearance / Theme */}
        <section className="reveal reveal-fade-up card p-4 md:p-5">
          {/* text-on-surface dropped (v0.3.20 h2 default = brand blue). */}
          <h2 className="text-base font-semibold mb-4 flex items-center gap-2">
            <Icon name="palette" className="text-[20px] text-primary" /> {translate("Appearance")} </h2>
          <div className="reveal-stagger stagger-pop grid grid-cols-1 sm:grid-cols-3 gap-3">
            {THEMES.map((t) => (
              <button
                key={t.code}
                onClick={() => handleTheme(t.code)}
                disabled={savingFields.has('theme')}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition ${
                  theme === t.code
                    ? 'border-primary bg-primary/5 text-primary'
                    : 'border-outline-variant/40 hover:bg-surface-low text-on-surface'
                } ${savingFields.has('theme') ? 'opacity-60' : ''}`}
              >
                <Icon name={t.icon} className="text-[22px]" />
                <span className="text-sm font-medium">{translate(t.label)}</span>
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-on-surface-variant"> {translate("Current look:")} <span className="font-medium text-on-surface">{dark ? translate("Dark") : translate("Light")}</span>
            {theme === 'system' && translate("(following your device)")}
          </p>
        </section>

        {/* Region */}
        <section className="reveal reveal-slide-left card p-4 md:p-5">
          {/* text-on-surface dropped (v0.3.20 h2 default = brand blue). */}
          <h2 className="text-base font-semibold mb-4 flex items-center gap-2">
            <Icon name="language" className="text-[20px] text-primary" /> {translate("Region")} </h2>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-on-surface mb-1.5">{translate("Language")}</label>
              <LanguageSettings
                disabled={savingFields.has('language')}
                onChange={(code) => change('language', code)}
              />
              <p className="mt-1.5 text-xs text-on-surface-variant"> {translate("Saved language:")} <span className="font-medium text-on-surface">{prefs.language.toUpperCase()}</span> </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-on-surface mb-1.5">{translate("Currency")}</label>
              <select
                value={prefs.currency}
                onChange={(e) => change('currency', e.target.value)}
                disabled={savingFields.has('currency')}
                className="w-full min-h-[44px] rounded-lg border border-outline-variant/50 bg-surface px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-60"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-on-surface-variant"> {translate("Sample price display:")} <span className="font-medium text-on-surface">{samplePrice}</span>
              </p>
            </div>
          </div>
        </section>

        {/* Notifications */}
        <section className="reveal reveal-slide-right card p-4 md:p-5">
          {/* text-on-surface dropped (v0.3.20 h2 default = brand blue). */}
          <h2 className="text-base font-semibold mb-4 flex items-center gap-2">
            <Icon name="notifications" className="text-[20px] text-primary" /> {translate("Notifications")} </h2>

          <div className="space-y-4">
            <Toggle
              icon="local_shipping"
              label={translate("Order & shipping updates")}
              desc={translate("Get notified when your order is confirmed, shipped, and delivered.")}
              checked={prefs.notifyShipping}
              onChange={() => toggle('notifyShipping')}
              busy={savingFields.has('notifyShipping')}
            />
            <Toggle
              icon="receipt_long"
              label={translate("Order status changes")}
              desc={translate("Alerts when an order is paid, processing, or cancelled.")}
              checked={prefs.notifyOrderUpdates}
              onChange={() => toggle('notifyOrderUpdates')}
              busy={savingFields.has('notifyOrderUpdates')}
            />
            <Toggle
              icon="sell"
              label={translate("Promotions and deals")}
              desc={translate("Occasional emails about sales, new arrivals, and recommendations.")}
              checked={prefs.notifyPromotions}
              onChange={() => toggle('notifyPromotions')}
              busy={savingFields.has('notifyPromotions')}
            />
            <Toggle
              icon="campaign"
              label={translate("Marketing consent")}
              desc={translate("Allow Yobou to use your preferences to personalize offers.")}
              checked={prefs.marketingConsent}
              onChange={() => toggle('marketingConsent')}
              busy={savingFields.has('marketingConsent')}
            />
          </div>
        </section>

        <section className="card p-4 md:p-5">
          <h2 className="text-base font-semibold text-on-surface mb-4 flex items-center gap-2">
            <Icon name="data_saver_on" className="text-[20px] text-primary" /> {translate("Data saver")} </h2>
          <Toggle
            icon="data_saver_on"
            label={translate("Reduce data usage")}
            desc={translate("Disable auto-playing carousels, image zoom animations, and non-essential media.")}
            checked={dataSaver}
            onChange={toggleDataSaver}
            busy={false}
          />
        </section>

        <section className="card p-4 md:p-5">
          <h2 className="text-base font-semibold text-on-surface mb-2 flex items-center gap-2">
            <Icon name="info" className="text-[20px] text-primary" /> {translate("About")} </h2>
          <p className="text-sm text-on-surface-variant"> {translate("Yobou v1.0.0 ·")}{' '}
            <Link to="/help" className="text-primary hover:underline inline-flex items-center min-h-[44px] px-1">{translate("Help center")}</Link>
          </p>
        </section>
      </main>
    </div>
  );
}

function Toggle({ icon, label, desc, checked, onChange, busy }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 w-9 h-9 rounded-full bg-surface-low flex items-center justify-center text-on-surface-variant">
          <Icon name={icon} className="text-[18px]" />
        </div>
        <div>
          <div className="text-sm font-medium text-on-surface">{label}</div>
          <div className="text-xs text-on-surface-variant mt-0.5">{desc}</div>
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={onChange}
        disabled={busy}
        className="relative inline-flex h-11 w-12 shrink-0 items-center justify-center focus:outline-none focus:ring-2 focus:ring-primary rounded-full"
      >
        <span className={`relative block h-7 w-12 rounded-full transition-colors ${checked ? 'bg-primary' : 'bg-outline-variant/50'} ${busy ? 'opacity-60' : ''}`}>
          <span
            className={`absolute top-1 inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
              checked ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </span>
      </button>
    </div>
  );
}
