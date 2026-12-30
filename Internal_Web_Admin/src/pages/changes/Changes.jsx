import StatusBadge, { statusLabel } from '../../components/StatusBadge';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import Icon from '../../components/Icon';
import { pinsFromProduct, pinLabel } from '../../lib/placement';
import { useApi, RetryError } from '../../useApi.jsx';
import { productImage } from '../../lib/productImage';
import { t as translate, getLocale } from '../../i18n/core';
import { formatPrice } from '../../lib/format';

const ACTION_ICON = {
  CREATE: 'add_box',
  UPDATE: 'edit',
  DELETE: 'delete',
};

const ACTION_LABEL = {
  CREATE: 'New product',
  UPDATE: 'Edit',
  DELETE: 'Removal',
};

export default function Changes() {
  const [filter, setFilter] = useState('PENDING');
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [busyId, setBusyId] = useState(null);
  const { data, error, loading, refetch } = useApi('/api/product-changes');

  const changes = (data?.changes || []).filter((c) => filter === 'ALL' || c.status === filter);
  const counts = useMemo(() => {
    const acc = { PENDING: 0, APPROVED: 0, REJECTED: 0 };
    (data?.changes || []).forEach((c) => { if (acc[c.status] !== undefined) acc[c.status] += 1; });
    return acc;
  }, [data]);

  async function approve(c) {
    if (busyId) return;
    setBusyId(c.id);
    setErr(''); setInfo('');
    try {
      await api(`/api/product-changes/${c.id}/approve`, { method: 'POST', body: {} });
      setInfo(translate('Approved {action} for {name}.', {
        action: translate(ACTION_LABEL[c.action] || 'Edit').toLowerCase(),
        name: vendorName(c),
      }));
      refetch();
    } catch (e) {
      const code = e?.data?.error;
      setErr(code === 'ALREADY_REVIEWED' ? translate('Someone already reviewed this request.')
        : code === 'VENDOR_NOT_APPROVED' ? translate('This store is not approved, so its requests cannot be applied.')
          : code === 'INVALID_COMPARE_AT' ? translate('The compare-at price is no longer higher than the current price. Reject it and ask the partner to resubmit.')
            : code === 'PERMISSION_DENIED' ? translate('Your access does not include this action.')
              : translate('Could not approve change.'));
      if (code === 'ALREADY_REVIEWED') refetch();
    } finally {
      setBusyId(null);
    }
  }

  async function reject(c) {
    if (busyId) return;
    const note = window.prompt(translate('Rejection note for the vendor (required):'));
    if (!note || !note.trim()) return;
    setBusyId(c.id);
    setErr(''); setInfo('');
    try {
      await api(`/api/product-changes/${c.id}/reject`, { method: 'POST', body: { adminNote: note.trim() } });
      setInfo(translate('Rejected change for {name}.', { name: vendorName(c) }));
      refetch();
    } catch (e) {
      setErr(translate('Could not reject change.'));
    } finally {
      setBusyId(null);
    }
  }

  if (error && !data) {
    return <RetryError message="Couldn't load change requests." onRetry={refetch} />;
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-headline-lg font-bold">{translate("Product change requests")}</h1>
          <p className="text-on-surface-variant text-sm"> {translate("Approve or reject product changes proposed by partners. Approved changes apply to the storefront immediately.")} </p>
        </div>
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
        {['PENDING', 'APPROVED', 'REJECTED', 'ALL'].map((id) => (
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
        {changes.length === 0 && !loading && (
          <div className="text-center py-12 text-on-surface-variant card">
            <Icon name="inventory_2" className="text-[44px]" />
            <p className="mt-2 text-sm">{translate("No change requests in this category.")}</p>
          </div>
        )}
        {changes.map((c) => (
          <div key={c.id} className="card p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <Icon name={ACTION_ICON[c.action] || 'edit'} className="text-[22px]" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold">{translate(ACTION_LABEL[c.action] || 'Edit')}</span>
                    <span className="text-on-surface-variant text-sm">·</span>
                    <span className="text-sm text-on-surface-variant">{vendorName(c)}</span>
                    {c.product && (
                      <>
                        <span className="text-on-surface-variant text-sm">·</span>
                        <Link
                          to={`/products/${c.product.id}/edit`}
                          className="text-sm text-primary font-medium line-clamp-1"
                        >
                          {c.product.name}
                        </Link>
                      </>
                    )}
                  </div>
                  <div className="text-label-md text-on-surface-variant mt-0.5"> {translate("Submitted")} {new Date(c.createdAt).toLocaleString(getLocale())}
                  </div>
                </div>
              </div>
              <StatusBadge status={c.status} />
            </div>

            <ChangeDiff change={c} />

            {c.adminNote && (
              <div className="bg-error/5 border border-error/20 rounded-md p-3 text-sm">
                <span className="font-semibold text-error">{translate("Admin note:")} </span>
                <span>{c.adminNote}</span>
              </div>
            )}
            {c.reviewedBy && c.reviewedAt && (
              <div className="text-label-md text-on-surface-variant"> {translate("Reviewed by")} {c.reviewedBy.name} {translate("on")} {new Date(c.reviewedAt).toLocaleString(getLocale())}
              </div>
            )}

            {c.status === 'PENDING' && (
              <div className="flex gap-2 pt-2 border-t border-outline-variant/20">
                <button onClick={() => approve(c)} disabled={busyId === c.id} className="btn-primary flex-1 py-2 disabled:opacity-60">
                  <Icon name="check" /> {translate("Approve & apply")} </button>
                <button onClick={() => reject(c)} disabled={busyId === c.id} className="btn-secondary py-2 text-error disabled:opacity-60">
                  <Icon name="close" /> {translate("Reject")} </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function ChangeDiff({ change }) {
  if (change.action === 'DELETE') {
    return (
      <div className="bg-error/5 rounded-md p-3 text-sm"> {translate("Vendor wants to")} <strong>{translate("remove this product")}</strong>{translate(". On approval it will be hidden from the storefront (order history preserved).")} </div>
    );
  }

  // On an edit, show what it is now next to what the partner wants. Only
  // while pending: afterwards the live product already has the new values.
  const now = change.action === 'UPDATE' && change.status === 'PENDING' ? change.product : null;
  const was = (key, format = (v) => v) => (now && now[key] !== undefined && now[key] !== null && now[key] !== '' ? format(now[key]) : null);
  const fcfa = (v) => formatPrice(v, 'XOF');
  const onOff = (v) => translate(v ? 'On' : 'Off');
  const clears = Array.isArray(change.proposedClears) ? change.proposedClears : [];

  const fields = [];
  if (change.proposedName !== null) fields.push({ label: translate("Name"), value: change.proposedName, from: was('name') });
  if (change.proposedDescription !== null && change.action === 'CREATE') {
    fields.push({ label: translate("Description"), value: change.proposedDescription || translate('(empty)') });
  }
  if (change.proposedDescription !== null && change.action === 'UPDATE' && change.proposedDescription) {
    fields.push({ label: translate("Description"), value: change.proposedDescription, from: was('description') });
  }
  if (change.proposedPriceCents !== null) {
    fields.push({ label: translate("Price"), value: fcfa(change.proposedPriceCents), from: was('priceCents', fcfa) });
  }
  if (change.proposedCompareAtPriceCents != null) {
    fields.push({ label: translate("Compare-at price"), value: fcfa(change.proposedCompareAtPriceCents), from: was('compareAtPriceCents', fcfa) });
  } else if (clears.includes('compareAtPriceCents')) {
    fields.push({ label: translate("Compare-at price"), value: translate('Removed — the deal ends'), from: was('compareAtPriceCents', fcfa) });
  }
  if (change.proposedCategory !== null) fields.push({ label: translate("Category"), value: change.proposedCategory, from: was('category') });
  if (change.proposedSubcategory != null) fields.push({ label: translate("Subcategory"), value: change.proposedSubcategory || translate('— (cleared)'), from: was('subcategory') });
  if (change.proposedStock !== null) fields.push({ label: translate("Stock"), value: change.proposedStock, from: change.status === 'PENDING' ? change.baseStock : null });
  if (change.proposedStatus !== null) fields.push({ label: translate("Visibility"), value: statusLabel(change.proposedStatus), from: was('status', statusLabel) });
  if (Array.isArray(change.proposedVariants)) {
    fields.push({
      label: translate("Variants"),
      value: change.proposedVariants.length === 0 ? translate('Remove all') : change.proposedVariants.map((v) => `${[v.color, v.size, v.material, v.quality].filter(Boolean).join(' / ')} × ${v.stock}${v.priceCents ? ` (${fcfa(v.priceCents)})` : ''}`).join(', '),
      from: now?.variants?.length ? now.variants.map((v) => `${[v.color, v.size, v.material, v.quality].filter(Boolean).join(' / ')} × ${v.stock}${v.priceCents ? ` (${fcfa(v.priceCents)})` : ''}`).join(', ') : null,
    });
  }
  // Placements — only show the row when the vendor touched the flag
  // (null = "leave the existing Product column alone" on UPDATE, the
  // standard proposed* convention). On CREATE any non-null value
  // should render; null falls through to the schema defaults.
  if (change.proposedShowOnHome !== null) {
    fields.push({ label: translate("Show on Home"), value: translate(change.proposedShowOnHome ? 'On' : 'Off') });
  }
  if (change.proposedShowOnDeals !== null) {
    fields.push({ label: translate("Show on Deals"), value: translate(change.proposedShowOnDeals ? 'On' : 'Off') });
  }
  if (change.proposedShowOnFlashDeals !== null) {
    fields.push({ label: translate("Show on Flash"), value: translate(change.proposedShowOnFlashDeals ? 'On' : 'Off') });
  }
  if (change.proposedShowOnSearch !== null) {
    fields.push({ label: translate("Show in Search"), value: translate(change.proposedShowOnSearch ? 'On' : 'Off') });
  }
  if (change.proposedShowOnRecentDeals != null) {
    fields.push({ label: translate("Recent deals"), value: translate(change.proposedShowOnRecentDeals ? 'On' : 'Off') });
  }
  if (change.proposedShowOnNewArrivals != null) {
    fields.push({ label: translate("New arrivals"), value: translate(change.proposedShowOnNewArrivals ? 'On' : 'Off') });
  }
  if (change.proposedShowOnCategorySpotlight != null) {
    fields.push({ label: translate("Category spotlight"), value: translate(change.proposedShowOnCategorySpotlight ? 'On' : 'Off') });
  }

  return (
    <div className="bg-surface-low rounded-md p-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
        {fields.map((f) => (
          <div key={f.label}>
            <span className="text-on-surface-variant">{f.label}: </span>
            {f.from !== null && f.from !== undefined && <><del className="text-on-surface-variant">{f.from}</del> <span aria-hidden="true">→</span> </>}
            <span className="font-semibold">{f.value}</span>
          </div>
        ))}
      </div>
      {Array.isArray(change.proposedImageUrls) && change.proposedImageUrls.length > 0 && (
        <div className="mt-2 flex gap-2 overflow-x-auto">
          {change.proposedImageUrls.map((url, i) => (
            <img
              key={`${url}-${i}`}
              src={productImage({ imageUrls: [url], category: change.proposedCategory })}
              alt=""
              className="w-16 h-16 rounded-md object-cover bg-surface-high"
              onError={(e) => { e.currentTarget.src = `${import.meta.env.BASE_URL}seed-images/placeholder.svg`; }}
            />
          ))}
        </div>
      )}
      {!Array.isArray(change.proposedImageUrls) && change.product?.imageUrls?.[0] && (
        <div className="mt-2">
          <img
            src={productImage(change.product)}
            alt=""
            className="w-16 h-16 rounded-md object-cover bg-surface-high"
            onError={(e) => { e.currentTarget.src = `${import.meta.env.BASE_URL}seed-images/placeholder.svg`; }}
          />
        </div>
      )}
      {/* Extra categories — render as a chip row when the vendor
          proposed any. Empty array means "clear all extras", which is
          itself a meaningful edit; null means "leave the existing
          CategoryExtra rows alone" (UPDATE) or "no extras proposed"
          (CREATE). */}
      {Array.isArray(change.proposedExtraCategories) && (
        <div className="mt-2">
          <div className="text-on-surface-variant text-sm">{translate("Also show in:")} </div>
          {change.proposedExtraCategories.length === 0 ? (
            <div className="text-sm italic text-on-surface-variant mt-0.5"> {translate("(none — removes all pinned pages)")} </div>
          ) : (
            <ul className="flex flex-wrap gap-1.5 mt-1">
              {pinsFromProduct({ extraCategories: change.proposedExtraCategories }).map((pin) => (
                <li
                  key={pin.name}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-medium"
                >
                  <Icon name="push_pin" className="text-[12px]" /> {pinLabel(pin)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function vendorName(change) {
  return change.vendor?.businessName || translate('Unknown vendor');
}