import StatusBadge from '../../components/StatusBadge';
import { useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, getAccessToken, refreshAccessToken } from '../../api';
import Icon from '../../components/Icon';
import Modal from '../../components/Modal';
import PhotoSearchButton, { PhotoFilterBanner } from '../../components/PhotoSearchButton';
import { useApi, RetryError } from '../../useApi.jsx';
import { productImage } from '../../lib/productImage';
import { useProductLiveSync } from '../../lib/useProductLiveSync';
import { shopperHomeUrl } from '../../lib/config';
import { parseCsv } from '../../lib/csv';
import { SURFACES, pinsFromProduct, pinLabel } from '../../lib/placement';
import { t as translate } from '../../i18n/core';
import { formatPrice } from '../../lib/format';

const API_BASE = import.meta.env.VITE_API_BASE || '';
const EMPTY_FILTERS = { q: '', status: '', vendor: '', stock: '' };

// Bulk actions — each collects its value in BulkModal before running.
const BULK_ACTIONS = {
  setStatus: { label: 'Change status', icon: 'visibility' },
  assignVendor: { label: 'Move to store', icon: 'storefront' },
  setDepartment: { label: 'Move to department', icon: 'category' },
  pin: { label: 'Pin to page', icon: 'push_pin' },
  setPlacement: { label: 'Storefront sections', icon: 'dashboard_customize' },
  adjustPrice: { label: 'Adjust price %', icon: 'percent' },
  setStock: { label: 'Set stock', icon: 'inventory' },
  delete: { label: 'Delete', icon: 'delete' },
};

export default function Products() {
  const [searchParams] = useSearchParams();
  const [filters, setFilters] = useState(() => ({ ...EMPTY_FILTERS, q: searchParams.get('q') || '' }));
  const [selected, setSelected] = useState(() => new Set());
  const [bulk, setBulk] = useState(null); // { action, value }
  const [busy, setBusy] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const fileRef = useRef(null);

  // Memoize the API path so the string identity is stable across renders
  // (otherwise useApi's useCallback re-creates `run` every time and the
  // useEffect chain refetches in a tight loop, surfacing as React error
  // #321 "Maximum update depth exceeded" on the deployed admin).
  const query = useMemo(() => {
    const qs = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => { if (v) qs.set(k, v); });
    return qs.toString();
  }, [filters]);
  const apiPath = useMemo(() => `/api/admin/products${query ? `?${query}` : ''}`, [query]);
  const { data, error, loading, refetch } = useApi(apiPath);
  const vendorsApi = useApi('/api/admin/vendors');
  const vendors = vendorsApi.data?.vendors || [];
  const [actionErr, setActionErr] = useState('');
  const [actionOk, setActionOk] = useState('');
  // Live sync — refetch when anyone (this admin tab included, or a vendor's
  // approval) creates/updates/deletes any product.
  useProductLiveSync(refetch);

  // Find by photo: { previewUrl, matches: [{ id, score }], detected } — the
  // table then shows only the matching products (within the filters
  // above), closest first.
  const [photo, setPhoto] = useState(null);
  function setPhotoFilter(next) {
    if (photo?.previewUrl) URL.revokeObjectURL(photo.previewUrl);
    setPhoto(next);
    setSelected(new Set());
  }

  const all = data?.products || [];
  const products = useMemo(() => {
    if (!photo) return all;
    const byId = new Map(all.map((p) => [p.id, p]));
    return photo.matches.map((m) => byId.get(m.id)).filter(Boolean);
  }, [all, photo]);
  const allChecked = products.length > 0 && products.every((p) => selected.has(p.id));

  function setFilter(k, v) {
    setFilters((f) => ({ ...f, [k]: v }));
    setSelected(new Set());
  }

  function toggle(id) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allChecked ? new Set() : new Set(products.map((p) => p.id)));
  }

  function flash(ok, msg) {
    setActionOk(ok ? msg : '');
    setActionErr(ok ? '' : msg);
  }

  async function remove(p) {
    const ok = window.confirm(translate('Delete “{name}”? This cannot be undone.', { name: p.name }));
    if (!ok) return;
    try {
      await api(`/api/products/${p.id}`, { method: 'DELETE' });
      flash(true, translate('“{name}” deleted.', { name: p.name }));
      refetch();
    } catch (e) {
      const msg = e.data?.error;
      if (msg === 'PRODUCT_HAS_ORDERS') {
        flash(false, translate('“{name}” has existing orders and cannot be deleted. Set status to HIDDEN instead.', { name: p.name }));
      } else {
        flash(false, translate('Could not delete product.'));
      }
    }
  }

  async function runBulk() {
    const { action, value } = bulk;
    const body = { action, ids: [...selected] };
    if (action === 'adjustPrice') body.value = Number(value);
    else if (action === 'setStock') body.value = Math.max(0, Math.floor(Number(value)));
    else if (action === 'assignVendor') body.value = value === 'direct' ? null : value;
    else if (action === 'setDepartment' || action === 'pin') body.value = { ...value, subcategory: value.subcategory || null };
    else if (action !== 'delete') body.value = value;
    setBusy(true);
    try {
      const r = await api('/api/admin/products/bulk', { method: 'POST', body });
      const parts = [];
      if (r.updated) parts.push(translate('{count} updated', { count: r.updated }));
      if (r.deleted) parts.push(translate('{count} deleted', { count: r.deleted }));
      if (r.hidden) parts.push(translate('{count} hidden (have order history)', { count: r.hidden }));
      if (r.skipped?.length) parts.push(translate('{count} skipped', { count: r.skipped.length }));
      flash(true, parts.join(' · ') || translate('Nothing changed.'));
      setSelected(new Set());
      refetch();
    } catch (e) {
      flash(false, translate('Bulk action failed.'));
    } finally {
      setBulk(null);
      setBusy(false);
    }
  }

  async function exportCsv() {
    const url = `${API_BASE}/api/admin/products/export${query ? `?${query}` : ''}`;
    const get = () => fetch(url, { credentials: 'include', headers: { Authorization: `Bearer ${getAccessToken()}` } });
    try {
      let res = await get();
      if (res.status === 401 && await refreshAccessToken()) res = await get();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'yobou-products.csv';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch {
      flash(false, translate('Export failed. Try again.'));
    }
  }

  async function importCsv(file) {
    if (!file) return;
    setBusy(true);
    try {
      const rows = parseCsv(await file.text());
      if (rows.length === 0) throw new Error('EMPTY');
      const r = await api('/api/admin/products/import', { method: 'POST', body: { rows } });
      setImportResult({ ...r, fileName: file.name });
      refetch();
    } catch (e) {
      flash(false, translate(e.message === 'EMPTY' ? 'That file has no product rows.' : 'Import failed.'));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  if (error && !data) {
    return <RetryError message="Couldn't load products." onRetry={refetch} />;
  }

  const filtered = Object.values(filters).some(Boolean);

  return (
    <div className="space-y-5">
      <div className="flex items-start sm:items-center justify-between gap-3 flex-col sm:flex-row">
        <div>
          <h1 className="text-headline-lg font-bold">{translate("All products")}</h1>
          <p className="text-on-surface-variant text-sm"> {translate("The full catalogue across every store. Admin changes go live immediately; partner edits arrive in Changes for approval.")} </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <a
            href={shopperHomeUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary"
            title={translate("Open the customer storefront in a new tab")}
          >
            <Icon name="open_in_new" /> {translate("Storefront")} </a>
          <button onClick={exportCsv} className="btn-secondary" title={translate("Download the current view as CSV")}>
            <Icon name="download" /> {translate("Export CSV")} </button>
          <button onClick={() => fileRef.current?.click()} disabled={busy} className="btn-secondary" title={translate("Create or update products from a CSV")}>
            <Icon name="upload" /> {translate("Import CSV")} </button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => importCsv(e.target.files?.[0])} />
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

      {actionOk && (
        <div className="card p-4 bg-tertiary-container/20 text-tertiary text-sm flex items-center gap-2">
          <Icon name="check_circle" className="text-[20px]" />
          <span>{actionOk}</span>
        </div>
      )}

      <div className="card p-3 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]" />
          <input
            className="input pl-10"
            placeholder={translate("Search name, category, description or ID")}
            value={filters.q}
            onChange={(e) => setFilter('q', e.target.value)}
          />
        </div>
        <select aria-label={translate("Store")} className="input w-auto min-h-[44px]" value={filters.vendor} onChange={(e) => setFilter('vendor', e.target.value)}>
          <option value="">{translate("All stores")}</option>
          <option value="direct">{translate("Yobou Direct")}</option>
          {vendors.map((v) => <option key={v.vendorId} value={v.vendorId}>{v.businessName}</option>)}
        </select>
        <select aria-label={translate("Status")} className="input w-auto min-h-[44px]" value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
          <option value="">{translate("Any status")}</option>
          <option value="LIVE">{translate("Live")}</option>
          <option value="DRAFT">{translate("Draft")}</option>
          <option value="HIDDEN">{translate("Hidden")}</option>
        </select>
        <select aria-label={translate("Stock")} className="input w-auto min-h-[44px]" value={filters.stock} onChange={(e) => setFilter('stock', e.target.value)}>
          <option value="">{translate("Any stock")}</option>
          <option value="low">{translate("Low (1–5)")}</option>
          <option value="out">{translate("Out of stock")}</option>
        </select>
        {filtered && (
          <button onClick={() => { setFilters(EMPTY_FILTERS); setSelected(new Set()); }} className="btn-secondary py-2 px-3">{translate("Clear")}</button>
        )}
        <PhotoSearchButton endpoint="/api/admin/products/search-image" onResult={setPhotoFilter} />
      </div>

      {photo && <PhotoFilterBanner photo={photo} count={products.length} onClear={() => setPhotoFilter(null)} />}

      {selected.size > 0 && (
        <div className="card p-3 flex flex-wrap items-center gap-2 border border-primary/30 sticky top-2 z-10">
          <span className="font-semibold text-sm mr-2">{selected.size} {translate("selected")}</span>
          {Object.entries(BULK_ACTIONS).map(([key, a]) => (
            <button
              key={key}
              onClick={() => setBulk({
                action: key,
                value: key === 'setStatus' ? 'HIDDEN'
                  : key === 'assignVendor' ? 'direct'
                    : key === 'setPlacement' ? { flag: 'showOnNewArrivals', on: true }
                      : key === 'setDepartment' ? { category: '', subcategory: '' }
                        : key === 'pin' ? { category: '', subcategory: '', on: true }
                          : '',
              })}
              className={`btn-secondary py-1.5 px-3 text-sm ${key === 'delete' ? 'text-error' : ''}`}
            >
              <Icon name={a.icon} className="text-[18px]" /> {translate(a.label)}
            </button>
          ))}
          <button onClick={() => setSelected(new Set())} className="ml-auto text-sm text-on-surface-variant hover:underline inline-flex items-center min-h-[44px] px-2">{translate("Clear selection")}</button>
        </div>
      )}

      <div className="text-label-md text-on-surface-variant">
        {loading && !data ? translate("Loading…") : translate('{count} product(s)', { count: products.length })}
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-label-md text-on-surface-variant">
            <tr>
              <th className="px-4 py-3 w-10">
                <input type="checkbox" checked={allChecked} onChange={toggleAll} aria-label={translate("Select all")} />
              </th>
              <th className="px-4 py-3">{translate("Product")}</th>
              <th className="px-4 py-3">{translate("Category")}</th>
              <th className="px-4 py-3">{translate("Price")}</th>
              <th className="px-4 py-3">{translate("Stock")}</th>
              <th className="px-4 py-3">{translate("Store")}</th>
              <th className="px-4 py-3">{translate("Status")}</th>
              <th className="px-4 py-3 text-right">{translate("Actions")}</th>
            </tr>
          </thead>
          <tbody>
            {loading && !data && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-on-surface-variant">
                  <Icon name="progress_activity" className="text-[24px] animate-spin inline-block" />
                  <span className="ml-2">{translate("Loading products…")}</span>
                </td>
              </tr>
            )}

            {!loading && products.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-on-surface-variant">
                  {photo ? translate("No products look like that photo.") : filtered ? translate("No products match these filters.") : translate("No products yet.")}
                </td>
              </tr>
            )}

            {products.map((p) => (
              <tr key={p.id} className={`border-t border-outline-variant/20 ${selected.has(p.id) ? 'bg-primary/5' : ''}`}>
                <td className="px-4 py-3">
                  <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggle(p.id)} aria-label={translate('Select {name}', { name: p.name })} />
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <img
                      src={productImage(p)}
                      alt=""
                      className="w-12 h-12 rounded-md object-cover bg-surface-low"
                      onError={(e) => { e.currentTarget.src = `${import.meta.env.BASE_URL}seed-images/placeholder.svg`; }}
                    />
                    <div className="min-w-0">
                      <div className="font-semibold line-clamp-1">{p.name}</div>
                      <div className="text-label-md text-on-surface-variant line-clamp-1">
                        {String(p.id || '').slice(-8).toUpperCase()}
                        {p.orderCount > 0 && translate(' · {count} sold', { count: p.orderCount })}
                        {p.variantCount > 0 && ` · ${translate('{count} variants', { count: p.variantCount })}`}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-on-surface-variant">
                  {p.category}{p.subcategory && <div className="text-label-sm">{p.subcategory}</div>}
                  <PlacementBadges product={p} />
                </td>
                <td className="px-4 py-3">
                  <div className="font-semibold">{formatPrice(p.priceCents || 0, 'XOF')}</div>
                  {p.compareAtPriceCents != null && (
                    <div className="text-label-md text-on-surface-variant line-through">{formatPrice(p.compareAtPriceCents , 'XOF')}</div>
                  )}
                </td>
                <td className={`px-4 py-3 ${p.stock === 0 ? 'text-error font-semibold' : p.stock <= 5 ? 'text-secondary font-semibold' : ''}`}>
                  <div className="tabular-nums">{p.stock}</div>
                  <div className="mt-1 h-1.5 w-16 rounded-full bg-surface-high overflow-hidden" aria-hidden="true"><div className={`h-full rounded-full ${p.stock === 0 ? 'bg-error' : p.stock <= 5 ? 'bg-secondary' : 'bg-tertiary'}`} style={{ width: `${Math.min(100, Math.max(4, (p.stock || 0) * 4))}%` }} /></div>
                </td>
                <td className="px-4 py-3 text-on-surface-variant">{p.vendor?.businessName || translate("Yobou Direct")}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-col gap-1 items-start">
                    <StatusBadge status={p.status} />
                    {p.pendingChanges?.length > 0 && (
                      <Link
                        to="/changes"
                        className="chip bg-secondary/20 text-secondary flex items-center gap-1"
                        title={translate("View pending change requests")}
                      >
                        <Icon name="pending_actions" className="text-[14px]" />
                        {p.pendingChanges.length} {translate("pending")} </Link>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex items-center justify-end gap-2">
                    <Link
                      to={`/products/${p.id}/edit`}
                      className="p-2 min-w-[44px] min-h-[44px] rounded-md hover:bg-surface-low text-on-surface-variant" aria-label={translate("Edit")}
                      title={translate("Edit")}
                    >
                      <Icon name="edit" className="text-[20px]" />
                    </Link>
                    <button
                      onClick={() => remove(p)}
                      className="p-2 min-w-[44px] min-h-[44px] rounded-md hover:bg-error/10 text-error" aria-label={translate("Delete")}
                      title={translate("Delete")}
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

      <BulkModal bulk={bulk} setBulk={setBulk} count={selected.size} vendors={vendors} busy={busy} onRun={runBulk} />

      <Modal
        open={Boolean(importResult)}
        onClose={() => setImportResult(null)}
        title={translate("Import finished")}
        footer={<button onClick={() => setImportResult(null)} className="btn-primary">{translate("Done")}</button>}
      >
        {importResult && (
          <div className="space-y-3 text-sm">
            <div className="text-on-surface-variant">{importResult.fileName}</div>
            <div className="flex gap-4">
              <div><span className="font-bold text-lg">{importResult.created}</span> {translate("created")}</div>
              <div><span className="font-bold text-lg">{importResult.updated}</span> {translate("updated")}</div>
              <div className={(importResult.errors || []).length ? 'text-error' : ''}>
                <span className="font-bold text-lg">{(importResult.errors || []).length}</span> {translate("errors")} </div>
            </div>
            {(importResult.errors || []).length > 0 && (
              <ul className="max-h-60 overflow-y-auto space-y-1 bg-error/5 rounded-md p-3">
                {(importResult.errors || []).map((e, i) => (
                  <li key={i}><span className="font-semibold">{translate("Line")} {e.line}:</span> {translate(e.message || 'Import failed.')}</li>
                ))}
              </ul>
            )}
            <p className="text-label-md text-on-surface-variant"> {translate("Tip: export first to get the exact columns. Rows with an")} <code>{translate("id")}</code> {translate("update that product; rows without one create a new product (name, category and priceCents required). Prices are whole FCFA; separate image URLs with")} <code>|</code>.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}

function BulkModal({ bulk, setBulk, count, vendors, busy, onRun }) {
  if (!bulk) return null;
  const meta = BULK_ACTIONS[bulk.action];
  const set = (value) => setBulk({ ...bulk, value });
  const needsValue = bulk.action !== 'delete';
  const needsCategory = bulk.action === 'setDepartment' || bulk.action === 'pin';
  const valid = (!needsCategory || Boolean(bulk.value?.category)) && (!needsValue || (bulk.value !== '' && bulk.value != null
    && (bulk.action !== 'adjustPrice' || (Number(bulk.value) >= -90 && Number(bulk.value) <= 500))
    && (bulk.action !== 'setStock' || Number(bulk.value) >= 0)));

  return (
    <Modal
      open
      onClose={() => setBulk(null)}
      title={`${translate(meta.label)} · ${translate('{count} product(s)', { count })}`}
      footer={(
        <>
          <button onClick={() => setBulk(null)} className="btn-secondary">{translate("Cancel")}</button>
          <button
            onClick={onRun}
            disabled={!valid || busy}
            className={`${bulk.action === 'delete' ? 'btn-danger' : 'btn-primary'} disabled:opacity-60`}
          >
            {busy ? translate("Working…") : translate("Apply")}
          </button>
        </>
      )}
    >
      <div className="space-y-3 text-sm">
        {bulk.action === 'setStatus' && (
          <select className="input" value={bulk.value} onChange={(e) => set(e.target.value)}>
            <option value="LIVE">{translate("Live — visible on the storefront")}</option>
            <option value="DRAFT">{translate("Draft")}</option>
            <option value="HIDDEN">{translate("Hidden")}</option>
          </select>
        )}
        {bulk.action === 'assignVendor' && (
          <>
            <select className="input" value={bulk.value} onChange={(e) => set(e.target.value)}>
              <option value="direct">{translate("Yobou Direct (admin-owned)")}</option>
              {vendors.map((v) => <option key={v.vendorId} value={v.vendorId}>{v.businessName}</option>)}
            </select>
            <p className="text-on-surface-variant">{translate("From now on the products appear only in that store's partner dashboard.")}</p>
          </>
        )}
        {bulk.action === 'setPlacement' && (
          <>
            <label className="block">
              <span className="label">{translate("Section")}</span>
              <select className="input" value={bulk.value.flag} onChange={(e) => set({ ...bulk.value, flag: e.target.value })}>
                {SURFACES.map((s) => <option key={s.key} value={s.key}>{translate(s.label)}</option>)}
              </select>
              <span className="block text-label-sm text-on-surface-variant mt-1">{translate(SURFACES.find((s) => s.key === bulk.value.flag)?.helper || '')}</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[[true, 'Add to section'], [false, 'Remove from section']].map(([on, label]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => set({ ...bulk.value, on })}
                  className={bulk.value.on === on ? 'btn-primary' : 'btn-secondary'}
                >
                  {translate(label)}
                </button>
              ))}
            </div>
            <p className="text-on-surface-variant">{translate("Applies immediately on the storefront.")}</p>
          </>
        )}
        {(bulk.action === 'setDepartment' || bulk.action === 'pin') && (
          <DepartmentPicker value={bulk.value} onChange={set} allowWhole />
        )}
        {bulk.action === 'setDepartment' && (
          <p className="text-on-surface-variant">{translate("Sets each product’s main category page. Pinned pages are kept.")}</p>
        )}
        {bulk.action === 'pin' && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {[[true, 'Pin to this page'], [false, 'Unpin from category']].map(([on, label]) => (
                <button key={label} type="button" onClick={() => set({ ...bulk.value, on })} className={bulk.value.on === on ? 'btn-primary' : 'btn-secondary'}>
                  {label}
                </button>
              ))}
            </div>
            <p className="text-on-surface-variant">{translate("Pinned products also appear on that category or department page. Up to 10 pins per product; existing pins are kept.")}</p>
          </>
        )}
        {bulk.action === 'adjustPrice' && (
          <>
            <input className="input" type="number" min={-90} max={500} step="0.5" placeholder={translate("e.g. -10 for 10% off")} value={bulk.value} onChange={(e) => set(e.target.value)} />
            <p className="text-on-surface-variant">{translate("Negative lowers prices, positive raises them. Deals whose list price is no longer higher are removed.")}</p>
          </>
        )}
        {bulk.action === 'setStock' && (
          <>
            <input className="input" type="number" min={0} step="1" value={bulk.value} onChange={(e) => set(e.target.value)} />
            <p className="text-on-surface-variant">{translate("Products with colour/size variants are skipped — edit their stock per variant.")}</p>
          </>
        )}
        {bulk.action === 'delete' && (
          <p> {translate("Permanently delete the selected products? Products that already appear in customer orders will be")} <strong> {translate("hidden")}</strong> {translate("instead, so order history stays intact.")} </p>
        )}
      </div>
    </Modal>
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
        <span key={pin.name} title={translate('Pinned to {name}', { name: pinLabel(pin) })} className="inline-flex items-center gap-0.5 rounded-full bg-secondary/20 text-on-secondary px-1.5 py-0.5 text-[10px] font-semibold">
          <Icon name="push_pin" className="text-[11px]" />{pinLabel(pin)}
        </span>
      ))}
      {hiddenDefaults.length > 0 && (
        <span title={hiddenDefaults.map((s) => translate(s.label)).join(', ')} className="inline-flex items-center gap-0.5 rounded-full bg-surface-high text-on-surface-variant px-1.5 py-0.5 text-[10px] font-semibold">
          <Icon name="visibility_off" className="text-[11px]" />{translate("Not on:")} {hiddenDefaults.map((s) => translate(s.short)).join(', ')}
        </span>
      )}
    </div>
  );
}

// Category + optional department chooser for the bulk tool.
function DepartmentPicker({ value, onChange, allowWhole }) {
  const { data } = useApi('/api/categories');
  const cats = (data?.categories || []).filter((c) => c.isActive !== false && c.source !== 'live');
  const subs = (cats.find((c) => c.name === value.category)?.subcategories || []).filter((s) => s.isActive !== false);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <label className="block">
        <span className="label">{translate("Category")}</span>
        <select className="input" value={value.category} onChange={(e) => onChange({ ...value, category: e.target.value, subcategory: '' })}>
          <option value="">{translate("Choose…")}</option>
          {cats.map((c) => <option key={c.id || c.name} value={c.name}>{c.name}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="label">{translate("Department")}</span>
        <select className="input" value={value.subcategory} onChange={(e) => onChange({ ...value, subcategory: e.target.value })} disabled={!value.category || subs.length === 0}>
          <option value="">{allowWhole ? translate("Whole category") : translate("None")}</option>
          {subs.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
        </select>
      </label>
    </div>
  );
}
