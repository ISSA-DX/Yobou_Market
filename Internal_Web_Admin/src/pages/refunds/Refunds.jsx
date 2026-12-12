import StatusBadge, { statusLabel } from '../../components/StatusBadge';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import Icon from '../../components/Icon';
import { useApi, RetryError } from '../../useApi.jsx';
import { t as translate, getLocale } from '../../i18n/core';
import { formatPrice } from '../../lib/format';

export default function Refunds() {
  const [filter, setFilter] = useState('PENDING');
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [busyId, setBusyId] = useState(null);
  // Fetch all once: counts computed from a status-filtered response
  // showed 0 on every other tab.
  const { data, error, loading, refetch } = useApi('/api/refunds');

  const refunds = (data?.refunds || []).filter((r) => filter === 'ALL' || r.status === filter);
  const counts = useMemo(() => {
    const acc = { PENDING: 0, PROCESSED: 0, REJECTED: 0 };
    (data?.refunds || []).forEach((r) => { if (acc[r.status] !== undefined) acc[r.status] += 1; });
    return acc;
  }, [data]);

  async function approve(r) {
    if (busyId) return;
    setBusyId(r.id);
    setErr(''); setInfo('');
    try {
      await api(`/api/refunds/${r.id}/approve`, { method: 'POST', body: {} });
      setInfo(translate('Refund approved for {name}.', { name: r.requestedBy?.name || translate('customer') }));
      refetch();
    } catch (e) {
      setErr(translate('Could not approve refund.'));
    } finally {
      setBusyId(null);
    }
  }

  async function reject(r) {
    if (busyId) return;
    const note = window.prompt(translate('Rejection note for the customer (required):'));
    if (!note || !note.trim()) return;
    setBusyId(r.id);
    setErr(''); setInfo('');
    try {
      await api(`/api/refunds/${r.id}/reject`, { method: 'POST', body: { adminNote: note.trim() } });
      setInfo(translate('Refund rejected'));
      refetch();
    } catch (e) {
      setErr(translate('Could not reject refund.'));
    } finally {
      setBusyId(null);
    }
  }

  if (error && !data) {
    return <RetryError message="Couldn't load refund requests." onRetry={refetch} />;
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-headline-lg font-bold">{translate("Refund requests")}</h1>
        <p className="text-on-surface-variant text-sm"> {translate("Approve refunds to flip the order to REFUNDED, restore stock, and record the transaction.")} </p>
      </div>

      {err && (
        <div className="card p-4 bg-error/10 text-error text-sm flex items-start gap-2">
          <Icon name="error" className="text-[20px] shrink-0" />
          <span>{err}</span>
        </div>
      )}
      {info && (
        <div className="card p-4 bg-tertiary-container/20 text-tertiary text-sm flex items-center gap-2">
          <Icon name="check_circle" className="text-[20px]" />
          <span>{info}</span>
        </div>
      )}

      <div className="flex gap-2 overflow-x-auto no-scrollbar">
        {['PENDING', 'PROCESSED', 'REJECTED', 'ALL'].map((id) => (
          <button
            key={id}
            onClick={() => setFilter(id)}
            aria-pressed={filter === id}
            className={`px-3 py-1.5 min-h-[44px] rounded-full text-label-md font-semibold whitespace-nowrap ${filter === id ? 'bg-primary text-white' : 'bg-surface-high text-on-surface-variant'}`}
          >
            {id === 'ALL' ? translate("All") : statusLabel(id)}{id !== 'ALL' ? ` (${counts[id] || 0})` : ''}
          </button>
        ))}
      </div>

      {loading && !data && (
        <div className="text-center py-12 text-on-surface-variant">
          <Icon name="progress_activity" className="text-[32px] animate-spin" />
        </div>
      )}

      <div className="space-y-3">
        {refunds.length === 0 && !loading && (
          <div className="text-center py-12 text-on-surface-variant card">
            <Icon name="assignment_return" className="text-[44px]" />
            <p className="mt-2 text-sm">{translate("No refund requests in this category.")}</p>
          </div>
        )}
        {refunds.map((r) => (
          <div key={r.id} className="card p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-bold flex items-center gap-2 flex-wrap">
                  {r.requestedBy?.name || translate("Customer")}
                  <span className="text-on-surface-variant text-sm font-normal">·</span>
                  <span className="text-on-surface-variant text-sm font-normal">{r.requestedBy?.email}</span>
                </div>
                <div className="text-label-md text-on-surface-variant"> {translate("Order")}{' '}
                  <Link to={`/orders/${r.orderId}/track`} className="text-primary font-semibold">
                    #{String(r.orderId || '').slice(-6).toUpperCase()}
                  </Link>
                  {' · '}
                  {formatPrice(r.amountCents || 0, 'XOF')} · {new Date(r.createdAt).toLocaleString(getLocale())}
                </div>
              </div>
              <StatusBadge status={r.status} />
            </div>

            <div className="bg-surface-low rounded-md p-3 text-sm">
              <div className="text-label-md text-on-surface-variant mb-1">{translate("Reason")}</div>
              <div>{r.reason}</div>
            </div>

            {r.adminNote && (
              <div className="bg-error/5 border border-error/20 rounded-md p-3 text-sm">
                <span className="font-semibold text-error">{translate("Admin note:")} </span>
                <span>{r.adminNote}</span>
              </div>
            )}
            {r.reviewedBy && r.reviewedAt && (
              <div className="text-label-md text-on-surface-variant"> {translate("Reviewed by")} {r.reviewedBy.name} {translate("on")} {new Date(r.reviewedAt).toLocaleString(getLocale())}
                {r.refundTxnId && <> {translate("· txn")} <code>{r.refundTxnId}</code></>}
              </div>
            )}

            {r.status === 'PENDING' && (
              <div className="flex gap-2 pt-2 border-t border-outline-variant/20">
                <button onClick={() => approve(r)} disabled={busyId === r.id} className="btn-primary flex-1 py-2 disabled:opacity-60">
                  <Icon name="check" /> {translate("Approve & process refund")} </button>
                <button onClick={() => reject(r)} disabled={busyId === r.id} className="btn-secondary py-2 text-error disabled:opacity-60">
                  <Icon name="close" /> {translate("Reject")} </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}