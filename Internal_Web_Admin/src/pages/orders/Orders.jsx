import StatusBadge, { statusLabel } from '../../components/StatusBadge';
import { paymentMethodLabel } from '../../lib/labels';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import Icon from '../../components/Icon';
import { t as translate } from '../../i18n/core';
import { formatPrice } from '../../lib/format';

const STATUSES = ['PLACED', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUNDED'];
const PAYMENT_METHODS = ['CARD', 'PAYPAL', 'COD'];

export default function Orders() {
  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [filters, setFilters] = useState({
    status: '',
    paymentMethod: '',
    q: '',
    from: '',
    to: '',
  });
  const [page, setPage] = useState(0);
  const limit = 25;

  // Explicit args: Apply/Reset previously re-fetched with stale state.
  async function load(nextPage = page, nextFilters = filters) {
    setBusy(true); setError('');
    try {
      const qs = new URLSearchParams();
      if (nextFilters.status) qs.set('status', nextFilters.status);
      if (nextFilters.paymentMethod) qs.set('paymentMethod', nextFilters.paymentMethod);
      if (nextFilters.q) qs.set('q', nextFilters.q);
      if (nextFilters.from) qs.set('from', nextFilters.from);
      if (nextFilters.to) qs.set('to', `${nextFilters.to}T23:59:59`); // include the whole day
      qs.set('limit', String(limit));
      qs.set('offset', String(nextPage * limit));
      const data = await api(`/api/admin/orders?${qs.toString()}`);
      setOrders(data.orders || []);
      setTotal(data.total || 0);
    } catch {
      setError(translate("Could not load orders."));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { load(page); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [page]);

  function applyFilters(e) {
    e?.preventDefault();
    setPage(0);
    load(0);
  }

  function resetFilters() {
    const empty = { status: '', paymentMethod: '', q: '', from: '', to: '' };
    setFilters(empty);
    setPage(0);
    load(0, empty);
  }

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-headline-lg font-bold">{translate("All orders")}</h1>
        <span className="chip">{translate("Cash on delivery only")}</span>
        <span className="chip">{translate("Delivery fee to be confirmed")}</span>
        <div className="ml-auto flex flex-wrap gap-1.5">
          {STATUSES.map((s) => {
            const n = orders.filter((o) => o.status === s).length;
            return n ? <button key={s} type="button" onClick={() => { const next = { ...filters, status: s }; setFilters(next); setPage(0); load(0, next); }} className="btn-secondary btn-sm">{statusLabel(s)} <span className="tabular-nums font-bold">{n}</span></button> : null;
          })}
        </div>
      </div>

      <form onSubmit={applyFilters} className="card p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="sm:col-span-2 lg:col-span-2">
            <label className="block text-label-md text-on-surface-variant mb-1">{translate("Search")}</label>
            <input
              value={filters.q}
              onChange={(e) => setFilters({ ...filters, q: e.target.value })}
              placeholder={translate("Order id, customer name or email")}
              className="input"
            />
          </div>
          <div>
            <label className="block text-label-md text-on-surface-variant mb-1">{translate("Status")}</label>
            <select
              value={filters.status}
              onChange={(e) => setFilters({ ...filters, status: e.target.value })}
              className="input"
            >
              <option value="">{translate("All")}</option>
              {STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-label-md text-on-surface-variant mb-1">{translate("Payment")}</label>
            <select
              value={filters.paymentMethod}
              onChange={(e) => setFilters({ ...filters, paymentMethod: e.target.value })}
              className="input"
            >
              <option value="">{translate("All")}</option>
              {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{paymentMethodLabel(m)}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-label-md text-on-surface-variant mb-1">{translate("From")}</label>
            <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} className="input" />
          </div>
          <div>
            <label className="block text-label-md text-on-surface-variant mb-1">{translate("To")}</label>
            <input type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => setFilters({ ...filters, to: e.target.value })} className="input" />
          </div>
        </div>
        <p className="mt-2 text-label-sm text-on-surface-variant">{translate("Payments are paused except cash on delivery.")}</p>
        <div className="flex justify-end gap-2 mt-3">
          <button type="button" onClick={resetFilters} className="btn-secondary text-sm">{translate("Reset")}</button>
          <button type="submit" className="btn-primary text-sm">{translate("Apply filters")}</button>
        </div>
      </form>

      {error && (
        <div className="card p-4 bg-error/10 text-error text-sm flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => load()} className="text-primary font-semibold min-h-[44px] px-2">{translate("Retry")}</button>
        </div>
      )}

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-label-md text-on-surface-variant">
            <tr>
              <th className="px-4 py-3">{translate("Order")}</th>
              <th className="px-4 py-3">{translate("Customer")}</th>
              <th className="px-4 py-3">{translate("Items")}</th>
              <th className="px-4 py-3">{translate("Total")}</th>
              <th className="px-4 py-3">{translate("Payment")}</th>
              <th className="px-4 py-3">{translate("Status")}</th>
              <th className="px-4 py-3">{translate("Tracking")}</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {busy && orders.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-on-surface-variant">
                <Icon name="progress_activity" className="text-[24px] animate-spin" />
              </td></tr>
            )}
            {!busy && orders.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-on-surface-variant">{translate("No orders match.")}</td></tr>
            )}
            {orders.map((o) => (
              <tr key={o.id} className="border-t border-outline-variant/20">
                <td className="px-4 py-3 font-semibold">#{String(o.id || '').slice(-6).toUpperCase()}</td>
                <td className="px-4 py-3">{o.user?.name || '—'}</td>
                <td className="px-4 py-3">{(o.items || []).length}</td>
                <td className="px-4 py-3 font-semibold">{formatPrice(o.totalCents || 0, 'XOF')}</td>
                <td className="px-4 py-3 text-on-surface-variant">{paymentMethodLabel(o.paymentMethod)}</td>
                <td className="px-4 py-3"><StatusBadge status={o.status} /></td>
                <td className="px-4 py-3 text-on-surface-variant text-label-sm">
                  {o.trackingNumber ? `${o.carrier || ''} ${o.trackingNumber}`.trim() : '—'}
                </td>
                <td className="px-4 py-3 text-right">
                  <Link to={`/orders/${o.id}/track`} className="text-primary font-semibold inline-flex items-center min-h-[44px] px-2">{translate("Manage →")}</Link>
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
            <button
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              className="btn-secondary text-sm disabled:opacity-50"
            > {translate("← Previous")} </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={page >= totalPages - 1}
              className="btn-secondary text-sm disabled:opacity-50"
            > {translate("Next →")} </button>
          </div>
        </div>
      )}
    </div>
  );
}

