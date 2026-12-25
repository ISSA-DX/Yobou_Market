import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../components/Icon';
import StatusBadge from '../../components/StatusBadge';
import { useApi, RetryError } from '../../useApi.jsx';
import { formatPrice } from '../../lib/format';
import { t as translate, getLocale } from '../../i18n/core';

// Deliveries & refunds — read-only partner mirror of the admin pages.
// Yobou admin dispatches couriers and decides refunds; the partner
// sees only their own store's deliveries/refunds and prepares parcels.
export default function Operations() {
  const [tab, setTab] = useState('deliveries');
  const deliveriesApi = useApi('/api/vendor/deliveries');
  const refundsApi = useApi('/api/vendor/refunds');
  const deliveries = Array.isArray(deliveriesApi.data?.deliveries) ? deliveriesApi.data.deliveries : [];
  const refunds = Array.isArray(refundsApi.data?.refunds) ? refundsApi.data.refunds : [];
  const active = tab === 'deliveries' ? deliveriesApi : refundsApi;

  if (active.error && !active.data) {
    return <RetryError message={translate("Couldn't load deliveries and refunds.")} onRetry={active.refetch} />;
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-headline-lg font-bold">{translate('Deliveries & refunds')}</h1>
        <p className="text-on-surface-variant text-sm">
          {translate('Follow your parcels and refund requests. Yobou admin dispatches couriers and decides refunds.')}
        </p>
      </div>

      <div className="flex gap-2" role="tablist" aria-label={translate('Deliveries & refunds')}>
        {[
          { v: 'deliveries', label: 'Deliveries', icon: 'two_wheeler', count: deliveries.length },
          { v: 'refunds', label: 'Refunds', icon: 'assignment_return', count: refunds.length },
        ].map((t) => (
          <button
            key={t.v}
            role="tab"
            aria-selected={tab === t.v}
            onClick={() => setTab(t.v)}
            className={`px-4 py-2 min-h-[44px] rounded-full text-label-md font-semibold inline-flex items-center gap-2 ${
              tab === t.v ? 'bg-primary text-gold-light' : 'bg-surface-low text-on-surface-variant hover:bg-surface-high'
            }`}
          >
            <Icon name={t.icon} className="text-[18px]" /> {translate(t.label)}
            <span className="chip">{t.count}</span>
          </button>
        ))}
      </div>

      {active.loading && !active.data && (
        <div className="card p-8 text-center text-on-surface-variant">
          <Icon name="progress_activity" className="text-[24px] animate-spin inline-block" />
          <span className="ml-2">{translate('Loading…')}</span>
        </div>
      )}

      {tab === 'deliveries' && !deliveriesApi.loading && deliveries.length === 0 && (
        <div className="card p-8 text-center text-on-surface-variant">
          {translate('No courier deliveries yet. When Yobou assigns a courier to one of your orders, it appears here — pack the parcel so it is ready for pickup.')}
        </div>
      )}
      {tab === 'deliveries' && deliveries.length > 0 && (
        <div className="card divide-y divide-outline-variant/20">
          {deliveries.map((d) => (
            <div key={d.id} className="p-4 flex flex-wrap items-start gap-3">
              <div className="flex-1 min-w-[220px]">
                <Link to={`/orders/${d.order.id}/track`} className="font-semibold hover:text-primary">
                  #{String(d.order.id).slice(-8).toUpperCase()}
                </Link>
                <div className="text-label-md text-on-surface-variant">
                  {d.order.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}
                </div>
                <div className="text-label-md text-on-surface-variant">
                  {d.order.customerName || '—'}{d.order.city ? ` · ${d.order.city}` : ''}
                  {d.attempts > 0 ? ` · ${translate('{count} attempt(s)', { count: d.attempts })}` : ''}
                  {d.failReason ? ` · ${translate(d.failReason)}` : ''}
                </div>
                {d.status === 'ASSIGNED' && (
                  <div className="text-sm mt-1 flex items-center gap-2 flex-wrap">
                    <Icon name="two_wheeler" className="text-[18px] text-orange" />
                    {translate('Courier coming for pickup — parcel ready?')}
                    {d.courier?.name && <span className="font-semibold">{d.courier.name}</span>}
                    {d.courier?.phone && (
                      <a href={`tel:${d.courier.phone}`} className="btn-secondary btn-sm">
                        <Icon name="call" className="text-[16px]" /> {d.courier.phone}
                      </a>
                    )}
                  </div>
                )}
              </div>
              <div className="text-right">
                <StatusBadge status={d.status} />
                <div className="font-bold mt-1">{formatPrice(d.order.ownTotalCents, 'XOF')}</div>
                <div className="text-label-sm text-on-surface-variant">
                  {new Date(d.updatedAt).toLocaleDateString(getLocale())}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'refunds' && !refundsApi.loading && refunds.length === 0 && (
        <div className="card p-8 text-center text-on-surface-variant">
          {translate('No refund requests on your orders. If a customer asks Yobou for a refund, you will see it here.')}
        </div>
      )}
      {tab === 'refunds' && refunds.length > 0 && (
        <div className="card divide-y divide-outline-variant/20">
          {refunds.map((r) => (
            <div key={r.id} className="p-4 flex flex-wrap items-start gap-3">
              <div className="flex-1 min-w-[220px]">
                <Link to={`/orders/${r.order.id}/track`} className="font-semibold hover:text-primary">
                  #{String(r.order.id).slice(-8).toUpperCase()}
                </Link>
                <div className="text-label-md text-on-surface-variant">
                  {r.order.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}
                </div>
                <div className="text-sm mt-1">{translate(r.reason)}</div>
                {r.adminNote && (
                  <div className="text-label-md text-on-surface-variant mt-1">
                    {translate('Yobou note:')} {translate(r.adminNote)}
                  </div>
                )}
              </div>
              <div className="text-right">
                <StatusBadge status={r.status} />
                <div className="font-bold mt-1">{formatPrice(r.ownAmountCents, 'XOF')}</div>
                <div className="text-label-sm text-on-surface-variant">
                  {translate('your share')} · {new Date(r.createdAt).toLocaleDateString(getLocale())}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
