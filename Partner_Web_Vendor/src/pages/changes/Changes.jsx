import StatusBadge from '../../components/StatusBadge';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../components/Icon';
import { useApi, RetryError } from '../../useApi.jsx';
import { api } from '../../api';
import { toast } from '../../lib/toast';
import { productImage } from '../../lib/productImage';
import { t as translate, getLocale } from '../../i18n/core';

const STATUS_STYLES = {
  PENDING: 'bg-secondary/20 text-secondary',
  APPROVED: 'bg-tertiary/20 text-tertiary',
  REJECTED: 'bg-error/10 text-error',
};

const ACTION_ICON = {
  CREATE: 'add_box',
  UPDATE: 'edit',
  DELETE: 'delete',
};

export default function Changes() {
  const [statusFilter, setStatusFilter] = useState('');
  const params = new URLSearchParams();
  if (statusFilter) params.set('status', statusFilter);
  const qs = params.toString();
  const apiPath = useMemo(
    () => `/api/product-changes/mine${qs ? `?${qs}` : ''}`,
    [qs]
  );
  const { data, error, loading, refetch } = useApi(apiPath);

  const changes = Array.isArray(data?.changes) ? data.changes : [];
  const [withdrawing, setWithdrawing] = useState(null);
  async function withdraw(c) {
    if (withdrawing) return;
    setWithdrawing(c.id);
    try {
      await api(`/api/product-changes/${c.id}`, { method: 'DELETE' });
      toast.success(translate('Request withdrawn'));
      refetch();
    } catch (e) {
      toast.error(e.data?.message ? translate(e.data.message) : translate('Could not withdraw this request. It may already have been reviewed.'));
      refetch();
    } finally { setWithdrawing(null); }
  }

  if (error && !data) {
    return <RetryError message="Couldn't load your change requests." onRetry={refetch} />;
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-headline-lg font-bold">{translate("My change requests")}</h1>
        <p className="text-on-surface-variant text-sm"> {translate("The status of every product edit, create, or delete you've submitted.")} </p>
      </div>

      <div className="card p-3 flex items-center gap-1 flex-wrap">
        {[
          { v: '', label: translate("All") },
          { v: 'PENDING', label: translate("Pending") },
          { v: 'APPROVED', label: translate("Approved") },
          { v: 'REJECTED', label: translate("Rejected") },
        ].map((s) => (
          <button
            key={s.v}
            onClick={() => setStatusFilter(s.v)}
            className={`px-3 py-1.5 min-h-[40px] rounded-full text-label-md ${
              statusFilter === s.v ? 'bg-primary text-white' : 'bg-surface-low text-on-surface-variant hover:bg-surface-high'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {loading && !data && (
        <div className="card p-8 text-center text-on-surface-variant">
          <Icon name="progress_activity" className="text-[24px] animate-spin inline-block" />
          <span className="ml-2">{translate("Loading changes…")}</span>
        </div>
      )}

      {!loading && changes.length === 0 && (
        <div className="card p-8 text-center text-on-surface-variant"> {statusFilter ? translate("No change requests match this filter.") : translate("No change requests yet. Edit or add a product to submit one.")} <div className="mt-4">
            <Link to="/products/new" className="btn-primary">{translate("Add product")}</Link>
          </div>
        </div>
      )}

      <div className="grid gap-3">
        {changes.map((c) => {
          const p = c.product || { name: c.proposedName, imageUrls: Array.isArray(c.proposedImageUrls) ? c.proposedImageUrls : [] };
          return (
            <div key={c.id} className="card p-4 flex items-start gap-3">
              {p.imageUrls?.[0] || p.imageUrl ? (
                <img
                  src={productImage(p)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="w-14 h-14 rounded-md object-cover bg-surface-low"
                  onError={(e) => { e.currentTarget.src = `${import.meta.env.BASE_URL}seed-images/placeholder.svg`; }}
                />
              ) : (
                <div className="w-14 h-14 rounded-md bg-surface-low flex items-center justify-center">
                  <Icon name={ACTION_ICON[c.action] || 'edit'} className="text-[24px] text-on-surface-variant" />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <Icon name={ACTION_ICON[c.action] || 'edit'} className="text-[18px] text-on-surface-variant" />
                  <span className="font-semibold">{translate({ CREATE: 'Create', UPDATE: 'Update', DELETE: 'Delete' }[c.action] || c.action || '')}</span>
                  {(c.proposedName || p.name) && <span className="text-on-surface-variant">· {c.proposedName || p.name}</span>}
                  <StatusBadge status={c.status} />
                </div>
                {c.adminNote && (
                  <div className="mt-2 p-2 rounded-md bg-surface-low text-sm">
                    <div className="text-label-md text-on-surface-variant">{translate("Admin note")}</div>
                    <div>{c.adminNote}</div>
                  </div>
                )}
                {c.status === 'PENDING' && (
                  <button
                    onClick={() => withdraw(c)}
                    disabled={withdrawing === c.id}
                    className="btn-secondary btn-sm mt-2 disabled:opacity-60"
                  >
                    <Icon name="undo" className="text-[16px]" /> {translate('Withdraw request')}
                  </button>
                )}
                <div className="mt-2 text-label-sm text-on-surface-variant"> {translate("Submitted")} {new Date(c.createdAt).toLocaleString(getLocale())}
                  {c.reviewedAt ? translate(' · Reviewed {date}', { date: new Date(c.reviewedAt).toLocaleString(getLocale()) }) : ''}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {data?.total != null && (
        <div className="text-label-md text-on-surface-variant text-center"> {translate("Showing")} {changes.length} {translate("of")} {data.total}
        </div>
      )}
    </div>
  );
}