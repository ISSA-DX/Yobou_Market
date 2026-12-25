import { useEffect, useRef, useState } from 'react';
import { api, apiForm } from '../../api';
import Icon from '../../components/Icon';
import { useApi, RetryError } from '../../useApi.jsx';
import { useStore } from '../../store';
import { toast } from '../../lib/toast';
import { LanguageSettings } from '../../i18n/react.jsx';
import { storeUrl } from '../../lib/storefront';
import { t as translate } from '../../i18n/core';
import { categoryLabel } from '../../lib/categoryName';
import { statusLabel } from '../../components/StatusBadge';

const SUGGESTED_CATEGORIES = [
  'Electronics', 'Fashion', 'Home', 'Beauty', 'Grocery',
  'Sports', 'Toys', 'Books', 'Health', 'Auto',
];

// Three-way theme picker. Mirrors the shopper's ProfilePreferences and
// the admin's Appearance page. The store's setTheme() handles the
// localStorage class toggle + server PATCH in one call.
const THEMES = [
  { code: 'light', label: 'Light', icon: 'light_mode', desc: 'Always use the light palette.' },
  { code: 'dark', label: 'Dark', icon: 'dark_mode', desc: 'Always use the dark palette.' },
  { code: 'system', label: 'System default', icon: 'desktop_windows', desc: 'Follow your device setting.' },
];

export default function Profile() {
  const user = useStore((s) => s.user);
  const setUser = useStore((s) => s.setUser);
  const theme = useStore((s) => s.theme);
  const dark = useStore((s) => s.dark);
  const setTheme = useStore((s) => s.setTheme);
  const [themeSaving, setThemeSaving] = useState(false);
  const profileApi = useApi('/api/vendors/me');

  const [form, setForm] = useState({
    businessName: '',
    phone: '',
    licenseUrl: '',
    categories: [],
    logoUrl: '',
    bannerUrl: '',
    description: '',
  });
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  // Image upload state — shared between logo and banner.
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const logoInputRef = useRef(null);
  const bannerInputRef = useRef(null);

  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwBusy, setPwBusy] = useState(false);
  const [pwErr, setPwErr] = useState('');
  const [pwOk, setPwOk] = useState('');

  const [prefs, setPrefs] = useState({
    notifyOrderUpdates: true,
    notifyShipping: true,
    notifyPromotions: false,
  });
  const [prefsBusy, setPrefsBusy] = useState(false);

  const initedRef = useRef(false);
  useEffect(() => {
    if (initedRef.current) return; // never clobber unsaved edits on refresh
    if (profileApi.data?.vendor) {
      initedRef.current = true;
      const v = profileApi.data.vendor;
      setForm({
        businessName: v.businessName || '',
        phone: v.phone || '',
        licenseUrl: v.licenseUrl || '',
        categories: Array.isArray(v.categories) ? v.categories : [],
        logoUrl: v.logoUrl || '',
        bannerUrl: v.bannerUrl || '',
        description: v.description || '',
      });
    }
    if (user) {
      setPrefs({
        notifyOrderUpdates: user.notifyOrderUpdates ?? true,
        notifyShipping: user.notifyShipping ?? true,
        notifyPromotions: user.notifyPromotions ?? false,
      });
    }
  }, [profileApi.data, user]);

  function update(k, v) {
    setSaved(false);
    setForm((f) => ({ ...f, [k]: v }));
  }

  function toggleCategory(cat) {
    setForm((f) => ({
      ...f,
      categories: f.categories.includes(cat)
        ? f.categories.filter((c) => c !== cat)
        : [...f.categories, cat],
    }));
  }

  async function saveProfile() {
    if (busy || !profileApi.data) return;
    setBusy(true);
    setErr('');
    try {
      await api('/api/vendors/me', { method: 'PATCH', body: { ...form, licenseUrl: form.licenseUrl?.trim() || null, logoUrl: form.logoUrl?.trim() || null, bannerUrl: form.bannerUrl?.trim() || null } });
      toast.success(translate("Business profile updated"));
      setSaved(true);
      profileApi.refetch();
    } catch (e) {
      setErr(e.data?.message ? translate(e.data.message) : e.data?.error ? translate(e.data.error) : translate('Could not save profile.'));
    } finally {
      setBusy(false);
    }
  }

  async function uploadImage(file, kind) {
    if (!file) return;
    if (kind === 'logo') setUploadingLogo(true); else setUploadingBanner(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await apiForm('/api/products/upload', { body: fd });
      if (res?.url) {
        update(kind === 'logo' ? 'logoUrl' : 'bannerUrl', res.url);
        toast.success(kind === 'logo' ? translate('Logo uploaded') : translate('Banner uploaded'));
      } else {
        toast.error(translate('Could not upload image.'));
      }
    } catch (e) {
      toast.error(e.data?.message ? translate(e.data.message) : translate('Could not upload image.'));
    } finally {
      if (kind === 'logo') setUploadingLogo(false); else setUploadingBanner(false);
    }
  }

  function onFile(kind, e) {
    const file = e.target.files?.[0];
    if (file) uploadImage(file, kind);
    e.target.value = ''; // allow re-uploading the same file
  }

  async function changePassword() {
    setPwErr('');
    setPwOk('');
    if (pw.next.length < 8) {
      setPwErr(translate("New password must be at least 8 characters."));
      return;
    }
    if (pw.next !== pw.confirm) {
      setPwErr(translate("New passwords do not match."));
      return;
    }
    setPwBusy(true);
    try {
      await api('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword: pw.current, newPassword: pw.next },
      });
      setPwOk(translate("Password updated."));
      setPw({ current: '', next: '', confirm: '' });
    } catch (e) {
      setPwErr(e.data?.message ? translate(e.data.message) : translate('Could not change password.'));
    } finally {
      setPwBusy(false);
    }
  }

  async function savePrefs() {
    setPrefsBusy(true);
    try {
      const res = await api('/api/auth/me', { method: 'PATCH', body: prefs });
      if (res?.user) setUser(res.user);
      toast.success(translate("Notification preferences saved"));
    } catch (e) {
      toast.error(e.data?.message ? translate(e.data.message) : translate('Could not save preferences.'));
    } finally {
      setPrefsBusy(false);
    }
  }

  if (profileApi.error && !profileApi.data) {
    return <RetryError message={translate("Couldn't load your profile.")} onRetry={profileApi.refetch} />;
  }
  if (!profileApi.data) {
    return <div className="p-8 text-center text-on-surface-variant">{translate("Loading…")}</div>;
  }

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-headline-lg font-bold">{translate("My profile")}</h1>
        <p className="text-on-surface-variant text-sm">{translate("Manage your business profile, brand assets, payouts, and account settings.")}</p>
      </div>

      {/* Account */}
      <div className="card p-5 space-y-3">
        <h2 className="font-bold">{translate("Account")}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div>
            <div className="text-label-md text-on-surface-variant">{translate("Name")}</div>
            <div className="font-semibold">{user?.name || '—'}</div>
          </div>
          <div>
            <div className="text-label-md text-on-surface-variant">{translate("Email")}</div>
            <div className="font-semibold">{user?.email || '—'}</div>
          </div>
          <div>
            <div className="text-label-md text-on-surface-variant">{translate("Role")}</div>
            <div className="font-semibold">{user?.role ? translate({ VENDOR: 'Vendor', DRIVER: 'Courier', ADMIN: 'Admin', CUSTOMER: 'Customer' }[user.role] || user.role) : '—'}</div>
          </div>
          <div>
            <div className="text-label-md text-on-surface-variant">{translate("Status")}</div>
            <div className="font-semibold">{user?.vendor?.status ? statusLabel(user.vendor.status) : '—'}</div>
          </div>
        </div>
      </div>

      <div className="card p-5 space-y-3">
        <h2 className="font-bold">{translate("Language")}</h2>
        <LanguageSettings onChange={async (code) => {
          try {
            const res = await api('/api/auth/me', { method: 'PATCH', body: { language: code } });
            if (res?.user) setUser(res.user);
          } catch { /* device choice already applied instantly */ }
        }} />
      </div>

      {/* Brand assets: logo + banner */}
      <div className="card p-5 space-y-4">
        <h2 className="font-bold">{translate("Brand assets")}</h2>
        <p className="text-label-md text-on-surface-variant"> {translate("The logo and banner are shown on your store listings. Square logo recommended (e.g. 512×512). Banner works best at 1200×400.")} </p>

        {/* Banner — wide preview */}
        <div>
          <label className="text-label-md text-on-surface-variant">{translate("Banner")}</label>
          <div className="mt-2 h-32 rounded-lg bg-surface-low border border-outline-variant/30 overflow-hidden flex items-center justify-center">
            {form.bannerUrl ? (
              <img src={form.bannerUrl} alt={translate("Banner preview")} loading="lazy" decoding="async" className="w-full h-full object-cover" />
            ) : (
              <div className="text-on-surface-variant text-sm flex items-center gap-2">
                <Icon name="image" /> {translate("No banner yet")} </div>
            )}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <input ref={bannerInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => onFile('banner', e)} />
            <button type="button" onClick={() => bannerInputRef.current?.click()} disabled={uploadingBanner} className="btn-secondary">
              {uploadingBanner ? <Icon name="progress_activity" className="text-[18px] animate-spin" /> : <Icon name="upload" />}
              {form.bannerUrl ? translate("Replace") : translate("Upload")} {translate("banner")} </button>
            {form.bannerUrl && (
              <button type="button" onClick={() => update('bannerUrl', '')} className="text-label-md text-error hover:underline min-h-[40px] px-2"> {translate("Remove")} </button>
            )}
          </div>
        </div>

        {/* Store page copy — shown on the public store page and in
            "Shop by store" on category pages. */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="store-description" className="text-label-md text-on-surface-variant">{translate("Store description")}</label>
            {profileApi.data?.vendor?.id && (
              <a href={storeUrl(profileApi.data.vendor.id)} target="_blank" rel="noreferrer" className="text-label-md text-primary font-semibold inline-flex items-center gap-1 min-h-[40px] px-1"> {translate("View my store")} <Icon name="open_in_new" className="text-[16px]" />
              </a>
            )}
          </div>
          <textarea
            id="store-description"
            className="input w-full mt-1 min-h-[90px]"
            maxLength={600}
            value={form.description}
            onChange={(e) => update('description', e.target.value)}
            placeholder={translate("What you sell, where you deliver from, and what makes your store special.")}
          />
          <div className="text-label-sm text-on-surface-variant mt-1">{form.description.length}/600 · {translate("Shown on your public store page.")}</div>
        </div>

        {/* Logo — square preview */}
        <div>
          <label className="text-label-md text-on-surface-variant">{translate("Logo")}</label>
          <div className="mt-2 flex items-center gap-4">
            <div className="w-24 h-24 rounded-lg bg-surface-low border border-outline-variant/30 overflow-hidden flex items-center justify-center shrink-0">
              {form.logoUrl ? (
                <img src={form.logoUrl} alt={translate("Logo preview")} loading="lazy" decoding="async" className="w-full h-full object-cover" />
              ) : (
                <Icon name="storefront" className="text-[36px] text-on-surface-variant" />
              )}
            </div>
            <div className="flex items-center gap-2">
              <input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => onFile('logo', e)} />
              <button type="button" onClick={() => logoInputRef.current?.click()} disabled={uploadingLogo} className="btn-secondary">
                {uploadingLogo ? <Icon name="progress_activity" className="text-[18px] animate-spin" /> : <Icon name="upload" />}
                {form.logoUrl ? translate("Replace") : translate("Upload")} {translate("logo")} </button>
              {form.logoUrl && (
                <button type="button" onClick={() => update('logoUrl', '')} className="text-label-md text-error hover:underline min-h-[40px] px-2"> {translate("Remove")} </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Appearance / theme picker. Three-way selector — same as the
          shopper + admin. setTheme handles the localStorage + class
          toggle + (when signed in) the server PATCH in one call. */}
      <div className="card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Icon name="palette" className="text-[22px] text-primary" />
          <h2 className="font-bold">{translate("Appearance")}</h2>
        </div>
        <p className="text-label-md text-on-surface-variant"> {translate("Choose how the partner portal looks. Your choice syncs across devices.")} </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {THEMES.map((t) => {
            const active = theme === t.code;
            return (
              <button
                key={t.code}
                type="button"
                onClick={async () => {
                  if (t.code === theme || themeSaving) return;
                  setThemeSaving(true);
                  try {
                    await setTheme(t.code, true);
                  } catch (e) {
                    toast.error(e?.data?.message ? translate(e.data.message) : translate("Could not save theme."));
                  } finally {
                    setThemeSaving(false);
                  }
                }}
                disabled={themeSaving}
                aria-pressed={active}
                className={`flex flex-col items-start gap-1.5 p-3 rounded-xl border text-left transition ${
                  active
                    ? 'border-primary bg-primary/5'
                    : 'border-outline-variant/40 hover:bg-surface-low'
                } ${themeSaving ? 'opacity-60' : ''}`}
              >
                <div className="flex items-center gap-2">
                  <Icon name={t.icon} className={`text-[20px] ${active ? 'text-primary' : 'text-on-surface-variant'}`} />
                  <span className={`text-sm font-semibold ${active ? 'text-primary' : 'text-on-surface'}`}>{translate(t.label)}</span>
                </div>
                <div className="text-label-sm text-on-surface-variant">{translate(t.desc)}</div>
              </button>
            );
          })}
        </div>
        <p className="text-label-sm text-on-surface-variant"> {translate("Current look:")} <span className="font-medium text-on-surface">{dark ? translate("Dark") : translate("Light")}</span>
          {theme === 'system' && translate("(following your device)")}
        </p>
      </div>

      {/* Business */}
      <div className="card p-5 space-y-4">
        <h2 className="font-bold">{translate("Business profile")}</h2>
        {err && (
          <div className="card p-3 bg-error/10 text-error text-sm flex items-start gap-2">
            <Icon name="error" className="text-[18px] shrink-0" />
            <span>{err}</span>
          </div>
        )}
        {saved && (
          <div className="card p-3 bg-tertiary/10 text-tertiary text-sm flex items-start gap-2">
            <Icon name="check_circle" className="text-[18px] shrink-0" />
            <span>{translate("Profile saved. Admin will be notified of category changes.")}</span>
          </div>
        )}
        <div>
          <label className="text-label-md text-on-surface-variant">{translate("Business name")}</label>
          <input
            value={form.businessName}
            onChange={(e) => update('businessName', e.target.value)}
            className="input mt-1 w-full"
          />
        </div>
        <div>
          <label className="text-label-md text-on-surface-variant">{translate("Phone")}</label>
          <input
            value={form.phone}
            onChange={(e) => update('phone', e.target.value)}
            className="input mt-1 w-full"
          />
        </div>
        <div>
          <label className="text-label-md text-on-surface-variant">{translate("Business license URL")}</label>
          <input
            value={form.licenseUrl}
            onChange={(e) => update('licenseUrl', e.target.value)}
            className="input mt-1 w-full"
            placeholder="https://…"
          />
        </div>
        <div>
          <label className="text-label-md text-on-surface-variant">{translate("Categories")}</label>
          <div className="mt-2 flex flex-wrap gap-2">
            {[...SUGGESTED_CATEGORIES, ...form.categories.filter((c) => !SUGGESTED_CATEGORIES.includes(c))].map((cat) => {
              const on = form.categories.includes(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => toggleCategory(cat)}
                  aria-pressed={on}
                  className={`px-3 py-1.5 min-h-[40px] rounded-full text-label-md ${
                    on ? 'bg-primary text-white' : 'bg-surface-low text-on-surface-variant hover:bg-surface-high'
                  }`}
                >
                  {categoryLabel(cat)}
                </button>
              );
            })}
          </div>
        </div>
        <div className="pt-2 flex justify-end">
          <button onClick={saveProfile} disabled={busy} className="btn-primary">
            {busy && <Icon name="progress_activity" className="text-[18px] animate-spin" />} {translate("Save business profile")} </button>
        </div>
      </div>

      {/* Payout — placeholder until Stripe Connect lands. */}
      <div className="card p-5 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="font-bold">{translate("Payout details")}</h2>
            <p className="text-label-md text-on-surface-variant"> {translate("Online payout setup is not available yet. Yobou tracks payouts manually each cycle — request a payout from the Payouts page.")} </p>
          </div>
          <span className="chip">
            <Icon name="hourglass_empty" className="text-[14px]" /> {translate("Coming soon")} </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3 rounded-md bg-surface-low text-label-md text-on-surface-variant flex items-center gap-2">
            <Icon name="account_balance" /> {translate("Bank account · not configured")} </div>
          <div className="p-3 rounded-md bg-surface-low text-label-md text-on-surface-variant flex items-center gap-2">
            <Icon name="credit_card" /> {translate("Payout method · manual")} </div>
        </div>
        <div className="text-label-sm text-on-surface-variant"> {translate("Online payout setup is not available yet. Yobou tracks payouts manually each cycle — request a payout from the Payouts page.")} </div>
      </div>

      {/* Password */}
      <div className="card p-5 space-y-4">
        <h2 className="font-bold">{translate("Change password")}</h2>
        {pwErr && (
          <div className="card p-3 bg-error/10 text-error text-sm">{pwErr}</div>
        )}
        {pwOk && (
          <div className="card p-3 bg-tertiary/10 text-tertiary text-sm">{pwOk}</div>
        )}
        <div>
          <label className="text-label-md text-on-surface-variant">{translate("Current password")}</label>
          <input
            type="password"
            autoComplete="current-password"
            value={pw.current}
            onChange={(e) => setPw((p) => ({ ...p, current: e.target.value }))}
            className="input mt-1 w-full"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-label-md text-on-surface-variant">{translate("New password")}</label>
            <input
              type="password"
              autoComplete="new-password"
              value={pw.next}
              onChange={(e) => setPw((p) => ({ ...p, next: e.target.value }))}
              className="input mt-1 w-full"
            />
          </div>
          <div>
            <label className="text-label-md text-on-surface-variant">{translate("Confirm new password")}</label>
            <input
              type="password"
              autoComplete="new-password"
              value={pw.confirm}
              onChange={(e) => setPw((p) => ({ ...p, confirm: e.target.value }))}
              className="input mt-1 w-full"
            />
          </div>
        </div>
        <div className="pt-2 flex justify-end">
          <button onClick={changePassword} disabled={pwBusy} className="btn-primary">
            {pwBusy && <Icon name="progress_activity" className="text-[18px] animate-spin" />} {translate("Update password")} </button>
        </div>
      </div>

      {/* Notification preferences */}
      <div className="card p-5 space-y-4">
        <h2 className="font-bold">{translate("Notifications")}</h2>
        {[
          { k: 'notifyOrderUpdates', label: translate("Order updates"), desc: translate("New orders, status changes, payment events.") },
          { k: 'notifyShipping', label: translate("Shipping alerts"), desc: translate("Carrier updates, delivery confirmations.") },
          { k: 'notifyPromotions', label: translate("Promotions"), desc: translate("Newsletters, tips, product announcements.") },
        ].map((row) => (
          <label key={row.k} className="flex items-start gap-3 cursor-pointer min-h-[44px]">
            <input
              type="checkbox"
              checked={Boolean(prefs[row.k])}
              onChange={(e) => setPrefs((p) => ({ ...p, [row.k]: e.target.checked }))}
              className="mt-1"
            />
            <div>
              <div className="font-semibold text-sm">{row.label}</div>
              <div className="text-label-md text-on-surface-variant">{row.desc}</div>
            </div>
          </label>
        ))}
        <div className="pt-2 flex justify-end">
          <button onClick={savePrefs} disabled={prefsBusy} className="btn-primary">
            {prefsBusy && <Icon name="progress_activity" className="text-[18px] animate-spin" />} {translate("Save preferences")} </button>
        </div>
      </div>
    </div>
  );
}