// Payouts — the store's money with Yobou.
//   - Available balance (delivered orders, net of commission) → request payout
//   - Pending (paid orders not yet delivered)
//   - Lifetime sales / commission / net
//   - Statement (ledger) and payout history
// Server: GET /api/vendor/finance, POST /api/vendor/payouts (routes/finance.js).
import StatusBadge from '../../components/StatusBadge';
import { useState } from 'react';
import { api } from '../../api';
import { useApi, RetryError } from '../../useApi.jsx';
import Icon from '../../components/Icon';
import Modal from '../../components/Modal';
import KPICard from '../../components/KPICard';
import { toast } from '../../lib/toast';
import { formatPrice } from '../../lib/format';
import { t as translate, getLocale } from '../../i18n/core';

const KIND = {
  EARNING: { label: 'Sale delivered', icon: 'add_circle', cls: 'text-tertiary' },
  REFUND: { label: 'Refund', icon: 'undo', cls: 'text-error' },
  PAYOUT: { label: 'Payout', icon: 'account_balance', cls: 'text-on-surface' },
  ADJUSTMENT: { label: 'Adjustment', icon: 'tune', cls: 'text-secondary' },
};
const PAYOUT_STYLES = {
  REQUESTED: 'bg-secondary/20 text-secondary',
  PAID: 'bg-tertiary-container/20 text-tertiary',
  REJECTED: 'bg-error/10 text-error',
};
const METHODS = ['Bank transfer', 'Orange Money', 'Wave', 'MTN Mobile Money', 'Moov Money'];

export default function Payouts() {
  const currency = 'XOF'; // whole FCFA; ignore stale profile currency
  const fmt = (c) => formatPrice(c, currency);
  const { data, error, loading, refetch } = useApi('/api/vendor/finance');
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('statement');

  if (error && !data) return <RetryError message="Couldn't load your payouts." onRetry={refetch} />;
  if (loading && !data) return <div className="p-8 text-center text-on-surface-variant">{translate("Loading…")}</div>;
  const f = { balanceCents: 0, availableCents: 0, heldCents: 0, payoutHoldDays: 0, pendingCents: 0, commissionBps: 0, minPayoutCents: 0, lifetime: { grossCents: 0, commissionCents: 0 }, ...(data || {}), lifetime: { grossCents: 0, commissionCents: 0, ...(data?.lifetime || {}) }, ledger: Array.isArray(data?.ledger) ? data.ledger : [], payouts: Array.isArray(data?.payouts) ? data.payouts : [] };

  return (
    <div className="space-y-5 max-w-5xl">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-headline-lg font-bold">{translate("Payouts")}</h1>
          <p className="text-on-surface-variant text-sm"> {translate("Earnings are credited when an order is delivered, minus Yobou's")} {(f.commissionBps / 100).toFixed(1)}{translate("% commission.")} {f.payoutHoldDays > 0 && translate('You can withdraw them {days} days after delivery.', { days: f.payoutHoldDays })} </p>
          {f.balanceCents < 0 && <p className="text-error text-sm font-semibold mt-1">{translate('Your store owes Yobou {amount} in commission on orders you delivered yourself.', { amount: fmt(-f.balanceCents) })}</p>}
        </div>
        <button
          onClick={() => setOpen(true)}
          disabled={f.availableCents < f.minPayoutCents}
          className="btn-primary disabled:opacity-60"
          title={f.availableCents < f.minPayoutCents ? translate('Minimum payout is {amount}', { amount: fmt(f.minPayoutCents) }) : ''}
        >
          <Icon name="account_balance" /> {translate("Request payout")} </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KPICard label={translate("Available balance")} value={fmt(f.balanceCents < 0 ? f.balanceCents : f.availableCents)} icon="account_balance_wallet" />
        {f.heldCents > 0 && <KPICard label={translate("On hold")} value={fmt(f.heldCents)} icon="lock_clock" hint={f.nextReleaseAt ? translate('Next release {date}', { date: new Date(f.nextReleaseAt).toLocaleDateString(getLocale()) }) : ''} />}
        <KPICard label={translate("Pending delivery")} value={fmt(f.pendingCents)} icon="schedule" />
        <KPICard label={translate("Lifetime sales")} value={fmt(f.lifetime.grossCents)} icon="payments" />
        <KPICard label={translate("Commission paid")} value={fmt(f.lifetime.commissionCents)} icon="percent" />
      </div>

      <div className="flex gap-2">
        {[['statement', 'Statement'], ['payouts', 'Payout history']].map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={tab === k ? 'btn-primary py-2' : 'btn-secondary py-2'}>{translate(label)}</button>
        ))}
      </div>

      {tab === 'statement' && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-label-md text-on-surface-variant">
              <tr>
                <th className="px-4 py-3">{translate("Date")}</th>
                <th className="px-4 py-3">{translate("Entry")}</th>
                <th className="px-4 py-3 text-right">{translate("Sales")}</th>
                <th className="px-4 py-3 text-right">{translate("Commission")}</th>
                <th className="px-4 py-3 text-right">{translate("Net")}</th>
              </tr>
            </thead>
            <tbody>
              {f.ledger.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-on-surface-variant">{translate("No entries yet — they appear as your orders are delivered.")}</td></tr>
              )}
              {f.ledger.map((e) => {
                const k = KIND[e.kind] || { label: 'Adjustment', icon: 'receipt', cls: '' };
                return (
                  <tr key={e.id} className="border-t border-outline-variant/20">
                    <td className="px-4 py-3 text-on-surface-variant whitespace-nowrap">{new Date(e.createdAt).toLocaleDateString(getLocale())}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Icon name={k.icon} className={`text-[18px] ${k.cls}`} />
                        <div>
                          <div className="font-medium">{translate(k.label)}</div>
                          {e.note && <div className="text-label-md text-on-surface-variant">{e.note}</div>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">{e.grossCents ? fmt(e.grossCents) : '—'}</td>
                    <td className="px-4 py-3 text-right text-on-surface-variant">{e.commissionCents ? fmt(-e.commissionCents) : '—'}</td>
                    <td className={`px-4 py-3 text-right font-semibold ${e.amountCents < 0 ? 'text-error' : 'text-tertiary'}`}>{fmt(e.amountCents)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'payouts' && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-label-md text-on-surface-variant">
              <tr>
                <th className="px-4 py-3">{translate("Requested")}</th>
                <th className="px-4 py-3">{translate("Method")}</th>
                <th className="px-4 py-3 text-right">{translate("Amount")}</th>
                <th className="px-4 py-3">{translate("Status")}</th>
                <th className="px-4 py-3">{translate("Details")}</th>
              </tr>
            </thead>
            <tbody>
              {f.payouts.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-on-surface-variant">{translate("No payouts yet.")}</td></tr>
              )}
              {f.payouts.map((p) => (
                <tr key={p.id} className="border-t border-outline-variant/20">
                  <td className="px-4 py-3 whitespace-nowrap">{new Date(p.requestedAt).toLocaleDateString(getLocale())}</td>
                  <td className="px-4 py-3">{p.method ? translate(p.method) : '—'}</td>
                  <td className="px-4 py-3 text-right font-semibold">{fmt(p.amountCents)}</td>
                  <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                  <td className="px-4 py-3 text-on-surface-variant">{p.reference ? translate('Ref {reference}', { reference: p.reference }) : p.adminNote || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <RequestModal open={open} finance={f} fmt={fmt} onClose={() => setOpen(false)} onDone={() => { setOpen(false); refetch(); }} />
    </div>
  );
}

function RequestModal({ open, finance, fmt, onClose, onDone }) {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState(METHODS[0]);
  const [destination, setDestination] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!open) return null;

  const cents = Math.round(Number(String(amount).replace(/[\s\u00a0]/g, '').replace(',', '.'))); // whole FCFA
  const valid = Number.isFinite(cents) && amount.trim() !== '' && destination.trim().length >= 5 && cents >= finance.minPayoutCents && cents <= finance.availableCents;

  async function submit() {
    if (busy) return;
    if (!valid) { setErr(translate('Enter a valid amount between the minimum and your available balance.')); return; }
    setBusy(true); setErr('');
    try {
      await api('/api/vendor/payouts', { method: 'POST', body: { amountCents: cents, method: `${method}: ${destination.trim()}`.slice(0, 80) } });
      toast.success(translate("Payout requested — the Yobou team will process it."));
      setAmount('');
      onDone();
    } catch (e) {
      setErr(e.data?.error === 'FUNDS_ON_HOLD' ? translate('Part of this money is still on hold.') : e.data?.error === 'INSUFFICIENT_BALANCE' ? translate('That is more than your available balance.') : translate('Could not request the payout.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={translate("Request a payout")}
      footer={(
        <>
          <button onClick={onClose} className="btn-secondary">{translate("Cancel")}</button>
          <button onClick={submit} disabled={busy} className="btn-primary disabled:opacity-60">{translate("Request")} {valid ? fmt(cents) : ''}</button>
        </>
      )}
    >
      <div className="space-y-3 text-sm">
        <div className="flex justify-between">
          <span className="text-on-surface-variant">{translate("Available")}</span>
          <button type="button" className="font-semibold text-primary min-h-[44px] px-2" onClick={() => setAmount(String(finance.availableCents))}>
            {fmt(finance.availableCents)} {translate("· use all")} </button>
        </div>
        <label className="block">
          <span className="text-label-md text-on-surface-variant">{translate("Amount")}</span>
          <input className="input mt-1 min-h-[44px]" type="number" inputMode="numeric" min="0" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="block">
          <span className="text-label-md text-on-surface-variant">{translate("Pay me via")}</span>
          <select className="input mt-1" value={method} onChange={(e) => setMethod(e.target.value)}>
            {METHODS.map((m) => <option key={m} value={m}>{translate(m)}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="text-label-md text-on-surface-variant">{translate("Account / phone number to pay")}</span>
          <input className="input mt-1 min-h-[44px]" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="+223 …" />
        </label>
        <p className="text-label-md text-on-surface-variant"> {translate("Minimum")} {fmt(finance.minPayoutCents)}{translate(". The amount is reserved until Yobou sends it; if a payout is rejected it returns to your balance.")} </p>
        {err && <div role="alert" className="text-error">{err}</div>}
      </div>
    </Modal>
  );
}
