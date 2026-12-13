// Admin user management — list, filter, change role, disable.
//
// The disabled flag is a soft-delete: a disabled user is rejected by
// auth/middleware (loadUser returns null when disabledAt is set), so they
// can't make API calls. Re-enable is the same endpoint with disabled=false.
import { useEffect, useState } from 'react';
import { api } from '../../api';
import Icon from '../../components/Icon';
import { t as translate, getLocale } from '../../i18n/core';
import { roleLabel } from '../../lib/labels';
import { statusLabel } from '../../components/StatusBadge';

const ROLES = ['ADMIN', 'VENDOR', 'CUSTOMER', 'DRIVER'];

export default function Users() {
  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionBusyId, setActionBusyId] = useState(null);
  const [filters, setFilters] = useState({ role: '', q: '' });
  const [page, setPage] = useState(0);
  const limit = 25;

  async function load(nextPage = page, nextFilters = filters) {
    setBusy(true); setError('');
    try {
      const qs = new URLSearchParams();
      if (nextFilters.role) qs.set('role', nextFilters.role);
      if (nextFilters.q) qs.set('q', nextFilters.q);
      qs.set('limit', String(limit));
      qs.set('offset', String(nextPage * limit));
      const data = await api(`/api/admin/users?${qs.toString()}`);
      setUsers(data.users || []);
      setTotal(data.total || 0);
    } catch {
      setError(translate("Could not load users."));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { load(page); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [page]);

  async function setRole(u, role) {
    if (role === u.role || actionBusyId) return;
    if (!confirm(translate('Change {email} role to {role}?', { email: u.email, role: roleLabel(role) }))) return;
    setActionBusyId(u.id);
    try {
      await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { role } });
      await load();
    } catch (e) {
      alert(e?.data?.error === 'CANNOT_DEMOTE_SELF'
        ? translate('You cannot demote yourself while you are the only admin.')
        : translate('Could not change role.'));
    } finally {
      setActionBusyId(null);
    }
  }

  async function toggleDisabled(u) {
    if (actionBusyId) return;
    const next = !u.disabledAt;
    const action = next ? 'disable' : 'enable';
    if (!confirm(translate(action === 'disable' ? 'Disable {email}?' : 'Re-enable {email}?', { email: u.email }))) return;
    setActionBusyId(u.id);
    try {
      await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { disabled: next } });
      await load();
    } catch (e) {
      alert(e?.data?.error === 'CANNOT_DISABLE_ADMIN'
        ? translate('Cannot disable another admin.')
        : translate(action === 'disable' ? 'Could not disable user.' : 'Could not re-enable user.'));
    } finally {
      setActionBusyId(null);
    }
  }

  // Support: email the user a reset link and show it so it can be read out.
  async function sendReset(u) {
    if (actionBusyId) return;
    if (!confirm(translate('Email a password-reset link to {email}?', { email: u.email }))) return;
    setActionBusyId(u.id);
    try {
      const r = await api(`/api/admin/users/${u.id}/password-reset`, { method: 'POST' });
      let copied = false;
      try { await navigator.clipboard.writeText(r.url); copied = true; } catch { /* clipboard blocked */ }
      alert(
        `${translate('Reset link sent to {email} (valid {minutes} min).', { email: u.email, minutes: r.expiresInMinutes })}\n\n`
        + `${translate(copied ? 'The link was also copied to your clipboard:' : 'Copy this link manually:')}\n${r.url}`,
      );
    } catch (e) {
      alert(e?.data?.error === 'ACCOUNT_DISABLED' ? translate('Re-enable the account first.') : translate('Could not send the reset link.'));
    } finally {
      setActionBusyId(null);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-5">
      <h1 className="text-headline-lg font-bold">{translate("Users")}</h1>

      <form onSubmit={(e) => { e.preventDefault(); setPage(0); load(0); }} className="card p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-label-md text-on-surface-variant mb-1">{translate("Search")}</label>
            <input
              value={filters.q}
              onChange={(e) => setFilters({ ...filters, q: e.target.value })}
              placeholder={translate("Name or email")}
              className="input"
            />
          </div>
          <div>
            <label className="block text-label-md text-on-surface-variant mb-1">{translate("Role")}</label>
            <select
              value={filters.role}
              onChange={(e) => setFilters({ ...filters, role: e.target.value })}
              className="input"
            >
              <option value="">{translate("All")}</option>
              {ROLES.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
            </select>
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-3">
          <button type="button" onClick={() => { const empty = { role: '', q: '' }; setFilters(empty); setPage(0); load(0, empty); }} className="btn-secondary text-sm">{translate("Reset")}</button>
          <button type="submit" className="btn-primary text-sm">{translate("Apply")}</button>
        </div>
      </form>

      {error && (
        <div className="card p-4 bg-error/10 text-error text-sm">{error}</div>
      )}

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-label-md text-on-surface-variant">
            <tr>
              <th className="px-4 py-3">{translate("User")}</th>
              <th className="px-4 py-3">{translate("Role")}</th>
              <th className="px-4 py-3">{translate("Vendor")}</th>
              <th className="px-4 py-3">{translate("Status")}</th>
              <th className="px-4 py-3">{translate("Created")}</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {busy && users.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-on-surface-variant">
                <Icon name="progress_activity" className="text-[24px] animate-spin" />
              </td></tr>
            )}
            {!busy && users.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-on-surface-variant">{translate("No users match.")}</td></tr>
            )}
            {users.map((u) => (
              <tr key={u.id} className="border-t border-outline-variant/20">
                <td className="px-4 py-3">
                  <div className="font-medium">{u.name}</div>
                  <div className="text-on-surface-variant text-label-sm">{u.email}</div>
                </td>
                <td className="px-4 py-3">
                  <select
                    aria-label={translate("Role")}
                    value={u.role}
                    onChange={(e) => setRole(u, e.target.value)}
                    className="input py-1.5 text-sm"
                    disabled={Boolean(u.disabledAt)}
                  >
                    {ROLES.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
                  </select>
                </td>
                <td className="px-4 py-3 text-on-surface-variant">
                  {u.vendor?.businessName || '—'}
                  {u.vendor?.status && (
                    <span className="ml-1 text-label-sm">({statusLabel(u.vendor.status)})</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {u.disabledAt ? (
                    <span className="px-2 py-0.5 rounded-full bg-error/10 text-error text-label-md font-bold"> {translate("Disabled")} </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-tertiary/20 text-on-surface text-label-md font-bold"> {translate("Active")} </span>
                  )}
                </td>
                <td className="px-4 py-3 text-on-surface-variant text-label-sm">
                  {new Date(u.createdAt).toLocaleDateString(getLocale())}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  {!u.disabledAt && !String(u.email || '').endsWith('@guest.local') && (
                    <button onClick={() => sendReset(u)} className="text-primary font-semibold text-sm mr-3 min-h-[44px] px-1" title={translate("Email a password-reset link")}> {translate("Reset password")} </button>
                  )}
                  {u.disabledAt ? (
                    <button onClick={() => toggleDisabled(u)} className="text-primary font-semibold text-sm min-h-[44px] px-1">{translate("Enable")}</button>
                  ) : (
                    <button onClick={() => toggleDisabled(u)} className="text-error font-semibold text-sm min-h-[44px] px-1 disabled:opacity-50" disabled={u.role === 'ADMIN'}> {translate("Disable")} </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <div className="text-sm text-on-surface-variant"> {translate("Showing")} {page * limit + 1}–{Math.min((page + 1) * limit, total)} {translate("of")} {total}
          </div>
          <div className="flex gap-2">
            <button onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0} className="btn-secondary text-sm disabled:opacity-50">{translate("← Previous")}</button>
            <button onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1} className="btn-secondary text-sm disabled:opacity-50">{translate("Next →")}</button>
          </div>
        </div>
      )}
    </div>
  );
}