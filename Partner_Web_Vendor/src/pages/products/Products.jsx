import StatusBadge from '../../components/StatusBadge';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api';
import Icon from '../../components/Icon';
import Modal from '../../components/Modal';
import PhotoSearchButton, { PhotoFilterBanner } from '../../components/PhotoSearchButton';
import { useApi, RetryError } from '../../useApi.jsx';
import { productImage } from '../../lib/productImage';
import { formatPrice } from '../../lib/format';
import { toast } from '../../lib/toast';
import { useProductLiveSync } from '../../lib/useProductLiveSync';
import { SURFACES, pinsFromProduct, pinLabel } from '../../lib/placement';
import { limitMessage } from '../../lib/limitMessage';
import { t as translate } from '../../i18n/core';
import { categoryLabel } from '../../lib/categoryName';
import { downloadCsv } from '../../lib/csv';

const STATUS_STYLES = {
  LIVE: 'bg-tertiary-container/20 text-tertiary border-0',
  DRAFT: 'bg-secondary/20 text-secondary border-0',
  HIDDEN: 'bg-error/10 text-error border-0',
};

export default function Products() {
  const currency = 'XOF'; // whole FCFA; ignore stale profile currency
  const [searchParams] = useSearchParams();
  const [q, setQ] = useState(() => searchParams.get('q') || '');
  const [statusFilter, setStatusFilter] = useState('');
  const [stockFilter, setStockFilter] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [bulkStock, setBulkStock] = useState(null); // { value }
  const [bulkBusy, setBulkBusy] = useState(false);
  // Global search in the shell lands here as /products?q=…
  useEffect(() => { setQ(searchParams.get('q') || ''); }, [searchParams]);
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (statusFilter) params.set('status', statusFilter);
  const qs = params.toString();
  // Memoize the API path so the string identity is stable across
  // renders — otherwise useApi's useCallback re-creates `run` every
  // time and the wrapping useEffect re-fires in a tight loop, which
  // trips React #321 "Maximum update depth exceeded".
  const apiPath = useMemo(
    () => `/api/products/vendor/mine${qs ? `?${qs}` : ''}`,
    [qs]
  );
  const { data, error, loading, refetch } = useApi(apiPath);
  // Live sync — when an admin approves a vendor change, the product
  // transitions PENDING→LIVE for the partner's "my products" list.
  useProductLiveSync(refetch);

  const [stockModal, setStockModal] = useState(null);
  const [stockValue, setStockValue] = useState('');
  const [stockBusy, setStockBusy] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [actionErr, setActionErr] = useState('');

  // Find by photo: { previewUrl, matches: [{ id, score }], detected } — the
  // list then shows only the matching products, closest first.
  const [photo, setPhoto] = useState(null);
  function setPhotoFilter(next) {
    if (photo?.previewUrl) URL.revokeObjectURL(photo.previewUrl);
    setPhoto(next);
  }

  const all = Array.isArray(data?.products) ? data.products : [];
  const products = useMemo(() => {
    const byStock = stockFilter === 'low'
      ? all.filter((p) => p.stock >= 1 && p.stock <= 5)
      : stockFilter === 'out' ? all.filter((p) => p.stock === 0) : all;
    if (!photo) return byStock;
    const byId = new Map(byStock.map((p) => [p.id, p]));
    return (Array.isArray(photo.matches) ? photo.matches : []).map((m) => byId.get(m?.id)).filter(Boolean);
  }, [all, photo, stockFilter]);

  async function saveStock() {
    const stock = Number(stockValue);
    if (stockValue.trim() === '' || !Number.isInteger(stock) || stock < 0) {
      setActionErr(translate('New stock level must be a whole number, zero or more.'));
      return;
    }
    setStockBusy(true);
    setActionErr('');
    try {
      const r = await api(`/api/products/vendor/${stockModal.id}/stock`, {
        method: 'PATCH',
        body: { stock, fromStock: stockModal.stock },
      });
      toast.success(r?.applied ? translate("Stock updated — customers see it now") : translate("Stock change submitted for review"));
      setStockModal(null);
      refetch();
    } catch (e) {
      setActionErr(limitMessage(e.data) || (e.data?.message ? translate(e.data.message) : translate('Could not save stock.')));
    } finally {
      setStockBusy(false);
    }
  }

  const [deleteBusy, setDeleteBusy] = useState(false);
  async function confirmDelete() {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await api(`/api/products/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success(translate("Delete request submitted"));
      setDeleteTarget(null);
      refetch();
    } catch (e) {
      setActionErr(limitMessage(e.data) || (e.data?.message ? translate(e.data.message) : translate('Could not request delete.')));
    } finally {
      setDeleteBusy(false);
    }
  }

  // Admin-style bulk action, partner-safe: each selected product gets
  // its own stock change REQUEST — nothing goes live without approval.
  async function runBulkStock() {
    const stock = Number(bulkStock?.value);
    if (!Number.isInteger(stock) || stock < 0) {
      setActionErr(translate('New stock level must be a whole number, zero or more.'));
      return;
    }
    setBulkBusy(true); setActionErr('');
    let ok = 0; let applied = 0; let failed = 0; let limit = '';
    for (const id of selected) {
      try {
        const r = await api(`/api/products/vendor/${id}/stock`, { method: 'PATCH', body: { stock, fromStock: all.find((p) => p.id === id)?.stock } });
        if (r?.applied) applied += 1; else ok += 1;
      } catch (e) { failed += 1; limit = limitMessage(e.data) || limit; }
    }
    setBulkBusy(false); setBulkStock(null); setSelected(new Set());
    if (applied) toast.success(translate('{count} stock(s) updated', { count: applied }));
    if (ok) toast.success(translate('{count} stock change(s) submitted for review', { count: ok }));
    if (failed) setActionErr(limit || translate('{count} stock change(s) could not be submitted.', { count: failed }));
    refetch();
  }

  function exportCsv() {
    downloadCsv('yobou-my-products.csv',
      ['id', 'name', 'category', 'subcategory', 'price_fcfa', 'stock', 'status'],
      products.map((p) => [p.id, p.name, p.category, p.subcategory || '', p.priceCents, p.stock, p.status]));
  }

  const allChecked = products.length > 0 && products.every((p) => selected.has(p.id));
  function toggleAll() {
    setSelected(allChecked ? new Set() : new Set(products.map((p) => p.id)));
  }
  function toggleOne(id) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  if (error && !data) {
    return <RetryError message="Couldn't load your products." onRetry={refetch} />;
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-col sm:flex-row">
        <div>
          <h1 className="text-headline-lg font-bold">{translate("My products")}</h1>
          <p className="text-on-surface-variant text-sm"> {translate("Changes require admin approval before they go live.")} </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={exportCsv} className="btn-secondary" title={translate('Download the current view as CSV')}>
            <Icon name="download" /> {translate('Export CSV')} </button>
          <Link to="/products/new" className="btn-primary">
            <Icon name="add" /> {translate("Add product")} </Link>
        </div>
      </div>

      {actionErr && (
        <div className="card p-4 bg-error/10 text-error text-sm flex items-start gap-2">
          <Icon name="error" className="text-[20px] shrink-0" />
          <span>{actionErr}</span>
        </div>
      )}

      <div className="card p-3 flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]" />
          <input
            className="input pl-10"
            placeholder={translate("Search by name, category, or description")}
            aria-label={translate("Search by name, category, or description")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-1">
          {[{ v: '', label: translate("All") }, { v: 'LIVE', label: translate("Live") }, { v: 'DRAFT', label: translate("Draft") }, { v: 'HIDDEN', label: translate("Hidden") }].map((s) => (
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
        <select aria-label={translate('Stock')} className="input w-auto min-h-[44px]" value={stockFilter} onChange={(e) => setStockFilter(e.target.value)}>
          <option value="">{translate('Any stock')}</option>
          <option value="low">{translate('Low (1–5)')}</option>
          <option value="out">{translate('Out of stock')}</option>
        </select>
        <PhotoSearchButton endpoint="/api/vendor/products/search-image" onResult={setPhotoFilter} />
      </div>

      {photo && <PhotoFilterBanner photo={photo} count={products.length} onClear={() => setPhotoFilter(null)} />}

      {selected.size > 0 && (
        <div className="card p-3 flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-sm">{translate('{count} selected', { count: selected.size })}</span>
          <button onClick={() => setBulkStock({ value: '' })} className="btn-secondary btn-sm">
            <Icon name="inventory" className="text-[16px]" /> {translate('Request stock change')} </button>
          <button onClick={() => setSelected(new Set())} className="btn-secondary btn-sm">{translate('Clear selection')}</button>
          <span className="text-label-md text-on-surface-variant">{translate('Each request needs Yobou admin approval.')}</span>
        </div>
      )}

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-label-md text-on-surface-variant">
            <tr>
              <th className="px-4 py-3"><input type="checkbox" checked={allChecked} onChange={toggleAll} aria-label={translate('Select all')} className="w-5 h-5" /></th>
              <th className="px-4 py-3">{translate("Product")}</th>
              <th className="px-4 py-3">{translate("Category")}</th>
              <th className="px-4 py-3">{translate("Price")}</th>
              <th className="px-4 py-3">{translate("Stock")}</th>
              <th className="px-4 py-3">{translate("Status")}</th>
              <th className="px-4 py-3 text-right">{translate("Actions")}</th>
            </tr>
          </thead>
          <tbody>
            {loading && !data && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-on-surface-variant">
                  <Icon name="progress_activity" className="text-[24px] animate-spin inline-block" />
                  <span className="ml-2">{translate("Loading products…")}</span>
                </td>
              </tr>
            )}

            {!loading && products.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-on-surface-variant">
                  {photo ? translate("None of your products look like that photo.") : q ? translate('No products match “{query}”.', { query: q }) : translate("No products yet. Add your first product to get started.")}
                </td>
              </tr>
            )}

            {products.map((p) => (
              <tr key={p.id} className="border-t border-outline-variant/20">
                <td className="px-4 py-3">
                  <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggleOne(p.id)} aria-label={translate('Select {name}', { name: p.name })} className="w-5 h-5" />
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <img
                      src={productImage(p)}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="w-12 h-12 rounded-md object-cover bg-surface-low"
                      onError={(e) => { e.currentTarget.src = `${import.meta.env.BASE_URL}seed-images/placeholder.svg`; }}
                    />
                    <div className="min-w-0">
                      <div className="font-semibold line-clamp-1">{p.name}</div>
                      <div className="text-label-md text-on-surface-variant line-clamp-1">{String(p.id || '').slice(-8).toUpperCase()}</div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-on-surface-variant">
                  {categoryLabel(p.category)}{p.subcategory && <div className="text-label-sm">{categoryLabel(p.subcategory)}</div>}
                  <PlacementBadges product={p} />
                </td>
                <td className="px-4 py-3 font-semibold">{formatPrice(p.priceCents, currency)}</td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => { setStockModal(p); setStockValue(String(p.stock)); }}
                    className="font-semibold hover:bg-surface-low px-2 py-1 min-h-[40px] min-w-[44px] rounded-md"
                    title={translate("Quick edit stock")}
                  >
                    <span className={p.stock === 0 ? 'text-error' : p.stock <= 5 ? 'text-secondary' : ''}>{p.stock}</span>
                  </button>
                  <div className="mt-1 h-1.5 w-16 rounded-full bg-surface-high overflow-hidden" aria-hidden="true">
                    <div className={`h-full rounded-full ${p.stock === 0 ? 'bg-error' : p.stock <= 5 ? 'bg-secondary' : 'bg-tertiary'}`} style={{ width: `${Math.min(100, Math.max(4, (p.stock || 0) * 4))}%` }} />
                  </div>
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={p.status} />
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex items-center justify-end gap-1">
                    <Link
                      to={`/products/${p.id}/edit`}
                      className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-md hover:bg-surface-low text-on-surface-variant"
                      title={translate("Edit (requires approval)")}
                    >
                      <Icon name="edit" className="text-[20px]" />
                    </Link>
                    <button
                      onClick={() => setDeleteTarget(p)}
                      className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-md hover:bg-error/10 text-error"
                      title={translate("Request delete")}
                    >
                      <Icon name="delete" className="text-[20px]" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(stockModal)}
        onClose={() => setStockModal(null)}
        title={translate('Quick stock edit · {name}', { name: stockModal?.name || '' })}
        footer={
          <>
            <button onClick={() => setStockModal(null)} className="btn-secondary">{translate("Cancel")}</button>
            <button onClick={saveStock} disabled={stockBusy} className="btn-primary">
              {stockBusy && <Icon name="progress_activity" className="text-[18px] animate-spin" />} {translate("Submit for review")} </button>
          </>
        }
      >
        <p className="text-sm text-on-surface-variant mb-3"> {translate("Units sold while this waits are kept: we apply the difference you enter.")} </p>
        <label className="text-label-md text-on-surface-variant">{translate("New stock level")}</label>
        <input
          type="number"
          min="0"
          className="input mt-1"
          value={stockValue}
          onChange={(e) => setStockValue(e.target.value)}
          autoFocus
        />
      </Modal>

      <Modal
        open={Boolean(bulkStock)}
        onClose={() => setBulkStock(null)}
        title={translate('Request stock change · {count} product(s)', { count: selected.size })}
        footer={
          <>
            <button onClick={() => setBulkStock(null)} className="btn-secondary">{translate("Cancel")}</button>
            <button onClick={runBulkStock} disabled={bulkBusy} className="btn-primary disabled:opacity-60">
              {bulkBusy && <Icon name="progress_activity" className="text-[18px] animate-spin" />} {translate("Submit for review")} </button>
          </>
        }
      >
        <p className="text-sm text-on-surface-variant mb-3">
          {translate('One change request is created per selected product. Stock changes only after Yobou admin approval.')}
        </p>
        <label className="text-label-md text-on-surface-variant">{translate("New stock level")}</label>
        <input
          type="number" min="0" className="input mt-1" autoFocus
          value={bulkStock?.value || ''}
          onChange={(e) => setBulkStock({ value: e.target.value })}
        />
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={translate("Request product deletion")}
        footer={
          <>
            <button onClick={() => setDeleteTarget(null)} className="btn-secondary">{translate("Cancel")}</button>
            <button onClick={confirmDelete} disabled={deleteBusy} className="btn-danger disabled:opacity-60"> {translate("Submit delete request")} </button>
          </>
        }
      >
        <p className="text-sm text-on-surface-variant mb-3"> {translate("Deleting")} <strong>{deleteTarget?.name}</strong> {translate("requires admin approval. If this product has existing orders, the admin will hide it instead of deleting it (so order history stays intact).")} </p>
      </Modal>
    </div>
  );
}
// Compact "where it shows" chips under the category: pins + the curated
// surfaces that are switched on (default-on Home/Search are implied).
function PlacementBadges({ product }) {
  const pins = pinsFromProduct(product);
  const curated = SURFACES.filter((s) => !s.default && product[s.key]);
  const hasDeal = product.compareAtPriceCents != null && product.compareAtPriceCents > product.priceCents;
  // Default-on surfaces switched off. New arrivals ages out naturally and
  // Deals only matters for products that have a deal price.
  const hiddenDefaults = SURFACES.filter((s) => s.default && product[s.key] === false
    && s.key !== 'showOnNewArrivals' && (s.key !== 'showOnDeals' || hasDeal));
  if (pins.length === 0 && curated.length === 0 && hiddenDefaults.length === 0) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1 max-w-[220px]">
      {curated.map((s) => (
        <span key={s.key} title={translate(s.label)} className="inline-flex items-center gap-0.5 rounded-full bg-primary/10 text-primary px-1.5 py-0.5 text-[10px] font-semibold">
          <Icon name={s.icon} className="text-[11px]" />{translate(s.short)}
        </span>
      ))}
      {pins.map((pin) => (
        <span key={pin.name} title={translate('Pinned to {page}', { page: pinLabel(pin) })} className="inline-flex items-center gap-0.5 rounded-full bg-secondary/20 text-on-secondary px-1.5 py-0.5 text-[10px] font-semibold">
          <Icon name="push_pin" className="text-[11px]" />{pinLabel(pin)}
        </span>
      ))}
      {hiddenDefaults.length > 0 && (
        <span title={hiddenDefaults.map((s) => translate(s.label)).join(', ')} className="inline-flex items-center gap-0.5 rounded-full bg-surface-high text-on-surface-variant px-1.5 py-0.5 text-[10px] font-semibold">
          <Icon name="visibility_off" className="text-[11px]" />{translate('Not on: {surfaces}', { surfaces: hiddenDefaults.map((s) => translate(s.short)).join(', ') })}
        </span>
      )}
    </div>
  );
}
