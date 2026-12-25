// Courier app — what a Yobou delivery driver (role=DRIVER) sees after
// signing in to the Partner app. Mobile-first, one screen:
//   - today's stats (delivered, cash collected)
//   - Active jobs: Picked up → Delivered / Couldn't deliver
//   - Completed jobs history
// Jobs are assigned by admins from the admin Deliveries board.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api';
import { useStore } from '../../store';
import { useApi, RetryError } from '../../useApi.jsx';
import Icon from '../../components/Icon';
import Modal from '../../components/Modal';
import StatusBadge from '../../components/StatusBadge';
import TrackingMap, { ago } from '../../components/TrackingMap';
import { toast } from '../../lib/toast';
import { formatPrice } from '../../lib/format';
import { useCourierGps } from '../../lib/useCourierGps';
import { t as translate, getLocale } from '../../i18n/core';

const STATUS = {
  ASSIGNED: { label: 'Ready for pickup', cls: 'bg-secondary/20 text-secondary' },
  PICKED_UP: { label: 'Out for delivery', cls: 'bg-primary/10 text-primary' },
  DELIVERED: { label: 'Delivered', cls: 'bg-tertiary-container/20 text-tertiary' },
  FAILED: { label: 'Not delivered', cls: 'bg-error/10 text-error' },
};

const shortId = (id) => `#${String(id || '').slice(-6).toUpperCase()}`;

function mapsUrl(a) {
  const q = [a?.line1, a?.city, a?.state, a?.postal].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

export default function Courier() {
  const user = useStore((s) => s.user);
  const navigate = useNavigate();
  const currency = 'XOF'; // whole FCFA; ignore stale profile currency
  const [scope, setScope] = useState('active');
  const path = useMemo(() => `/api/driver/deliveries?scope=${scope}`, [scope]);
  const { data, error, loading, refetch } = useApi(path);
  const [deliverJob, setDeliverJob] = useState(null);
  const [failJob, setFailJob] = useState(null);
  const [busyId, setBusyId] = useState(null);
  // On duty = GPS is shared. Initial value comes from the server so the
  // toggle survives app restarts.
  const [onDuty, setOnDuty] = useState(false);
  const [dutyBusy, setDutyBusy] = useState(false);
  const { position, gpsError, lastSentAt } = useCourierGps(onDuty);
  const [, tick] = useState(0);

  useEffect(() => {
    if (data && typeof data.onDuty === 'boolean') setOnDuty(data.onDuty);
    // Only sync from the first response; afterwards the toggle is authoritative.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(data)]);

  // New assignments arrive from the admin board — poll while open.
  useEffect(() => {
    const t = setInterval(refetch, 30000);
    const clock = setInterval(() => tick((n) => n + 1), 10000);
    return () => { clearInterval(t); clearInterval(clock); };
  }, [refetch]);

  async function toggleDuty() {
    const next = !onDuty;
    setDutyBusy(true);
    try {
      await api('/api/driver/duty', { method: 'POST', body: { onDuty: next } });
      setOnDuty(next);
      toast.info(next ? translate('You are on duty — sharing your location.') : translate('Off duty — location sharing stopped.'));
    } catch {
      toast.error(translate("Could not change duty status."));
    } finally {
      setDutyBusy(false);
    }
  }

  async function pickup(job) {
    setBusyId(job.id);
    try {
      await api(`/api/driver/deliveries/${job.id}/pickup`, { method: 'POST' });
      toast.success(translate('Order {id} picked up', { id: shortId(job.order.id) }));
      refetch();
    } catch (e) {
      toast.error(e.data?.error === 'ORDER_ALREADY_FINAL' ? translate('This order was cancelled.') : translate('Could not update the job.'));
    } finally {
      setBusyId(null);
    }
  }

  if (error && !data) return <RetryError message="Couldn't load your deliveries." onRetry={refetch} />;
  const jobs = Array.isArray(data?.deliveries) ? data.deliveries : [];
  const stats = data?.stats;

  return (
    <div className="min-h-screen bg-surface">
      <header className="sticky top-0 z-10 bg-white/90 dark:bg-transparent backdrop-blur border-b border-outline-variant/30">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary text-white flex items-center justify-center">
            <Icon name="two_wheeler" className="text-[20px]" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="font-bold leading-tight">{translate("Yobou Courier")}</div>
            <div className="text-label-md text-on-surface-variant truncate">{user?.name}</div>
          </div>
          <button onClick={refetch} className="p-2 min-w-[44px] min-h-[44px] rounded-md hover:bg-surface-low" aria-label={translate("Refresh")}>
            <Icon name="refresh" className={loading ? 'animate-spin' : ''} />
          </button>
          <button onClick={() => navigate('/logout')} className="p-2 min-w-[44px] min-h-[44px] rounded-md hover:bg-surface-low" aria-label={translate("Sign out")}>
            <Icon name="logout" />
          </button>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-4 space-y-4">
        <section className="card p-4 space-y-3">
          <div className="flex items-center gap-3">
            <span className={`w-3 h-3 rounded-full ${onDuty ? (gpsError ? 'bg-error' : 'bg-tertiary animate-pulse') : 'bg-outline-variant'}`} />
            <div className="flex-1 min-w-0">
              <div className="font-bold">{onDuty ? translate("On duty") : translate("Off duty")}</div>
              <div className="text-label-md text-on-surface-variant">
                {!onDuty && translate("Go on duty to receive jobs and share your live location.")}
                {onDuty && gpsError}
                {onDuty && !gpsError && !position && translate("Getting your GPS position…")}
                {onDuty && !gpsError && position && (
                  <>{translate("Sharing location")}{position.accuracy ? ` (±${Math.round(position.accuracy)} m)` : ''}{lastSentAt ? ` · ${translate('sent {time}', { time: ago(lastSentAt) })}` : ''}</>
                )}
              </div>
            </div>
            <button
              onClick={toggleDuty}
              disabled={dutyBusy || !data}
              role="switch"
              aria-checked={onDuty}
              className="relative w-14 h-11 min-h-[44px] disabled:opacity-60"
            >
              <span className={`absolute inset-x-0 top-1/2 -translate-y-1/2 h-8 rounded-full transition-colors ${onDuty ? 'bg-primary' : 'bg-outline-variant'}`} aria-hidden="true" />
              <span className={`absolute top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-white shadow transition-all ${onDuty ? 'left-7' : 'left-1'}`} aria-hidden="true" />
            </button>
          </div>
          {onDuty && position && (
            <TrackingMap
              height={200}
              markers={[{ id: 'me', lat: position.lat, lng: position.lng, kind: 'courier', label: translate("You") }]}
            />
          )}
        </section>

        {stats && (
          <div className="grid grid-cols-2 gap-3">
            <div className="card p-4">
              <div className="text-label-md text-on-surface-variant">{translate("Delivered today")}</div>
              <div className="text-headline-lg font-bold">{stats.deliveredToday}</div>
            </div>
            <div className="card p-4">
              <div className="text-label-md text-on-surface-variant">{translate("Cash collected today")}</div>
              <div className="text-headline-lg font-bold">{formatPrice(stats.codCollectedTodayCents, currency)}</div>
            </div>
            <div className={`card p-4 ${stats.cashToHandInCents > 0 ? 'bg-secondary/10' : ''}`}>
              <div className="text-label-md text-on-surface-variant">{translate("Cash to hand in to Yobou")}</div>
              <div className="text-headline-lg font-bold">{formatPrice(stats.cashToHandInCents || 0, currency)}</div>
            </div>
            <div className="card p-4">
              <div className="text-label-md text-on-surface-variant">{translate("Your rating")}</div>
              <div className="text-headline-lg font-bold flex items-center gap-1">
                {stats.avgRating != null && Number.isFinite(Number(stats.avgRating)) ? Number(stats.avgRating).toFixed(1) : '—'}
                <Icon name="star" className="text-secondary text-[22px]" />
                <span className="text-label-md text-on-surface-variant font-normal">({stats.ratingCount || 0})</span>
              </div>
            </div>
          </div>
        )}

        <div className="flex gap-2">
          {[['active', 'My jobs'], ['done', 'Completed']].map(([k, label]) => (
            <button key={k} onClick={() => setScope(k)} aria-pressed={scope === k} className={`flex-1 min-h-[44px] ${scope === k ? 'btn-primary' : 'btn-secondary'}`}>
              {translate(label)}
            </button>
          ))}
        </div>

        {loading && !data && <div className="text-center text-on-surface-variant py-8">{translate("Loading…")}</div>}
        {!loading && jobs.length === 0 && (
          <div className="card p-8 text-center text-on-surface-variant">
            <Icon name="inventory_2" className="text-[40px]" />
            <div className="mt-2">{scope === 'active' ? translate("No deliveries assigned right now.") : translate("No completed deliveries yet.")}</div>
          </div>
        )}

        {jobs.map((job) => {
          const st = STATUS[job.status] || { label: 'Assigned', cls: '' };
          const order = job.order || {};
          const items = Array.isArray(order.items) ? order.items : [];
          const a = order.address || {};
          const pickups = [...new Set(items.map((i) => i.pickupFrom).filter(Boolean))];
          return (
            <article key={job.id} className="card p-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold">{translate("Order")} {shortId(order.id)}</div>
                  <div className="text-label-md text-on-surface-variant">
                    {items.reduce((s, i) => s + (Number(i.quantity) || 0), 0)} {translate("item(s) · assigned")} {job.assignedAt ? new Date(job.assignedAt).toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' }) : ''}
                  </div>
                </div>
                <StatusBadge status={job.status} label={translate(st.label)} />
              </div>

              {/* Route: stop 1 pickup → stop 2 drop-off */}
              <ol className="relative space-y-4">
                <span className="absolute left-[15px] top-8 bottom-8 w-0.5 border-l-2 border-dashed border-outline-variant" aria-hidden="true" />
                <li className="relative flex gap-3 text-sm">
                  <div className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                    job.status === 'ASSIGNED' ? 'bg-amber-500 text-white' : 'bg-emerald-500 text-white'
                  }`}
                  >
                    <Icon name={job.status === 'ASSIGNED' ? 'storefront' : 'check'} className="text-[18px]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="eyebrow">{translate("Pick up")}</div>
                    <div className="font-semibold">{pickups.join(', ')}</div>
                    <ul className="mt-1 space-y-0.5 text-on-surface-variant">
                      {items.map((i) => (
                        <li key={i.id}><span className="font-semibold text-on-surface">{i.quantity}×</span> {i.name}</li>
                      ))}
                    </ul>
                  </div>
                </li>
                <li className="relative flex gap-3 text-sm">
                  <div className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                    job.status === 'DELIVERED' ? 'bg-emerald-500 text-white' : job.status === 'PICKED_UP' ? 'bg-primary text-white' : 'bg-surface-high text-on-surface-variant'
                  }`}
                  >
                    <Icon name={job.status === 'DELIVERED' ? 'check' : 'location_on'} className="text-[18px]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="eyebrow">{translate("Drop off")}</div>
                    <div className="font-semibold">{order.customerName || translate("Customer")}</div>
                    <div className="text-on-surface-variant">{[a.line1, a.city, a.state, a.postal].filter(Boolean).join(', ') || '—'}</div>
                    <a href={mapsUrl(a)} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-primary font-semibold text-label-md min-h-[40px] px-1">
                      <Icon name="directions" className="text-[16px]" /> {translate("Directions")} </a>
                  </div>
                </li>
              </ol>

              <div className={`rounded-md p-3 text-sm flex items-center gap-2 ${job.codAmountCents > 0 ? 'bg-amber-50 text-amber-900' : 'bg-surface-low text-on-surface-variant'}`}>
                <Icon name={job.codAmountCents > 0 ? 'payments' : 'credit_score'} className="text-[20px]" />
                {job.codAmountCents > 0
                  ? <span>{translate("Collect")} <strong className="text-base">{formatPrice(job.codAmountCents, currency)}</strong> {translate("in cash")}</span>
                  : <span className="font-semibold">{translate("Nothing to collect in cash")}</span>}
              </div>

              {job.status === 'FAILED' && job.failReason && (
                <div className="text-sm text-error">{translate("Reason:")} {translate(job.failReason)}</div>
              )}
              {job.status === 'DELIVERED' && (
                <div className="text-label-md text-on-surface-variant">
                  {job.recipientName ? `${translate('Received by {name}', { name: job.recipientName })} · ` : ''}
                  {job.deliveredAt && new Date(job.deliveredAt).toLocaleString(getLocale())}
                </div>
              )}

              {job.status === 'ASSIGNED' && (
                <button onClick={() => pickup(job)} disabled={busyId === job.id} className="btn-primary w-full py-3 disabled:opacity-60">
                  <Icon name="inventory" /> {translate("I've picked up the items")} </button>
              )}
              {job.status === 'PICKED_UP' && (
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => setFailJob(job)} className="btn-secondary py-3 text-error">
                    <Icon name="report" /> {translate("Couldn't deliver")} </button>
                  <button onClick={() => setDeliverJob(job)} className="btn-primary py-3">
                    <Icon name="check_circle" /> {translate("Delivered")} </button>
                </div>
              )}
            </article>
          );
        })}
      </main>

      <DeliverModal job={deliverJob} currency={currency} position={position} onClose={() => setDeliverJob(null)} onDone={() => { setDeliverJob(null); refetch(); }} />
      <FailModal job={failJob} onClose={() => setFailJob(null)} onDone={() => { setFailJob(null); refetch(); }} />
    </div>
  );
}

function DeliverModal({ job, currency, position, onClose, onDone }) {
  const [recipientName, setRecipientName] = useState('');
  const [proofNote, setProofNote] = useState('');
  const [cash, setCash] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    setRecipientName(job?.order?.customerName || '');
    setProofNote('');
    setCode('');
    setCash(job?.codAmountCents ? String(job.codAmountCents) : ''); // whole FCFA
    setErr('');
  }, [job]);

  if (!job) return null;
  const cod = job.codAmountCents > 0;

  async function submit() {
    if (busy) return;
    const cashCents = Math.round(Number(String(cash).replace(/[\s\u00a0]/g, '').replace(',', '.')));
    if (cod && (!Number.isFinite(cashCents) || cashCents < job.codAmountCents)) {
      setErr(translate('Collect the full {amount} before completing.', { amount: formatPrice(job.codAmountCents, currency) }));
      return;
    }
    setBusy(true); setErr('');
    try {
      const body = { code: code.trim(), recipientName: recipientName.trim() || undefined, proofNote: proofNote.trim() || undefined };
      if (cod) body.codCollectedCents = cashCents;
      // Proof of delivery: where the hand-over happened.
      if (position) { body.lat = position.lat; body.lng = position.lng; }
      await api(`/api/driver/deliveries/${job.id}/deliver`, { method: 'POST', body });
      toast.success(translate("Delivery completed"));
      onDone();
    } catch (e) {
      const codeErr = e.data?.error;
      setErr(codeErr === 'INVALID_DELIVERY_CODE'
        ? translate('Wrong delivery code. Ask the customer for the 6-digit code shown in their Yobou app.')
        : codeErr === 'COD_AMOUNT_SHORT'
          ? translate('Collect the full {amount} before completing.', { amount: formatPrice(job.codAmountCents, currency) })
          : translate('Could not complete the delivery.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={translate('Deliver {id}', { id: shortId(job.order?.id) })}
      footer={(
        <>
          <button onClick={onClose} className="btn-secondary">{translate("Back")}</button>
          <button onClick={submit} disabled={busy || code.trim().length !== 6} className="btn-primary disabled:opacity-60">{translate("Confirm delivery")}</button>
        </>
      )}
    >
      <div className="space-y-3 text-sm">
        <label className="block">
          <span className="text-label-md text-on-surface-variant">{translate("Customer's delivery code")}</span>
          <input
            className="input mt-1 text-center text-2xl tracking-[0.5em] font-bold"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={4}
            placeholder="••••"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
          />
        </label>
        <label className="block">
          <span className="text-label-md text-on-surface-variant">{translate("Received by")}</span>
          <input className="input mt-1" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} />
        </label>
        {cod && (
          <label className="block">
            <span className="text-label-md text-on-surface-variant">{translate("Cash collected (due")} {formatPrice(job.codAmountCents, currency)})</span>
            <input className="input mt-1 min-h-[44px]" type="number" inputMode="numeric" min="0" step="1" value={cash} onChange={(e) => setCash(e.target.value)} />
          </label>
        )}
        <label className="block">
          <span className="text-label-md text-on-surface-variant">{translate("Note (optional)")}</span>
          <input className="input mt-1" placeholder={translate("e.g. Left with the guard")} value={proofNote} onChange={(e) => setProofNote(e.target.value)} />
        </label>
        {err && <div role="alert" className="text-error">{err}</div>}
      </div>
    </Modal>
  );
}

const FAIL_REASONS = ['Customer not home', 'Customer unreachable by phone', 'Wrong address', 'Customer refused the order'];

function FailModal({ job, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setReason(''); }, [job]);
  if (!job) return null;

  async function submit() {
    setBusy(true);
    try {
      await api(`/api/driver/deliveries/${job.id}/fail`, { method: 'POST', body: { reason } });
      toast.info(translate("Reported — the Yobou team will reschedule."));
      onDone();
    } catch {
      toast.error(translate("Could not report the attempt."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={translate("Couldn't deliver")}
      footer={(
        <>
          <button onClick={onClose} className="btn-secondary">{translate("Back")}</button>
          <button onClick={submit} disabled={busy || reason.trim().length < 3} className="btn-danger disabled:opacity-60">{translate("Report")}</button>
        </>
      )}
    >
      <div className="space-y-2 text-sm">
        {FAIL_REASONS.map((r) => (
          <label key={r} className="flex items-center gap-2 min-h-[44px] cursor-pointer">
            <input type="radio" name="fail-reason" checked={reason === r} onChange={() => setReason(r)} /> {translate(r)}
          </label>
        ))}
        <input className="input" placeholder={translate("Other reason")} value={FAIL_REASONS.includes(reason) ? '' : reason} onChange={(e) => setReason(e.target.value)} />
        <p className="text-label-md text-on-surface-variant">{translate("Keep the items safe — an admin will re-assign the delivery.")}</p>
      </div>
    </Modal>
  );
}
