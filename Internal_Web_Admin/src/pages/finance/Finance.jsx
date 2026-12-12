// Admin Finance — the platform's money view.
//   - Totals: commission earned, Yobou Direct sales, owed to stores,
//     payouts waiting, COD cash still with couriers
//   - Payout requests: pay (with transfer reference) or reject (refunds the balance)
//   - Stores: balance, sales, commission rate (editable per store)
// Server: routes/finance.js. Courier cash is settled from Deliveries → Couriers.
import StatusBadge, { statusLabel } from '../../components/StatusBadge';
import { payoutMethodLabel } from '../../lib/labels';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import Icon from '../../components/Icon';
import Modal from '../../components/Modal';
import KPICard from '../../components/KPICard';
import { useApi, RetryError } from '../../useApi.jsx';
import { t as translate, getLocale } from '../../i18n/core';
import { formatPrice } from '../../lib/format';

const money = (c) => formatPrice(c || 0, 'XOF');

export default function Finance() {
  const financeApi = useApi('/api/admin/finance');
  const [status, setStatus] = useState('REQUESTED');
  const payoutsPath = useMemo(() => `/api/admin/payouts${status ? `?status=${status}` : ''}`, [status]);
  const payoutsApi = useApi(payoutsPath);
  const [review, setReview] = useState(null); // { payout, decision }
  const [commission, setCommission] = useState(null); // store row

  const refetchAll = () => { financeApi.refetch(); payoutsApi.refetch(); };

  if (financeApi.error && !financeApi.data) return <RetryError message="Couldn't load finance." onRetry={financeApi.refetch} />;
  const f = financeApi.data;
  const payouts = payoutsApi.data?.payouts || [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-headline-lg font-bold">{translate("Finance")}</h1>
        <p className="text-on-surface-variant text-sm"> {translate("Commission, store balances and payouts. Stores are credited when their orders are delivered; refunds reverse the credit.")} </p>
      </div>

      {f && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <KPICard label={translate("Commission earned")} value={money(f.totals?.commissionEarnedCents)} icon="percent" tone="tertiary" />
          <KPICard label={translate("Yobou Direct sales")} value={money(f.totals?.directSalesCents)} icon="storefront" />
          <KPICard label={translate("Owed to stores")} value={money(f.totals?.owedToStoresCents)} icon="account_balance_wallet" />
          <KPICard label={translate("Payouts waiting")} value={money(f.totals?.requestedPayoutsCents)} icon="pending_actions" tone="secondary" />
          <Link to="/deliveries" className="block">
            <KPICard label={translate("Cash with couriers")} value={money(f.totals?.cashWithCouriersCents)} icon="two_wheeler" tone="secondary" />
          </Link>
        </div>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="font-bold text-lg">{translate("Payout requests")}</h2>
          <select aria-label={translate("Status")} className="input w-auto py-1.5 min-h-[44px]" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="REQUESTED">{translate("Waiting")}</option>
            <option value="PAID">{translate("Paid")}</option>
            <option value="REJECTED">{translate("Rejected")}</option>
            <option value="">{translate("All")}</option>
          </select>
        </div>
        {payoutsApi.error && !payoutsApi.data && (
          <div className="card p-4 bg-error/10 text-error text-sm flex items-center justify-between">
            <span>{translate("Could not load finance.")}</span>
            <button onClick={payoutsApi.refetch} className="text-primary font-semibold min-h-[44px] px-2">{translate("Retry")}</button>
          </div>
        )}
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-label-md text-on-surface-variant">
              <tr>
                <th className="px-4 py-3">{translate("Store")}</th>
                <th className="px-4 py-3">{translate("Requested")}</th>
                <th className="px-4 py-3">{translate("Method")}</th>
                <th className="px-4 py-3 text-right">{translate("Amount")}</th>
                <th className="px-4 py-3">{translate("Status")}</th>
                <th className="px-4 py-3 text-right">{translate("Action")}</th>
              </tr>
            </thead>
            <tbody>
              {payouts.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-on-surface-variant">{translate("No payouts here.")}</td></tr>
              )}
              {payouts.map((p) => (
                <tr key={p.id} className="border-t border-outline-variant/20">
                  <td className="px-4 py-3 font-semibold">{p.vendor?.businessName}</td>
                  <td className="px-4 py-3 text-on-surface-variant">{new Date(p.requestedAt).toLocaleString(getLocale())}</td>
                  <td className="px-4 py-3">{payoutMethodLabel(p.method)}</td>
                  <td className="px-4 py-3 text-right font-semibold">{money(p.amountCents)}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={p.status} />
                    {(p.reference || p.adminNote) && (
                      <div className="text-label-md text-on-surface-variant mt-1">{p.reference ? translate('Ref {reference}', { reference: p.reference }) : p.adminNote}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {p.status === 'REQUESTED' && (
                      <div className="flex justify-end gap-2">
                        <button onClick={() => setReview({ payout: p, decision: 'reject' })} className="btn-secondary py-1.5 px-3 text-error">{translate("Reject")}</button>
                        <button onClick={() => setReview({ payout: p, decision: 'pay' })} className="btn-primary py-1.5 px-3">{translate("Mark paid")}</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-bold text-lg">{translate("Stores")}</h2>
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-label-md text-on-surface-variant">
              <tr>
                <th className="px-4 py-3">{translate("Store")}</th>
                <th className="px-4 py-3 text-right">{translate("Delivered sales")}</th>
                <th className="px-4 py-3 text-right">{translate("Commission")}</th>
                <th className="px-4 py-3 text-right">{translate("Rate")}</th>
                <th className="px-4 py-3 text-right">{translate("Balance")}</th>
                <th className="px-4 py-3 text-right">{translate("Payout waiting")}</th>
              </tr>
            </thead>
            <tbody>
              {!f && <tr><td colSpan={6} className="px-4 py-8 text-center text-on-surface-variant">{translate("Loading…")}</td></tr>}
              {(f?.stores || []).map((s) => (
                <tr key={s.vendorId} className="border-t border-outline-variant/20">
                  <td className="px-4 py-3">
                    <div className="font-semibold">{s.businessName}</div>
                    {s.status && s.status !== 'APPROVED' && <div className="text-label-md text-error">{statusLabel(s.status)}</div>}
                  </td>
                  <td className="px-4 py-3 text-right">{money(s.grossSalesCents)}</td>
                  <td className="px-4 py-3 text-right text-tertiary">{money(s.commissionCents)}</td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => setCommission(s)} className="font-semibold text-primary hover:underline inline-flex items-center min-h-[44px] px-1" title={translate("Change commission rate")}>
                      {((s.commissionBps || 0) / 100).toFixed(1)}%
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold">{money(s.balanceCents)}</td>
                  <td className="px-4 py-3 text-right">{s.requestedPayoutCents ? money(s.requestedPayoutCents) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <ReviewModal review={review} onClose={() => setReview(null)} onDone={() => { setReview(null); refetchAll(); }} />
      <CommissionModal store={commission} onClose={() => setCommission(null)} onDone={() => { setCommission(null); financeApi.refetch(); }} />
    </div>
  );
}

function ReviewModal({ review, onClose, onDone }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // A reference typed for one payout must never carry into the next.
  const reviewKey = review ? `${review.payout.id}:${review.decision}` : '';
  const [seenKey, setSeenKey] = useState('');
  if (reviewKey !== seenKey) { setSeenKey(reviewKey); setText(''); setErr(''); }
  if (!review) return null;
  const pay = review.decision === 'pay';
  const p = review.payout;

  async function submit() {
    setBusy(true); setErr('');
    try {
      await api(`/api/admin/payouts/${p.id}/${review.decision}`, {
        method: 'POST',
        body: pay ? { reference: text.trim() } : { adminNote: text.trim() },
      });
      setText('');
      onDone();
    } catch (e) {
      setErr(translate(e?.data?.error === 'ALREADY_REVIEWED' ? 'Someone already handled this payout.' : 'Could not update the payout.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`${pay ? translate("Mark paid") : translate("Reject")} · ${p.vendor?.businessName} · ${money(p.amountCents)}`}
      footer={(
        <>
          <button onClick={onClose} className="btn-secondary">{translate("Cancel")}</button>
          <button onClick={submit} disabled={busy || text.trim().length < (pay ? 2 : 3)} className={`${pay ? 'btn-primary' : 'btn-danger'} disabled:opacity-60`}>
            {pay ? translate("Confirm payment") : translate("Reject payout")}
          </button>
        </>
      )}
    >
      <label className="block text-sm">
        <span className="text-label-md text-on-surface-variant">
          {pay ? translate('Transfer reference ({method})', { method: payoutMethodLabel(p.method) }) : translate("Reason (sent to the store; the amount returns to their balance)")}
        </span>
        <input className="input mt-1" value={text} onChange={(e) => setText(e.target.value)} placeholder={pay ? translate("e.g. OM-2026-10-14-8831") : ''} />
      </label>
      {err && <div className="text-error text-sm mt-2">{err}</div>}
    </Modal>
  );
}

function CommissionModal({ store, onClose, onDone }) {
  const [pct, setPct] = useState('');
  const [busy, setBusy] = useState(false);
  if (!store) return null;
  const value = pct === '' ? store.commissionBps / 100 : Number(pct);
  const valid = Number.isFinite(value) && value >= 0 && value <= 50;

  async function submit() {
    setBusy(true);
    try {
      await api(`/api/admin/vendors/${store.vendorId}/commission`, { method: 'PATCH', body: { commissionBps: Math.round(value * 100) } });
      setPct('');
      onDone();
    } catch {
      window.alert(translate('Could not update the commission.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={() => { setPct(''); onClose(); }}
      title={translate('Commission · {name}', { name: store.businessName })}
      footer={(
        <>
          <button onClick={() => { setPct(''); onClose(); }} className="btn-secondary">{translate("Cancel")}</button>
          <button onClick={submit} disabled={!valid || busy} className="btn-primary disabled:opacity-60">{translate("Save")}</button>
        </>
      )}
    >
      <label className="block text-sm">
        <span className="text-label-md text-on-surface-variant">{translate("Commission (%) — applies to orders delivered from now on")}</span>
        <input className="input mt-1" type="number" min={0} max={50} step="0.5" value={pct === '' ? store.commissionBps / 100 : pct} onChange={(e) => setPct(e.target.value)} />
      </label>
      <p className="text-label-md text-on-surface-variant mt-2 flex items-center gap-1">
        <Icon name="info" className="text-[16px]" /> {translate("The store is notified of the new rate.")} </p>
    </Modal>
  );
}
