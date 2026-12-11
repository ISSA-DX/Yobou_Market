import { useEffect, useState } from 'react';
import { api } from '../api';

/**
 * DispatchBoard (stage-3b) — admin queue of vendor courier requests.
 *
 * Wiring (admin Deliveries page, above the existing deliveries table):
 *   <DispatchBoard drivers={drivers} />
 * `drivers` = [{ id, name }] from the page's existing driver list;
 * if omitted, the board tries GET /api/admin/drivers and degrades to
 * showing requests without assign controls.
 * Oldest pending first — fair queue, no order starves behind newer ones.
 */
export default function DispatchBoard({ drivers: driversProp }) {
  const [requests, setRequests] = useState([]);
  const [counts, setCounts] = useState({});
  const [drivers, setDrivers] = useState(driversProp || []);
  const [choice, setChoice] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  async function load() {
    try {
      const data = await api('/api/dispatch/requests?status=PENDING');
      setRequests(Array.isArray(data?.requests) ? data.requests : []);
      setCounts(data?.counts || {});
      setError('');
    } catch {
      setError('Impossible de charger les demandes de livreur.');
    }
  }

  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (driversProp?.length) { setDrivers(driversProp); return; }
    api('/api/admin/drivers')
      .then((d) => setDrivers(Array.isArray(d?.drivers) ? d.drivers : []))
      .catch(() => setDrivers([]));
  }, [driversProp]);

  async function assign(requestId) {
    const driverId = choice[requestId];
    if (!driverId) return;
    setBusyId(requestId);
    try {
      await api(`/api/dispatch/requests/${requestId}/assign`, {
        method: 'POST',
        body: { driverId },
      });
      await load();
    } catch {
      setError('Assignation impossible. Réessayez.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="card p-4 space-y-3" aria-label="Demandes de livreur">
      <header className="flex items-center gap-2">
        <h2 className="text-headline-md font-bold">Demandes de livreur</h2>
        <span className="badge bg-secondary text-on-secondary">
          {counts.PENDING ?? requests.length} en attente
        </span>
        <button type="button" onClick={load} className="btn-ghost btn-sm ml-auto">
          Actualiser
        </button>
      </header>
      {error && <p className="text-error text-sm">{error}</p>}
      {requests.length === 0 ? (
        <p className="text-sm text-on-surface-variant">
          Aucune demande en attente. Les boutiques demandent un livreur quand la commande est prête.
        </p>
      ) : (
        <ul className="divide-y divide-outline-variant/30">
          {requests.map((r) => (
            <li key={r.id} className="py-3 flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-[220px]">
                <div className="font-semibold">
                  {r.vendorUser?.vendor?.businessName || r.vendorUser?.name || 'Boutique'}
                  {' · '}#{String(r.orderId).slice(-6).toUpperCase()}
                </div>
                <div className="text-sm text-on-surface-variant">
                  {r.order?.snapshotNeighborhood || r.order?.snapshotCity || ''}
                  {r.order?.snapshotLandmark ? ` — ${r.order.snapshotLandmark}` : ''}
                  {r.order?.paymentMethod === 'COD'
                    ? ` · COD ${(r.order.totalCents / 100).toFixed(2)}`
                    : ''}
                  {' · '}demandé à {new Date(r.requestedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                </div>
                {r.note && <div className="text-sm mt-0.5">{r.note}</div>}
                {r.declineReason && (
                  <div className="text-sm text-warning mt-0.5">Refus précédent : {r.declineReason}</div>
                )}
              </div>
              <select
                className="input w-auto min-h-touch"
                value={choice[r.id] || ''}
                onChange={(e) => setChoice((c) => ({ ...c, [r.id]: e.target.value }))}
                aria-label="Choisir un livreur"
              >
                <option value="">Choisir un livreur…</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
              <button
                type="button"
                disabled={!choice[r.id] || busyId === r.id}
                onClick={() => assign(r.id)}
                className="btn-action disabled:opacity-60"
              >
                Assigner
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
