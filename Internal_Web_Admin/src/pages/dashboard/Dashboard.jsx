import { Link } from 'react-router-dom';
import { api } from '../../api';
import KPICard from '../../components/KPICard';
import Icon from '../../components/Icon';
import { useApi, RetryError } from '../../useApi.jsx';
import { t as translate, getLocale } from '../../i18n/core';
import { statusLabel } from '../../components/StatusBadge';
import { formatPrice } from '../../lib/format';

export default function Dashboard() {
  const kpiApi = useApi('/api/admin/kpis');
  const revApi = useApi('/api/admin/revenue-by-day');
  // Every customer's orders. (/api/orders is "my own purchases".)
  const ordersApi = useApi('/api/admin/orders?limit=5');

  const kpis = kpiApi.data || { totalOrders: 0, totalRevenueCents: 0, totalVendors: 0, pendingVendors: 0, pendingChanges: 0, pendingRefunds: 0 };
  const series = revApi.data?.series || [];
  const recentOrders = ordersApi.data?.orders || [];

  const loading = kpiApi.loading && !kpiApi.data;
  const error = (kpiApi.error && !kpiApi.data) || (revApi.error && !revApi.data);

  if (error) {
    return <RetryError message="Couldn't load the admin dashboard." onRetry={() => { kpiApi.refetch(); revApi.refetch(); ordersApi.refetch(); }} />;
  }
  if (loading) {
    return <div className="p-8 text-center text-on-surface-variant">{translate("Loading dashboard…")}</div>;
  }

  const max = Math.max(1, ...series.map((s) => s.cents));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-headline-lg font-bold">{translate("Admin Dashboard")}</h1>
        <div className="flex items-center gap-2 text-label-md text-on-surface-variant">
          <Icon name="calendar_today" className="text-[16px]" /> {translate("Last 14 days")} </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 2xl:grid-cols-6 gap-4">
        <KPICard label={translate("Total revenue")} value={formatPrice(kpis.totalRevenueCents, 'XOF')} icon="payments" />
        <KPICard label={translate("Orders")} value={kpis.totalOrders} icon="receipt_long" />
        <KPICard label={translate("Vendors")} value={kpis.totalVendors} icon="storefront" tone="tertiary" />
        <KPICard label={translate("Vendors pending")} value={kpis.pendingVendors} icon="hourglass_top" tone="secondary" />
        <KPICard label={translate("Changes pending")} value={kpis.pendingChanges} icon="pending_actions" tone="secondary" />
        <KPICard label={translate("Refunds pending")} value={kpis.pendingRefunds} icon="assignment_return" tone="secondary" />
      </div>

      <div className="card p-4 flex flex-wrap items-center gap-2">
        <h2 className="font-bold mr-2">{translate("Work queue")}</h2>
        {[
          { label: translate("Vendors pending"), value: kpis.pendingVendors, to: '/vendors' },
          { label: translate("Changes pending"), value: kpis.pendingChanges, to: '/changes' },
          { label: translate("Refunds pending"), value: kpis.pendingRefunds, to: '/refunds' },
        ].map((item) => (
          <Link key={item.to} to={item.to} className="btn-secondary btn-sm">{item.label} <span className="chip">{item.value || 0}</span></Link>
        ))}
        {(kpis.pendingVendors + kpis.pendingChanges + kpis.pendingRefunds) === 0 && <span className="text-sm text-on-surface-variant">{translate("Nothing waiting.")}</span>}
        <span className="ml-auto text-label-md text-on-surface-variant">{translate("Cash on delivery only")} · {translate("Delivery fee to be confirmed")}</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-8 gap-4">
        {/* Revenue chart */}
        <div className="lg:col-span-5 card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-bold">{translate("Revenue")}</h2>
            {series.length > 1 && (() => {
              const first = series[0]?.cents || 0;
              const last = series[series.length - 1]?.cents || 0;
              const delta = first > 0 ? ((last - first) / first) * 100 : 0;
              return (
                <div className="chip">
                  <Icon name={delta >= 0 ? 'trending_up' : 'trending_down'} className={`text-[14px] ${delta >= 0 ? 'text-tertiary' : 'text-error'}`} />
                  {delta >= 0 ? '+' : ''}{delta.toFixed(1)}%
                </div>
              );
            })()}
          </div>
          <div className="h-48 flex items-end gap-2">
            {series.length === 0 ? (
              <div className="flex-1 text-center text-on-surface-variant text-sm py-12">{translate("No revenue in this period.")}</div>
            ) : series.map((d) => {
              const h = (d.cents / max) * 100;
              return (
                <div key={d.date} className="flex-1 h-full flex flex-col items-center justify-end gap-1">
                  <div
                    className="w-full bg-gradient-to-t from-primary to-primary-container rounded-t-md transition-all"
                    style={{ height: `${Math.max(4, h)}%` }}
                    title={translate('{amount} on {date}', { amount: formatPrice(d.cents || 0, 'XOF'), date: d.date })}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex justify-between text-label-sm text-on-surface-variant">
            <span>{series[0]?.date?.slice(5)}</span>
            <span>{series[series.length - 1]?.date?.slice(5)}</span>
          </div>
        </div>

        {/* Quick actions */}
        <div className="lg:col-span-3 card p-5">
          <h2 className="font-bold mb-3">{translate("Quick actions")}</h2>
          <div className="grid grid-cols-2 gap-3">
            {[
              { icon: 'add_box', label: translate("New product"), to: '/products/new' },
              { icon: 'storefront', label: translate("Vendors"), to: '/vendors' },
              { icon: 'receipt_long', label: translate("Orders"), to: '/orders' },
              { icon: 'pending_actions', label: translate("Changes"), to: '/changes' },
              { icon: 'assignment_return', label: translate("Refunds"), to: '/refunds' },
            ].map((a) => (
              <Link key={a.to} to={a.to} className="card p-4 flex flex-col items-center gap-2 hover:shadow-float min-h-[44px]">
                <Icon name={a.icon} className="text-primary text-[24px]" />
                <span className="text-label-md font-semibold">{a.label}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>

      <div className="card p-5">
        <h2 className="font-bold mb-3">{translate("Recent orders")}</h2>
        {recentOrders.length === 0 ? (
          <div className="text-on-surface-variant text-sm py-6 text-center">{translate("No orders yet.")}</div>
        ) : (
          <ul className="divide-y divide-outline-variant/20">
            {recentOrders.map((o) => (
              <li key={o.id}>
                <Link to={`/orders/${o.id}/track`} className="flex items-center gap-3 py-3 min-h-[44px] hover:bg-surface-low">
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-sm">#{String(o.id || '').slice(-8).toUpperCase()}</div>
                    <div className="text-label-md text-on-surface-variant">{(o.items || []).length} {translate("items ·")} {new Date(o.createdAt).toLocaleString(getLocale())}</div>
                  </div>
                  <div className="chip">{statusLabel(o.status)}</div>
                  <div className="font-bold text-right whitespace-nowrap">{formatPrice(o.totalCents || 0, 'XOF')}</div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}