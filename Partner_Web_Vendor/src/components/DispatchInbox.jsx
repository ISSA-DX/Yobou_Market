import { useEffect, useState } from 'react';
import { api } from '../api';
import { t as translate } from '../i18n/core';

/**
 * DispatchInbox (stage-3b) — courier accept/decline for assigned jobs.
 *
 * Wiring (top of Partner courier page):
 *   <DispatchInbox />
 * Polls lightly + refreshes on focus; push (when FCM is activated)
 * wakes the app, this list is the source of truth. Big targets,
 * sunlight-readable: courier mode rules from the design plan.
 */
export default function DispatchInbox() {
  const [requests, setRequests] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  async function load() {
    try {
      const data = await api('/api/dispatch/requests/driver/mine');
      setRequests(Array.isArray(data?.requests) ? data.requests : []);
      setError('');
    } catch {
      setError(translate('Could not load assigned deliveries.'));
    }
  }

  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus); };
  }, []);

  async function act(id, action) {
    setBusyId(id);
    try {
      await api(`/api/dispatch/requests/${id}/${action}`, { method: 'POST', body: {} });
      await load();
    } catch {
      setError(translate('Action failed. Please try again.'));
    } finally {
      setBusyId(null);
    }
  }

  const pending = requests.filter((r) => r.status === 'ASSIGNED');
  if (pending.length === 0 && !error) return null;

  return (
    <section className="space-y-3" aria-label={translate('New deliveries ({count})', { count: pending.length })}>
      <h2 className="text-headline-md font-bold">{translate('New deliveries ({count})', { count: pending.length })}</h2>
      {error && <p className="text-error text-sm">{error}</p>}
      {pending.map((r) => (
        <article key={r.id} className="card p-4 space-y-3 border-2 border-secondary">
          <div>
            <div className="font-bold text-lg">
              {r.order?.snapshotNeighborhood || r.order?.snapshotCity || translate('Delivery')}
              {r.order?.snapshotLandmark ? ` — ${r.order.snapshotLandmark}` : ''}
            </div>
            <div className="text-sm text-on-surface-variant">
              {r.vendorUser?.vendor?.businessName || translate('Store')} · {translate('Order #{id}', { id: String(r.orderId).slice(-6).toUpperCase() })}
            </div>
            {r.order?.paymentMethod === 'COD' && (
              <div className="mt-1 font-bold text-primary tabular-nums">
                {translate('Amount to collect: {amount}', { amount: (r.order.totalCents / 100).toFixed(2) })}
              </div>
            )}
            {r.order?.snapshotPhone && (
              <a className="btn-secondary mt-2" href={`tel:${r.order.snapshotPhone}`}>
                {translate('Call the customer')}
              </a>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busyId === r.id}
              onClick={() => act(r.id, 'accept')}
              className="btn-action py-3 text-base disabled:opacity-60"
            >
              {translate('Accept')}
            </button>
            <button
              type="button"
              disabled={busyId === r.id}
              onClick={() => act(r.id, 'decline')}
              className="btn-secondary py-3 text-base disabled:opacity-60"
            >
              {translate('Decline')}
            </button>
          </div>
        </article>
      ))}
    </section>
  );
}
