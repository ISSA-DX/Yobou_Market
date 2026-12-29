// Team — main admin only. Invite helpers with exactly the permissions they
// need, change them later, or remove access at once.
// Server: routes/admin.js (invites, grants), lib/adminPermissions.js.
import { useState } from 'react';
import { api } from '../../api';
import Icon from '../../components/Icon';
import Modal from '../../components/Modal';
import { useApi, RetryError } from '../../useApi.jsx';
import { t as translate, getLocale } from '../../i18n/core';

const permissionList = () => [
  { id: 'products.write', label: translate('Products and partner requests') },
  { id: 'orders.write', label: translate('Orders: update, ship, cancel') },
  { id: 'delivery.dispatch', label: translate('Deliveries: couriers and dispatch') },
  { id: 'delivery.settle_cash', label: translate('Receive cash from couriers') },
  { id: 'refunds.approve', label: translate('Approve refunds') },
  { id: 'payouts.pay', label: translate('Pay partners') },
  { id: 'vendors.approve', label: translate('Approve or suspend partners') },
  { id: 'marketing.write', label: translate('Home page, banners, promo codes, messages') },
  { id: 'support.read', label: translate('See customers and orders (read only)') },
  { id: 'users.manage', label: translate('Manage user accounts') },
  { id: 'settings.manage', label: translate('Platform rules and commission') },
];
// Common jobs, so nobody has to think in permission names.
const presets = () => [
  { id: 'catalogue', label: translate('Catalogue'), permissions: ['products.write', 'marketing.write'] },
  { id: 'logistics', label: translate('Logistics'), permissions: ['orders.write', 'delivery.dispatch', 'delivery.settle_cash'] },
  { id: 'finance', label: translate('Finance'), permissions: ['payouts.pay', 'refunds.approve', 'support.read'] },
  { id: 'support', label: translate('Customer support'), permissions: ['support.read', 'refunds.approve'] },
];
const parse = (raw) => { try { const v = JSON.parse(raw || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

function PermissionPicker({ value, onChange }) {
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <fieldset>
      <legend className="font-semibold text-sm">{translate("What can they do?")}</legend>
      <div className="flex flex-wrap gap-2 my-2">
        {presets().map((p) => (
          <button key={p.id} type="button" className="btn-secondary btn-sm" onClick={() => onChange(p.permissions)}>{p.label}</button>
        ))}
      </div>
      {permissionList().map((p) => (
        <label key={p.id} className="flex items-center gap-3 min-h-[40px] text-sm cursor-pointer">
          <input type="checkbox" className="h-5 w-5 accent-[#F58220]" checked={value.includes(p.id)} onChange={() => toggle(p.id)} />
          <span className="font-medium">{p.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

const STATUS = () => ({
  ACTIVE: [translate('Active'), 'badge-success'],
  PENDING: [translate('Waiting for email confirmation'), 'badge-warning'],
  REVOKED: [translate('Access removed'), 'badge-neutral'],
  EXPIRED: [translate('Expired'), 'badge-neutral'],
});

export default function Team() {
  const grantsApi = useApi('/api/admin/grants');
  const invitesApi = useApi('/api/admin/invites');
  const [invite, setInvite] = useState(null); // { email, name, permissions }
  const [edit, setEdit] = useState(null); // { grant, permissions }
  const [key, setKey] = useState(null); // shown once
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  if (grantsApi.error && !grantsApi.data) {
    if (grantsApi.error.data?.error === 'MAIN_ADMIN_ONLY' || grantsApi.error.data?.error === 'PERMISSION_DENIED') {
      return <div className="card p-8 text-center">{translate("Only the main admin can manage the team.")}</div>;
    }
    return <RetryError message="Couldn't load the team." onRetry={grantsApi.refetch} />;
  }

  async function run(fn, fallback) {
    if (busy) return false;
    setBusy(true); setErr('');
    try { await fn(); return true; } catch (e) {
      setErr(e?.data?.error === 'INVALID_INPUT' ? translate('Check the form and try again.') : fallback);
      return false;
    } finally { setBusy(false); }
  }
  const sendInvite = () => run(async () => {
    const r = await api('/api/admin/invites', {
      method: 'POST', body: { email: invite.email.trim(), name: invite.name.trim() || undefined, permissions: invite.permissions },
    });
    setKey({ email: r.invite.email, value: r.key });
    setCopied(false); setInvite(null); invitesApi.refetch();
  }, translate('Could not create the invitation.'));
  const saveGrant = () => run(async () => {
    await api(`/api/admin/grants/${edit.grant.userId}`, { method: 'PATCH', body: { permissions: edit.permissions } });
    setEdit(null); grantsApi.refetch();
  }, translate('Could not save the permissions.'));
  const removeAccess = (g) => {
    if (!window.confirm(translate('Remove admin access for {name}? They are signed out at once.', { name: g.user?.name || '' }))) return;
    run(async () => { await api(`/api/admin/grants/${g.userId}/revoke`, { method: 'POST', body: {} }); grantsApi.refetch(); }, translate('Could not remove access.'));
  };
  const cancelInvite = (i) => run(async () => { await api(`/api/admin/invites/${i.id}`, { method: 'DELETE' }); invitesApi.refetch(); }, translate('Could not cancel the invitation.'));

  const grants = grantsApi.data?.grants || [];
  const pending = (invitesApi.data?.invites || []).filter((i) => i.status === 'PENDING' && new Date(i.expiresAt) > new Date());
  const labels = Object.fromEntries(permissionList().map((p) => [p.id, p.label]));

  return (
    <div className="space-y-5 max-w-5xl">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-headline-lg font-bold">{translate("Team")}</h1>
          <p className="text-on-surface-variant text-sm">{translate("Give each helper only the access they need. The server checks it on every action.")}</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => { setErr(''); setInvite({ email: '', name: '', permissions: [] }); }}>
          <Icon name="person_add" /> {translate("Invite an admin")}
        </button>
      </div>

      {err && !invite && !edit && <div role="alert" className="card p-4 text-error text-sm">{err}</div>}

      <section className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-label-md text-on-surface-variant">
            <tr>
              <th className="px-4 py-3">{translate("Person")}</th>
              <th className="px-4 py-3">{translate("Access")}</th>
              <th className="px-4 py-3">{translate("Status")}</th>
              <th className="px-4 py-3 text-right">{translate("Action")}</th>
            </tr>
          </thead>
          <tbody>
            {grants.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-on-surface-variant">{translate("Nobody else yet.")}</td></tr>}
            {grants.map((g) => {
              const expired = g.status === 'ACTIVE' && g.expiresAt && new Date(g.expiresAt) <= new Date();
              const [label, cls] = STATUS()[expired ? 'EXPIRED' : g.status] || [g.status, 'badge-neutral'];
              const perms = parse(g.permissions);
              return (
                <tr key={g.id} className="border-t border-outline-variant/20 align-top">
                  <td className="px-4 py-3"><div className="font-semibold">{g.user?.name}</div><div className="text-label-md text-on-surface-variant">{g.user?.email}</div></td>
                  <td className="px-4 py-3 max-w-md">
                    {g.tier === 'MAIN' ? <strong>{translate("Main admin: everything")}</strong>
                      : perms.length === 0 ? translate('View only')
                        : perms.map((p) => labels[p] || p).join(' · ')}
                  </td>
                  <td className="px-4 py-3"><span className={cls}>{label}</span></td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {g.tier !== 'MAIN' && g.status !== 'REVOKED' && (
                      <div className="flex justify-end gap-2">
                        <button type="button" className="btn-secondary btn-sm" onClick={() => { setErr(''); setEdit({ grant: g, permissions: perms }); }}>{translate("Change")}</button>
                        <button type="button" className="btn-secondary btn-sm text-error" disabled={busy} onClick={() => removeAccess(g)}>{translate("Remove")}</button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {pending.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-bold text-lg">{translate("Invitations waiting")}</h2>
          <div className="card divide-y divide-outline-variant/20">
            {pending.map((i) => (
              <div key={i.id} className="p-4 flex items-center justify-between gap-3 flex-wrap text-sm">
                <div><strong>{i.email}</strong> · {translate("valid until")} {new Date(i.expiresAt).toLocaleString(getLocale())}</div>
                <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => cancelInvite(i)}>{translate("Cancel invitation")}</button>
              </div>
            ))}
          </div>
        </section>
      )}

      <Modal
        open={Boolean(invite)} onClose={() => setInvite(null)} title={translate("Invite an admin")}
        footer={<>
          <button type="button" className="btn-secondary" onClick={() => setInvite(null)}>{translate("Cancel")}</button>
          <button type="button" className="btn-primary disabled:opacity-60" disabled={busy || !/^\S+@\S+\.\S+$/.test(invite?.email.trim() || '')} onClick={sendInvite}>{translate("Create invitation")}</button>
        </>}
      >
        {invite && (
          <div className="space-y-4">
            <label className="block text-sm">{translate("Email address")}<input type="email" className="input mt-1" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} /></label>
            <label className="block text-sm">{translate("Full name")}<input className="input mt-1" value={invite.name} onChange={(e) => setInvite({ ...invite, name: e.target.value })} /></label>
            <PermissionPicker value={invite.permissions} onChange={(permissions) => setInvite({ ...invite, permissions })} />
            {err && <div role="alert" className="text-error text-sm">{err}</div>}
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.grant.user?.name || translate("Team")}
        footer={<>
          <button type="button" className="btn-secondary" onClick={() => setEdit(null)}>{translate("Cancel")}</button>
          <button type="button" className="btn-primary disabled:opacity-60" disabled={busy} onClick={saveGrant}>{translate("Save")}</button>
        </>}
      >
        {edit && <PermissionPicker value={edit.permissions} onChange={(permissions) => setEdit({ ...edit, permissions })} />}
        {err && edit && <div role="alert" className="text-error text-sm mt-2">{err}</div>}
      </Modal>

      <Modal
        open={Boolean(key)} onClose={() => setKey(null)} title={translate("Invitation key")}
        footer={<button type="button" className="btn-primary" onClick={() => setKey(null)}>{translate("Done")}</button>}
      >
        {key && (
          <div className="space-y-3 text-sm">
            <p>{translate("Send this key to {email}. It is shown only once and works for 24 hours. On the admin sign-in page they choose “Create admin account” and paste it.", { email: key.email })}</p>
            <code className="block p-3 rounded-lg bg-surface-low break-all select-all">{key.value}</code>
            <button type="button" className="btn-secondary" onClick={async () => { try { await navigator.clipboard.writeText(key.value); setCopied(true); } catch { setCopied(false); } }}>
              <Icon name={copied ? 'check' : 'content_copy'} /> {copied ? translate("Copied") : translate("Copy key")}
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
