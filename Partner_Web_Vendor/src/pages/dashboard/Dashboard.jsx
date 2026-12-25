import { Link } from 'react-router-dom';
import KPICard from '../../components/KPICard';
import Icon from '../../components/Icon';
import { useApi, RetryError } from '../../useApi.jsx';
import { useStore } from '../../store';
import { formatPrice } from '../../lib/format';
import { t as translate, getLocale } from '../../i18n/core';
import { statusLabel } from '../../components/StatusBadge';
import partnerMark from '../../assets/yobou-partner-mark.svg';
import GeometricBackground from '../../components/GeometricBackground';

export default function Dashboard() {
  const user = useStore((s) => s.user);
  const analyticsApi = useApi('/api/vendor/analytics?days=14');
  const ordersApi = useApi('/api/orders/vendor/mine?limit=5');

  const kpis = analyticsApi.data?.kpis || {};
  const series = Array.isArray(analyticsApi.data?.revenueByDay) ? analyticsApi.data.revenueByDay : [];
  const topProducts = Array.isArray(analyticsApi.data?.topProducts) ? analyticsApi.data.topProducts : [];
  const recentOrders = Array.isArray(ordersApi.data?.orders) ? ordersApi.data.orders : [];

  const loading = analyticsApi.loading && !analyticsApi.data;
  const error = (analyticsApi.error && !analyticsApi.data);

  if (error) {
    return <RetryError message="Couldn't load your dashboard." onRetry={() => { analyticsApi.refetch(); ordersApi.refetch(); }} />;
  }
  if (loading) {
    return <div className="p-8 text-center text-on-surface-variant">{translate("Loading dashboard…")}</div>;
  }

  const max = Math.max(1, ...series.map((s) => Number(s?.cents) || 0));
  const currency = 'XOF'; // whole FCFA; ignore stale profile currency

  return (
    <div className="space-y-6">
      <div className="partner-hero card p-5 md:p-7">
        <GeometricBackground variant="dark" density={1.25} />
        <div className="partner-awning absolute top-0 left-4 right-4 z-10" aria-hidden="true" />
        <div className="relative z-10 flex items-center justify-between flex-wrap gap-4 pt-2">
          <div className="min-w-[240px] flex-1">
            <div className="eyebrow !text-orange">{translate('Yobou Partner')}</div>
            <h1 className="text-headline-lg font-bold"> {translate("Welcome")}{user?.name ? `, ${user.name.split(' ')[0]}` : ''}
            </h1>
            <p className="text-lg font-display font-bold partner-rise">{translate('Your shop, rising — one order at a time.')}</p>
            <p className="text-gold-light text-sm">{user?.vendor?.businessName || translate("Your store")} {translate("· last 14 days")}</p>
            <div className="flex gap-2 flex-wrap mt-4">
              <Link to="/orders" className="btn-primary"><Icon name="receipt_long" /> {translate("Process orders")}</Link>
              <Link to="/products/new" className="btn-secondary"><Icon name="add" /> {translate("Make a request")}</Link>
            </div>
          </div>
          <img src={partnerMark} alt="" aria-hidden="true" className="partner-hero-mark hidden sm:block w-44 md:w-56 h-auto rounded-3xl bg-white/95 p-2 shadow-pop" />
        </div>
      </div>

      <p className="text-sm text-on-surface-variant flex gap-2"><Icon name="verified_user" className="text-[18px] text-orange" />{translate("You manage your store only. Prices, products and changes go to Yobou admin for approval.")}</p>

      <div className="card p-4 flex flex-wrap items-center gap-2">
        <h2 className="font-bold mr-2">{translate('Work queue')}</h2>
        {[
          { label: translate('Orders to process'), value: kpis.openOrders || 0, to: '/orders?status=PLACED' },
          { label: translate('Requests waiting for Yobou'), value: kpis.pendingChanges || 0, to: '/changes' },
          { label: translate('Deliveries & refunds'), value: null, to: '/operations' },
        ].map((item) => (
          <Link key={item.to} to={item.to} className="btn-secondary btn-sm">
            {item.label}{item.value != null && <span className="chip">{item.value}</span>}
          </Link>
        ))}
        {(kpis.openOrders || 0) + (kpis.pendingChanges || 0) === 0 && (
          <span className="text-sm text-on-surface-variant">{translate('Nothing waiting.')}</span>
        )}
        <span className="ml-auto text-label-md text-on-surface-variant">{translate('Cash on delivery only')} · {translate('Delivery fee to be confirmed')}</span>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KPICard label={translate("Products")} value={kpis.products ?? 0} icon="inventory_2" />
        <KPICard label={translate("Live")} value={kpis.live ?? 0} icon="visibility" tone="tertiary" />
        <KPICard label={translate("Pending changes")} value={kpis.pendingChanges ?? 0} icon="pending_actions" tone="secondary" />
        <KPICard label={translate("Today orders")} value={kpis.todayOrders ?? 0} icon="receipt_long" tone="secondary" />
        <KPICard label={translate("Open orders")} value={kpis.openOrders ?? 0} icon="inbox" />
        <KPICard label={translate("This month")} value={formatPrice(kpis.monthRevenueCents || 0, currency)} icon="payments" tone="tertiary" />
        <KPICard label={translate("This week")} value={formatPrice(kpis.weekRevenueCents || 0, currency)} icon="savings" />
        <KPICard label={translate("Conversion")} value={`${(Number(kpis.conversionRate) || 0).toFixed(1)}%`} icon="trending_up" tone="secondary" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Revenue chart */}
        <div className="lg:col-span-2 card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-bold">{translate("Revenue")}</h2>
            <div className="flex items-center gap-2">
              {series.length > 1 && (() => {
                const first = Number(series[0]?.cents) || 0;
                const last = Number(series[series.length - 1]?.cents) || 0;
                const delta = first > 0 ? ((last - first) / first) * 100 : 0;
                return (
                  <div className="chip">
                    <Icon name={delta >= 0 ? 'trending_up' : 'trending_down'} className={`text-[14px] ${delta >= 0 ? 'text-tertiary' : 'text-error'}`} />
                    {delta >= 0 ? '+' : ''}{delta.toFixed(1)}%
                  </div>
                );
              })()}
              <div className="chip">
                <Icon name="calendar_today" className="text-[14px]" /> {translate("Last 14 days")} </div>
            </div>
          </div>
          <div className="h-48 flex items-end gap-1.5">
            {series.length === 0 ? (
              <div className="flex-1 text-center text-on-surface-variant text-sm py-12">{translate("No revenue yet — start selling!")}</div>
            ) : series.map((d) => {
              const h = ((Number(d?.cents) || 0) / max) * 100;
              return (
                <div key={d.date} className="flex-1 h-full flex flex-col items-center justify-end gap-1 min-w-0">
                  <div
                    className="w-full bg-gradient-to-t from-primary to-primary-container rounded-t-md transition-all"
                    style={{ height: `${Math.max(4, h)}%` }}
                    title={translate('{amount} on {date}', { amount: formatPrice(d?.cents, currency), date: d?.date || '' })}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex justify-between text-label-sm text-on-surface-variant">
            <span>{series[0]?.date?.slice(5) || '—'}</span>
            <span>{series[series.length - 1]?.date?.slice(5) || '—'}</span>
          </div>
        </div>

        {/* Quick actions */}
        <div className="card p-5">
          <h2 className="font-bold mb-3">{translate("Quick actions")}</h2>
          <div className="grid grid-cols-2 gap-3">
            {[
              { icon: 'add_box', label: translate("New product"), to: '/products/new' },
              { icon: 'receipt_long', label: translate("Orders"), to: '/orders' },
              { icon: 'pending_actions', label: translate("My requests"), to: '/changes' },
              { icon: 'monitoring', label: translate("Analytics"), to: '/analytics' },
            ].map((a) => (
              <Link key={a.to} to={a.to} className="partner-action card p-4 flex flex-col items-center justify-center gap-2 hover:shadow-float">
                <Icon name={a.icon} className="text-primary text-[24px]" />
                <span className="text-label-md font-semibold text-center">{a.label}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>

      {topProducts.length > 0 && (
        <div className="card p-5">
          <h2 className="font-bold mb-3">{translate("Top products")}</h2>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {topProducts.slice(0, 5).map((p) => (
              <div key={p.productId} className="card p-3 flex flex-col gap-1">
                <div className="text-label-sm text-on-surface-variant truncate">{p.name}</div>
                <div className="font-bold text-sm">{p.unitsSold || 0} {translate("sold")}</div>
                <div className="text-label-sm text-on-surface-variant">{formatPrice(p.revenueCents || 0, currency)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-bold">{translate("Recent orders")}</h2>
          <Link to="/orders" className="text-label-md text-primary hover:underline min-h-[36px] inline-flex items-center px-2">{translate("See all")}</Link>
        </div>
        {ordersApi.error && !ordersApi.data ? (
          <div className="text-error text-sm py-6 text-center">
            {translate("Could not load recent orders.")}{' '}
            <button type="button" onClick={() => ordersApi.refetch()} className="text-primary font-semibold min-h-[36px] px-2">{translate("Try again")}</button>
          </div>
        ) : ordersApi.loading && !ordersApi.data ? (
          <div className="text-on-surface-variant text-sm py-6 text-center">{translate("Loading…")}</div>
        ) : recentOrders.length === 0 ? (
          <div className="text-on-surface-variant text-sm py-6 text-center">{translate("No orders yet.")}</div>
        ) : (
          <ul className="divide-y divide-outline-variant/20">
            {recentOrders.map((o) => (
              <li key={o.id}>
                <Link to={`/orders/${o.id}/track`} className="flex items-center gap-3 py-3 hover:bg-surface-low">
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-sm">#{String(o.id || '').slice(-8).toUpperCase()}</div>
                    <div className="text-label-md text-on-surface-variant">
                      {(o.items || []).length} {translate("items ·")} {new Date(o.createdAt).toLocaleString(getLocale())}
                    </div>
                  </div>
                  <div className="chip">{statusLabel(o.status)}</div>
                  <div className="font-bold w-24 text-right">{formatPrice(o.totalCents, currency)}</div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}