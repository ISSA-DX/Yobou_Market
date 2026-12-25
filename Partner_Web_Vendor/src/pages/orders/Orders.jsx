import StatusBadge from '../../components/StatusBadge';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Icon from '../../components/Icon';
import { useApi, RetryError } from '../../useApi.jsx';
import { formatPrice } from '../../lib/format';
import { t as translate, getLocale } from '../../i18n/core';
import { downloadCsv } from '../../lib/csv';

const STATUS_STYLES = {
  PLACED: 'bg-outline-variant/20 text-on-surface-variant',
  PAID: 'bg-primary/10 text-primary',
  PROCESSING: 'bg-secondary/20 text-secondary',
  SHIPPED: 'bg-tertiary-container/20 text-tertiary',
  DELIVERED: 'bg-tertiary/20 text-tertiary',
  CANCELLED: 'bg-error/10 text-error',
  REFUNDED: 'bg-error/10 text-error',
};

// Display labels only — stored paymentMethod values are unchanged.
// Online payment is paused: cash on delivery is the only active
// method; card / PayPal / mobile money on historical orders are
// labelled paused, never presented as live options.
const PAYMENT_LABELS = {
  COD: 'Cash on delivery',
  CARD: 'Card (paused)',
  PAYPAL: 'PayPal (paused)',
  MOBILE_MONEY: 'Mobile money (paused)',
};

const STATUS_CHIPS = [
  { v: '', label: 'All' },
  { v: 'PLACED', label: 'To prepare' },
  { v: 'PAID', label: 'Paid' },
  { v: 'PROCESSING', label: 'Processing' },
  { v: 'SHIPPED', label: 'Shipped' },
  { v: 'DELIVERED', label: 'Delivered' },
  { v: 'CANCELLED', label: 'Cancelled' },
];

export default function Orders() {
  const currency = 'XOF'; // whole FCFA; ignore stale profile currency
  const [searchParams] = useSearchParams();
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('status') || '');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 50;

  const params = new URLSearchParams();
  if (statusFilter) params.set('status', statusFilter);
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  params.set('limit', String(PAGE_SIZE));
  params.set('offset', String(page * PAGE_SIZE));
  const qs = params.toString();
  const apiPath = useMemo(
    () => `/api/orders/vendor/mine${qs ? `?${qs}` : ''}`,
    [qs]
  );
  const { data, error, loading, refetch } = useApi(apiPath);

  let orders = Array.isArray(data?.orders) ? data.orders : [];
  if (q) {
    const needle = q.toLowerCase();
    orders = orders.filter((o) =>
      String(o.id || '').toLowerCase().includes(needle) ||
      (o.user?.name || '').toLowerCase().includes(needle)
    );
  }

  if (error && !data) {
    return <RetryError message={translate("Couldn't load your orders.")} onRetry={refetch} />;
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-headline-lg font-bold">{translate("Orders")}</h1>
        <p className="text-on-surface-variant text-sm"> {translate("Prepare orders, follow your requests — Yobou admin approves changes.")} </p>
      </div>

      <div className="card p-3 flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]" />
          <input
            className="input pl-10"
            placeholder={translate("Search by order id or customer")}
            aria-label={translate("Search by order id or customer")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-1">
          {STATUS_CHIPS.map((s) => (
            <button
              key={s.v}
              onClick={() => { setStatusFilter(s.v); setPage(0); }}
              className={`px-3.5 py-2 min-h-[44px] rounded-full text-label-md ${
                statusFilter === s.v ? 'bg-primary text-white' : 'bg-surface-low text-on-surface-variant hover:bg-surface-high'
              }`}
            >
              {translate(s.label)}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-label-md">
          <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(0); }} className="input py-1.5 px-3 text-sm min-h-[40px]" aria-label={translate("From")} />
          <span className="text-on-surface-variant">→</span>
          <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(0); }} className="input py-1.5 px-3 text-sm min-h-[40px]" aria-label={translate("To")} />
        </div>
      </div>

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
              <th className="px-4 py-3">{translate("Next step")}</th>
            </tr>
          </thead>
          <tbody>
            {loading && !data && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-on-surface-variant">
                  <Icon name="progress_activity" className="text-[24px] animate-spin inline-block" />
                  <span className="ml-2">{translate("Loading orders…")}</span>
                </td>
              </tr>
            )}
            {!loading && orders.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-on-surface-variant"> {translate("No orders match your filters yet.")} </td>
              </tr>
            )}
            {orders.map((o) => (
              <tr key={o.id} className="order-card border-t border-gold/20 hover:bg-surface-low">
                <td className="px-4 py-3">
                  <Link to={`/orders/${o.id}/track`} className="font-semibold hover:text-primary">
                    #{String(o.id || '').slice(-8).toUpperCase()}
                  </Link>
                  <div className="text-label-md text-on-surface-variant">{new Date(o.createdAt).toLocaleDateString(getLocale())}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium line-clamp-1">{o.user?.name || '—'}</div>
                  <div className="text-label-md text-on-surface-variant line-clamp-1">{o.user?.email || ''}</div>
                </td>
                <td className="px-4 py-3">{o.items?.length || 0}</td>
                <td className="px-4 py-3 font-semibold">{formatPrice(o.totalCents, currency)}</td>
                <td className="px-4 py-3 text-on-surface-variant">{o.paymentMethod ? translate(PAYMENT_LABELS[o.paymentMethod] || o.paymentMethod) : '—'}</td>
                <td className="px-4 py-3">
                  <StatusBadge status={o.status} />
                </td>
                <td className="px-4 py-3"><Link to={`/orders/${o.id}/track`} className="btn-primary btn-sm"><Icon name="arrow_forward" className="text-[16px]" />{translate("Open order")}</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between flex-wrap gap-2">
        <button
          onClick={() => downloadCsv('yobou-my-orders.csv',
            ['order_id', 'date', 'customer', 'items', 'my_total_fcfa', 'payment', 'status'],
            orders.map((o) => [o.id, o.createdAt, o.user?.name || '', o.items?.length || 0, o.totalCents, o.paymentMethod || '', o.status]))}
          className="btn-secondary btn-sm"
          title={translate('Download the current view as CSV')}
        >
          <Icon name="download" className="text-[16px]" /> {translate('Export CSV')}
        </button>
        {data?.total != null && (
          <div className="flex items-center gap-2 text-label-md text-on-surface-variant">
            <span>{translate("Showing")} {orders.length} {translate("of")} {data.total}</span>
            <button disabled={page === 0} onClick={() => setPage((v) => Math.max(0, v - 1))} className="btn-secondary btn-sm disabled:opacity-50">
              {translate('Previous')}
            </button>
            <button disabled={(page + 1) * PAGE_SIZE >= data.total} onClick={() => setPage((v) => v + 1)} className="btn-secondary btn-sm disabled:opacity-50">
              {translate('Next')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}