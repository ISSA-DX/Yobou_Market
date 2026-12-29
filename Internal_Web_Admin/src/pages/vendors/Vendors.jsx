import StatusBadge, { statusLabel } from '../../components/StatusBadge';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import Icon from '../../components/Icon';
import { t as translate, getLocale } from '../../i18n/core';

export default function Vendors() {
  const [vendors, setVendors] = useState([]);
  const [filter, setFilter] = useState('PENDING');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [deciding, setDeciding] = useState(null);

  async function load() {
    setBusy(true); setError('');
    try {
      const { vendors } = await api('/api/vendors');
      setVendors(Array.isArray(vendors) ? vendors : []);
    } catch {
      setError(translate("Could not load vendors."));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { load(); }, []);

  async function decide(id, status) {
    if (deciding) return;
    // Suspending takes the store and all its products offline at once, so
    // ask why: the partner sees the reason in their inbox.
    let reason;
    if (status === 'SUSPENDED') {
      reason = window.prompt(translate('Why are you suspending this store? The partner will see this. All its products leave the customer app immediately.'));
      if (!reason || !reason.trim()) return;
    }
    setDeciding(id);
    try {
      await api(`/api/vendors/${id}/status`, { method: 'PATCH', body: { status, ...(reason ? { reason: reason.trim() } : {}) } });
      await load();
    } catch {
      setError(translate("Could not update vendor status."));
    } finally {
      setDeciding(null);
    }
  }

  const visible = vendors.filter((v) => filter === 'ALL' || v.status === filter);
  const counts = vendors.reduce((acc, v) => { acc[v.status] = (acc[v.status] || 0) + 1; return acc; }, {});

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-col sm:flex-row">
        <h1 className="text-headline-lg font-bold">{translate("Vendor Approvals")}</h1>
        <Link to="/vendors/new" className="btn-primary">
          <Icon name="person_add" /> {translate("Onboard vendor")} </Link>
      </div>

      {error && (
        <div className="card p-4 bg-error/10 text-error text-sm flex items-center justify-between">
          <span>{error}</span>
          <button onClick={load} className="text-primary font-semibold min-h-[44px] px-2">{translate("Retry")}</button>
        </div>
      )}

      <div className="flex gap-2 overflow-x-auto no-scrollbar">
        {['PENDING', 'APPROVED', 'SUSPENDED', 'REJECTED', 'ALL'].map((id) => (
          <button
            key={id}
            onClick={() => setFilter(id)}
            aria-pressed={filter === id}
            className={`px-3 py-1.5 min-h-[44px] rounded-full text-label-md font-semibold whitespace-nowrap ${filter === id ? 'bg-primary text-white' : 'bg-surface-high text-on-surface-variant'}`}
          >
            {id === 'ALL' ? translate("All") : statusLabel(id)} ({id === 'ALL' ? vendors.length : counts[id] || 0})
          </button>
        ))}
      </div>

      {busy && vendors.length === 0 && (
        <div className="text-center py-12 text-on-surface-variant">
          <Icon name="progress_activity" className="text-[32px] animate-spin" />
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {visible.length === 0 && !busy && (
          <div className="col-span-full text-center py-12 text-on-surface-variant">
            <Icon name="storefront" className="text-[44px]" />
            <p className="mt-2 text-sm">{translate("No vendors in this category.")}</p>
          </div>
        )}
        {visible.map((v) => (
          <div key={v.id} className="card p-5 space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-bold text-lg">{v.businessName}</div>
                <div className="text-label-md text-on-surface-variant">{v.user?.name || '—'} · {v.user?.email || '—'}</div>
              </div>
              <StatusBadge status={v.status} />
            </div>
            <div className="text-sm text-on-surface-variant">
              <Icon name="phone" className="text-[14px] mr-1" />
              {v.phone}
            </div>
            <div className="text-label-md text-on-surface-variant"> {translate("Applied")} {v.createdAt ? new Date(v.createdAt).toLocaleDateString(getLocale()) : '—'}
              {v.approvedAt && ` · ${translate("Approved")} ${new Date(v.approvedAt).toLocaleDateString(getLocale())}`}
            </div>
            {v.status === 'PENDING' && (
              <div className="flex gap-2 pt-2">
                <button onClick={() => decide(v.id, 'APPROVED')} disabled={deciding === v.id} className="btn-primary flex-1 py-2 min-h-[44px] disabled:opacity-60">
                  <Icon name="check" /> {translate("Approve")} </button>
                <button onClick={() => decide(v.id, 'REJECTED')} disabled={deciding === v.id} className="btn-secondary flex-1 py-2 min-h-[44px] text-error disabled:opacity-60">
                  <Icon name="close" /> {translate("Reject")} </button>
              </div>
            )}
            {v.status !== 'PENDING' && (
              <div className="flex gap-2 pt-2 flex-wrap">
                {v.status === 'APPROVED' ? (
                  <button onClick={() => decide(v.id, 'SUSPENDED')} disabled={deciding === v.id} className="btn-secondary flex-1 py-2 min-h-[44px] text-error disabled:opacity-60">
                    <Icon name="block" /> {translate("Suspend store")} </button>
                ) : (
                  <button onClick={() => decide(v.id, 'APPROVED')} disabled={deciding === v.id} className="btn-primary flex-1 py-2 min-h-[44px] disabled:opacity-60">
                    <Icon name="check" /> {v.status === 'SUSPENDED' ? translate("Reopen store") : translate("Approve")} </button>
                )}
                <button onClick={() => decide(v.id, 'PENDING')} disabled={deciding === v.id} className="btn-ghost flex-1 py-2 min-h-[44px] disabled:opacity-60"> {translate("Reset to pending")} </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}