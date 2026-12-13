import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '../../store';
import Icon from '../../components/Icon';
import { api } from '../../api';
import { useApi, RetryError } from '../../useApi.jsx';
import { toast } from '../../lib/toast';
import { t as translate } from '../../i18n/core';

const SECTIONS = [
  {
    title: 'Account',
    items: [
      { icon: 'pin_drop', label: 'Addresses', to: '/profile/addresses' },
      { icon: 'credit_card', label: 'Payment methods', to: '/profile/cards' },
    ],
  },
  {
    title: 'Shopping',
    items: [
      { icon: 'favorite', label: 'Wishlist', to: '/wishlist' },
      { icon: 'receipt_long', label: 'Order history', to: '/orders' },
    ],
  },
  {
    title: 'Preferences',
    items: [
      { icon: 'settings', label: 'Preferences', to: '/profile/preferences' },
      { icon: 'help', label: 'Help & support', to: '/help' },
    ],
  },
];

export default function Profile() {
  const navigate = useNavigate();
  const user = useStore((s) => s.user);
  const setUser = useStore((s) => s.setUser);
  const updateProfile = useStore((s) => s.updateProfile);
  const wishlist = useStore((s) => s.wishlist);
  const logout = useStore((s) => s.logout);
  const toggleDark = useStore((s) => s.toggleDark);
  const dark = useStore((s) => s.dark);
  const { data, error, refetch } = useApi('/api/orders');
  const { data: addrData } = useApi('/api/addresses');

  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: '', email: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (user) setForm({ name: user.name || '', email: user.email || '' });
  }, [user]);

  const orders = data?.orders || [];
  const addresses = addrData?.addresses || [];
  const defaultAddr = addresses.find((a) => a.isDefault) || addresses[0];

  async function saveProfile(e) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const updated = await updateProfile(form);
      setUser(updated);
      setEditing(false);
      toast.success(translate("Profile saved"));
    } catch (e) {
      const msg = e.message === 'EMAIL_TAKEN' || e.data?.error === 'EMAIL_TAKEN' ? translate('That email is already in use.') : translate('Could not save profile. Please try again.');
      setErr(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/logout');
  }

  if (error && !data) {
    return <RetryError message={translate("Couldn't load your profile.")} onRetry={refetch} />;
  }

  return (
    <div className="pb-24 lg:pb-10 lg:pt-8 max-w-screen-md lg:max-w-5xl mx-auto">
      <h1 className="hidden lg:block px-4 mb-6 text-headline-lg font-bold">{translate("My account")}</h1>
      <header className="flex items-center justify-between px-4 h-14 lg:hidden">
        <button type="button" onClick={() => navigate(-1)} className="w-11 h-11 -ml-2 flex items-center justify-center" aria-label={translate("Back")}><Icon name="arrow_back" className="text-[24px]" /></button>
        <h1 className="font-bold">{translate("Profile")}</h1>
        <span className="w-10" />
      </header>

      <div className="px-4 space-y-6 lg:space-y-0 lg:grid lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-8 lg:items-start">
        <div className="space-y-6 lg:sticky lg:top-[148px]">
        {/* Avatar */}
        <div className="text-center lg:card lg:p-6">
          <div className="relative inline-block">
            <div className="reveal reveal-pop w-24 h-24 rounded-full bg-gradient-to-br from-primary to-primary-container text-white flex items-center justify-center text-headline-lg font-bold shadow-float">
              {(form.name || user?.name || 'U').slice(0, 2).toUpperCase()}
            </div>
            <button
              onClick={() => setEditing((v) => !v)}
              className="absolute bottom-0 right-0 w-11 h-11 rounded-full bg-white shadow-card flex items-center justify-center text-primary hover:bg-surface-low"
              aria-label={editing ? translate("Cancel editing") : translate("Edit profile")}
            >
              <Icon name={editing ? 'close' : 'edit'} className="text-[16px]" />
            </button>
          </div>
          {/* Drop text-on-surface — v0.3.20 makes h2 brand-blue by
              default, so the user's own name in the profile hero now
              matches the rest of the page/section header treatment
              instead of inheriting v0.3.19's pure-black on-surface. */}
          <h2 className="mt-3 text-headline-md font-bold">{user?.name}</h2>
          <div className="text-label-md text-on-surface-variant">{user?.email}</div>
        </div>

        {/* Stats */}
        <div className="reveal-stagger stagger-zoom grid grid-cols-2 gap-3" style={{ "--stagger-step": "100ms" }}>
          <Link to="/orders" className="card p-4 text-center hover:shadow-float transition">
            <Icon name="receipt_long" className="text-primary text-[24px] mx-auto" />
            <div className="mt-1 text-headline-md font-bold">{orders.length}</div>
            <div className="text-label-md text-on-surface-variant">{translate("Orders")}</div>
          </Link>
          <Link to="/wishlist" className="card p-4 text-center hover:shadow-float transition">
            <Icon name="favorite" className="text-tertiary text-[24px] mx-auto" />
            <div className="mt-1 text-headline-md font-bold">{wishlist.length}</div>
            <div className="text-label-md text-on-surface-variant">{translate("Wishlist")}</div>
          </Link>
        </div>

        {/* Default address */}
        {defaultAddr && (
          <div className="reveal reveal-slide-right card p-4">
            <div className="flex items-center gap-2 text-label-md text-on-surface-variant">
              <Icon name="home" className="text-[16px]" /> {translate("Default address")} </div>
            <div className="mt-1 font-semibold text-sm">
              {defaultAddr.recipientName || defaultAddr.line1}
            </div>
            <div className="text-label-md text-on-surface-variant">
              {defaultAddr.line1}, {defaultAddr.city}, {defaultAddr.state} {defaultAddr.postal}
            </div>
          </div>
        )}

        </div>

        <div className="space-y-6">
        {/* Editable profile card */}
        <div className="reveal reveal-fade-up card p-4 sm:p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-title-lg font-semibold">{translate("Personal info")}</h3>
            {!editing && (
              <button type="button" onClick={() => setEditing(true)} className="text-primary text-sm font-semibold flex items-center gap-1 min-h-[44px] px-2 -my-2">
                <Icon name="edit" className="text-[16px]" /> {translate("Edit")} </button>
            )}
          </div>

          {editing ? (
            <form onSubmit={saveProfile} className="space-y-4">
              <div>
                <label className="text-label-md text-on-surface-variant">{translate("Full name")}</label>
                <input
                  className="input mt-1 min-h-[44px]"
                  value={form.name} aria-label={translate("Full name")} autoComplete="name"
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  required
                  minLength={1}
                  maxLength={120}
                />
              </div>
              <div>
                <label className="text-label-md text-on-surface-variant">{translate("Email")}</label>
                <input
                  type="email"
                  className="input mt-1 min-h-[44px]"
                  value={form.email} aria-label={translate("Email")} autoComplete="email"
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  required
                />
              </div>
              {err && <div className="text-error text-sm">{err}</div>}
              <div className="flex gap-3 pt-1">
                <button type="button" onClick={() => setEditing(false)} className="btn-secondary flex-1 min-h-[44px] py-2.5" disabled={busy}> {translate("Cancel")} </button>
                <button type="submit" className="btn-primary flex-1 min-h-[44px] py-2.5" disabled={busy}>
                  {busy ? <Icon name="progress_activity" className="text-[18px] animate-spin" /> : translate("Save")}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between py-2 border-b border-outline-variant/20">
                <span className="text-on-surface-variant text-sm">{translate("Name")}</span>
                <span className="font-medium text-sm text-right">{user?.name}</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-outline-variant/20">
                <span className="text-on-surface-variant text-sm">{translate("Email")}</span>
                <span className="font-medium text-sm text-right break-all">{user?.email}</span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-on-surface-variant text-sm">{translate("Role")}</span>
                <span className="font-medium text-sm capitalize">{user?.role?.toLowerCase()}</span>
              </div>
            </div>
          )}
        </div>

        {/* Sections */}
        {SECTIONS.map((sec) => (
          <div key={translate(sec.title)} className="reveal reveal-flip card overflow-hidden">
            <div className="px-4 pt-3 pb-1 text-label-md text-on-surface-variant uppercase tracking-wide">{translate(sec.title)}</div>
            <ul>
              {sec.items.map((it, idx) => (
                <li key={translate(it.label)}>
                  <Link to={it.to} className="flex items-center gap-3 px-4 py-3 min-h-[44px] hover:bg-surface-low transition">
                    <Icon name={it.icon} className="text-on-surface-variant" />
                    <span className="flex-1">{translate(it.label)}</span>
                    <Icon name="chevron_right" className="text-on-surface-variant text-[20px]" />
                  </Link>
                  {idx < sec.items.length - 1 && <div className="ml-12 h-px bg-outline-variant/20" />}
                </li>
              ))}
            </ul>
          </div>
        ))}

        {/* Theme toggle */}
        <button type="button" onClick={toggleDark} className="w-full card p-4 min-h-[44px] flex items-center gap-3 hover:bg-surface-low transition">
          <Icon name={dark ? 'light_mode' : 'dark_mode'} />
          <span className="flex-1 text-left font-medium">{translate("Theme:")} {dark ? translate("Dark") : translate("Light")}</span>
          <Icon name="chevron_right" className="text-on-surface-variant" />
        </button>

        <button type="button" onClick={handleLogout} className="w-full text-error font-semibold py-3 min-h-[44px] rounded-md hover:bg-error/10 transition"> {translate("Log out")} </button>

        <div className="text-center text-label-md text-on-surface-variant pb-4"> {translate("Yobou v1.0.0 ·")} <Link to="/help" className="text-primary inline-flex items-center min-h-[44px] px-1">{translate("Terms")}</Link> · <Link to="/help" className="text-primary inline-flex items-center min-h-[44px] px-1">{translate("Privacy")}</Link>
        </div>
        </div>
      </div>
    </div>
  );
}
