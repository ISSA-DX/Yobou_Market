// ProductNew — the admin product-create/edit page.
//
// Two columns on lg+:
//   - Left (3/5): ProductFormFields with named, accessible sections.
//   - Right (2/5): a sticky preview aside + publish panel.
//
// Behaviour:
//   - Inline field-level validation (errors map keyed by field name).
//   - localStorage draft autosave (useFormDraft). On mount, if a draft
//     exists we offer to restore it instead of overwriting.
//   - Cancel-with-confirmation when the form is dirty (DirtyGuardModal).
//   - Status select lets the admin save as DRAFT without leaving the
//     page, separate from the prominent "Publish product" CTA.
//   - After a successful save, instead of a blank redirect, we render
//     ProductPublishedSuccess: a two-step confirmation with a deep link
//     to the storefront and an optional "Notify partners" step.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { api } from '../../api';
import Icon from '../../components/Icon';
import ProductFormFields from '../../components/ProductFormFields';
import ProductPreviewCard from '../../components/ProductPreviewCard';
import ProductPublishedSuccess from '../../components/ProductPublishedSuccess';
import DirtyGuardModal from '../../components/DirtyGuardModal';
import { useApi, RetryError } from '../../useApi.jsx';
import { useFormDraft } from '../../lib/useFormDraft';
import { changedFields } from '../../lib/changedFields';
import { t as translate, getLocale } from '../../i18n/core';

const EMPTY_FORM = {
  name: '',
  description: '',
  category: '',
  subcategory: '',
  priceCents: 0,
  compareAtPriceCents: null,
  stock: 0,
  imageUrls: [],
  productKind: 'STANDARD',
  audience: '', // '' = unspecified (non-clothing); clothing defaults set on kind pick
  gender: '',
  variants: [],
  status: 'LIVE',
  showOnHome: true,
  showOnDeals: true,
  showOnFlashDeals: false,
  showOnSearch: true,
  showOnRecentDeals: false,
  showOnNewArrivals: true,
  showOnCategorySpotlight: false,
  showOnBestSellers: false,
  // Deal window + home pinning (Accueil & sections). Null = no limit /
  // automatic order. Sent with every save so all shopper sections update.
  dealStartsAt: null,
  dealEndsAt: null,
  homePinOrder: null,
  // Additional category pin targets. Empty by default; the primary
  // `category` is the product's main page. Server-side normalize
  // (trim / dedupe / cap 10 / cap 80 chars) happens on save.
  extraCategories: [],
};

const DRAFT_KEY = 'yobou-admin-product-draft';

function sumVariantStock(variants = []) {
  return variants.reduce((sum, variant) => sum + (Number(variant?.stock) || 0), 0);
}

const PRODUCT_KINDS = ['STANDARD', 'READY_MADE', 'FABRIC'];
const VARIANT_QUALITIES = ['standard', 'medium', 'premium'];
const AUDIENCES = ['', 'adult', 'teenager', 'children'];
const GENDERS = ['', 'male', 'female', 'unisex'];

// API → form state: unset material/quality/sku become '' for the inputs,
// empty variant price stays null (= use the product price).
function variantFromApi(v) {
  return {
    id: v?.id,
    color: v?.color || '',
    size: v?.size || '',
    material: v?.material || '',
    quality: v?.quality || '',
    priceCents: v?.priceCents ?? null,
    stock: v?.stock ?? 0,
    active: v?.active !== false,
    sku: v?.sku || '',
    imageUrls: Array.isArray(v?.imageUrls) ? v.imageUrls : [],
  };
}

// Form state → save payload (backend contract):
// { color, size, material, quality, priceCents|null, stock, active,
//   sku, imageUrls } — material/quality '' = unset, sku '' → null,
//   price stays whole FCFA (null = product price).
function normalizeVariant(v) {
  return {
    ...(v?.id ? { id: v.id } : {}),
    color: String(v?.color || '').trim(),
    size: String(v?.size || '').trim(),
    material: String(v?.material || '').trim(),
    quality: VARIANT_QUALITIES.includes(v?.quality) ? v.quality : '',
    priceCents: v?.priceCents == null || v?.priceCents === ''
      ? null
      : Math.max(0, Math.round(Number(v.priceCents) || 0)),
    stock: Math.max(0, parseInt(v?.stock, 10) || 0),
    active: v?.active !== false,
    sku: String(v?.sku || '').trim() || null,
    imageUrls: Array.isArray(v?.imageUrls) ? v.imageUrls : [],
  };
}

function validate(form) {
  const errors = {};
  if (!form.name.trim()) errors.name = translate('Product name is required.');
  if (!form.category || !form.category.trim()) errors.category = translate('Pick a category — or create a new one.');
  if (form.priceCents < 0) errors.priceCents = translate('Price must be zero or more.');
  if (form.compareAtPriceCents != null && form.compareAtPriceCents < 0) {
    errors.compareAtPriceCents = translate('Compare-at price must be zero or more.');
  } else if (form.compareAtPriceCents != null && form.compareAtPriceCents <= form.priceCents) {
    errors.compareAtPriceCents = translate('Compare-at price must be higher than the price to be a real deal.');
  }
  if (form.productKind && !PRODUCT_KINDS.includes(form.productKind)) {
    errors.productKind = translate('Pick a product type: standard, ready-to-wear or fabric.');
  }
  if (form.audience && !AUDIENCES.includes(form.audience)) {
    errors.audience = translate('Pick an audience: adult, teenager or children.');
  }
  if (form.gender && !GENDERS.includes(form.gender)) {
    errors.gender = translate('Pick a gender: male, female or unisex.');
  }
  const variants = Array.isArray(form.variants) ? form.variants : [];
  if (variants.length > 0) {
    const rowErrors = [];
    const seen = new Set();
    let hasDuplicate = false;
    variants.forEach((variant, index) => {
      const color = String(variant?.color || '').trim();
      const size = String(variant?.size || '').trim();
      const stock = Number(variant?.stock);
      if (!color || !size) rowErrors[index] = true;
      if (!Number.isInteger(stock) || stock < 0) rowErrors[index] = true;
      if (variant?.priceCents != null
          && (!Number.isInteger(Number(variant.priceCents)) || Number(variant.priceCents) < 0)) {
        rowErrors[index] = true;
      }
      if (color.length > 40 || size.length > 40
          || String(variant?.material || '').trim().length > 60
          || String(variant?.sku || '').trim().length > 64) {
        rowErrors[index] = true;
      }
      if (variant?.quality && !VARIANT_QUALITIES.includes(variant.quality)) {
        rowErrors[index] = true;
      }
      const key = [color, size, String(variant?.material || '').trim(),
        String(variant?.quality || '')].join('|').toLowerCase();
      if (color && size && seen.has(key)) {
        rowErrors[index] = true;
        hasDuplicate = true;
      }
      seen.add(key);
    });
    if (variants.length > 200) {
      errors.variants = translate('Too many variants: {max} maximum per product.', { max: 200 });
      errors.rows = rowErrors;
    } else if (rowErrors.some(Boolean)) {
      errors.variants = hasDuplicate
        ? translate('Duplicate variants: each color / size / material / quality combination can appear only once.')
        : translate('Each variant needs a color, size, and non-negative stock; variant price must be empty or zero or more, and quality must be standard, medium or premium.');
      errors.rows = rowErrors;
    }
  }
  if (form.dealStartsAt && form.dealEndsAt
      && new Date(form.dealEndsAt).getTime() <= new Date(form.dealStartsAt).getTime()) {
    errors.dealEndsAt = translate("Deal end must be after the deal start.");
  }
  if (form.homePinOrder != null && form.homePinOrder !== ''
      && (!Number.isInteger(Number(form.homePinOrder)) || Number(form.homePinOrder) < 0)) {
    errors.homePinOrder = translate("Home pin order must be a whole number, zero or more.");
  }
  const stockVal = Number(form.stock);
  if (!Number.isInteger(stockVal) || stockVal < 0) {
    errors.stock = translate('Stock must be a whole number, zero or more.');
  }
  return errors;
}

export default function ProductNew() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);

  const productApi = useApi(isEdit ? `/api/products/${id}` : null, { skip: !isEdit });
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [savedAt, setSavedAt] = useState(null);
  const [errors, setErrors] = useState({});
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const pendingNavRef = useRef(null);
  const initialFormRef = useRef(null);

  // Separate draft per product so an edit draft never restores into a
  // different product (or a new one).
  const { pendingDraft, restoreDraft, dismissDraft, clearDraft } = useFormDraft(
    isEdit ? `${DRAFT_KEY}:${id}` : DRAFT_KEY, form,
  );
  const dirty = useMemo(() => {
    const baseline = initialFormRef.current || JSON.stringify(EMPTY_FORM);
    return JSON.stringify(form) !== baseline;
  }, [form]);
  // After a successful save we render the success page instead of the
  // form. Stash the saved product so ProductPublishedSuccess can show
  // the deep link + recipient picker without a refetch.
  const [publishedProduct, setPublishedProduct] = useState(null);
  const [publishedAction, setPublishedAction] = useState(null);

  // Seed form from server response (edit mode) and snapshot the
  // initial value so dirty-tracking has a stable baseline.
  useEffect(() => {
    if (productApi.data?.product) {
      const p = productApi.data.product;
      const next = {
        name: p.name || '',
        description: p.description || '',
        category: p.category || '',
        subcategory: p.subcategory || '',
        priceCents: Number(p.priceCents) || 0,
        compareAtPriceCents: p.compareAtPriceCents ?? null,
        stock: Number(p.stock) || 0,
        imageUrls: Array.isArray(p.imageUrls) ? p.imageUrls : [],
        status: p.status || 'LIVE',
        productKind: PRODUCT_KINDS.includes(p.productKind) ? p.productKind : 'STANDARD',
        audience: AUDIENCES.includes(p.audience) ? p.audience : '',
        gender: GENDERS.includes(p.gender) ? p.gender : '',
        variants: Array.isArray(p.variants) ? p.variants.map(variantFromApi) : [],
        // Placement flags — fall through to schema defaults if the
        // product was created before the migration that added the
        // columns (defensive; the migration backfills them, but a
        // stale read could still be missing).
        showOnHome: p.showOnHome !== undefined ? p.showOnHome : true,
        showOnDeals: p.showOnDeals !== undefined ? p.showOnDeals : true,
        showOnFlashDeals: p.showOnFlashDeals !== undefined ? p.showOnFlashDeals : false,
        showOnSearch: p.showOnSearch !== undefined ? p.showOnSearch : true,
        showOnRecentDeals: p.showOnRecentDeals !== undefined ? p.showOnRecentDeals : false,
        showOnNewArrivals: p.showOnNewArrivals !== undefined ? p.showOnNewArrivals : true,
        showOnCategorySpotlight: Boolean(p.showOnCategorySpotlight),
        showOnBestSellers: Boolean(p.showOnBestSellers),
        dealStartsAt: p.dealStartsAt || null,
        dealEndsAt: p.dealEndsAt || null,
        homePinOrder: p.homePinOrder ?? null,
        // extraCategories arrives as [{id, name, subcategory}] category pins.
        // for the form / submit payload.
        extraCategories: Array.isArray(p.extraCategories)
          ? p.extraCategories.map((e) => (typeof e === 'string' ? { name: e, subcategory: null } : { name: e.name, subcategory: e.subcategory || null }))
          : [],
      };
      setForm(next);
      initialFormRef.current = JSON.stringify(next);
    }
  }, [productApi.data]);

  function update(k, v) {
    setForm((f) => {
      const next = { ...f, [k]: v };
      if (k === 'variants' && Array.isArray(v) && v.length > 0) {
        next.stock = sumVariantStock(v);
      }
      return next;
    });
    setErrors((prev) => ({ ...prev, [k]: undefined }));
  }

  async function submit({ statusOverride } = {}) {
    const next = statusOverride ? { ...form, status: statusOverride } : form;
    const normalize = (next) => ({
      ...next,
      stock: Array.isArray(next.variants) && next.variants.length > 0 ? sumVariantStock(next.variants) : Number(next.stock) || 0,
      compareAtPriceCents: next.compareAtPriceCents ?? null,
      productKind: PRODUCT_KINDS.includes(next.productKind) ? next.productKind : 'STANDARD',
      audience: next.productKind === 'STANDARD' ? '' : (AUDIENCES.includes(next.audience) && next.audience ? next.audience : 'adult'),
      gender: next.productKind === 'STANDARD' ? '' : (GENDERS.includes(next.gender) && next.gender ? next.gender : 'unisex'),
      variants: Array.isArray(next.variants) ? next.variants.map(normalizeVariant) : [],
      extraCategories: Array.isArray(next.extraCategories) ? next.extraCategories : [],
      showOnHome: Boolean(next.showOnHome),
      showOnDeals: Boolean(next.showOnDeals),
      showOnFlashDeals: Boolean(next.showOnFlashDeals),
      showOnSearch: Boolean(next.showOnSearch),
      showOnRecentDeals: Boolean(next.showOnRecentDeals),
      showOnNewArrivals: Boolean(next.showOnNewArrivals),
      showOnCategorySpotlight: Boolean(next.showOnCategorySpotlight),
      showOnBestSellers: Boolean(next.showOnBestSellers),
      dealStartsAt: next.dealStartsAt || null,
      dealEndsAt: next.dealEndsAt || null,
      homePinOrder: next.homePinOrder === '' || next.homePinOrder == null
        ? null : Math.max(0, Math.trunc(Number(next.homePinOrder) || 0)),
    });
    const normalized = normalize(next);
    const fieldErrors = validate(normalized);
    if (Object.keys(fieldErrors).length) {
      setErrors(fieldErrors);
      setErr(translate("Please fix the highlighted fields before publishing."));
      // Move focus to the first invalid field. For variants, scroll to
      // the variants accordion and focus the first invalid row's color
      // input — otherwise the user has no idea which row is broken. The
      // VariantsAccordion also auto-expands itself when it sees errors.
      const first = Object.keys(fieldErrors)[0];
      if (first === 'variants') {
        document.querySelector('[aria-labelledby="pf-variants-accordion"]')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const rowIdx = (fieldErrors.rows || []).findIndex(Boolean);
        const input = rowIdx >= 0
          ? document.querySelector(`input[aria-label="${translate('Variant {number} color', { number: rowIdx + 1 })}"]`)
          : null;
        input?.focus?.();
      } else {
        const el = document.getElementById(`pf-${first}`);
        el?.focus?.();
        el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      }
      return;
    }
    setErrors({});
    setBusy(true);
    setErr('');
    try {
      const result = isEdit
        ? await api(`/api/products/${id}`, {
          method: 'PATCH',
          body: changedFields(normalize({ ...EMPTY_FORM, ...JSON.parse(initialFormRef.current || '{}') }), normalized),
        })
        : await api('/api/products/admin', { method: 'POST', body: normalized });
      const saved = result?.product || { ...normalized, id, name: normalized.name };
      clearDraft();
      setSavedAt(new Date());
      setPublishedProduct(saved);
      setPublishedAction(isEdit ? 'update' : 'create');
    } catch (e) {
      setErr(translate('Could not save product.'));
    } finally {
      setBusy(false);
    }
  }

  // Browser-level guard against accidental tab close / refresh while
  // dirty. We only attach the handler when dirty is true so we don't
  // pester the user when nothing has changed.
  useEffect(() => {
    if (!dirty) return undefined;
    function onBeforeUnload(e) {
      e.preventDefault();
      e.returnValue = '';
      return '';
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  function handleCancel() {
    if (!dirty) {
      navigate('/products');
      return;
    }
    setConfirmDiscard(true);
  }

  function confirmDiscardAndLeave() {
    setConfirmDiscard(false);
    clearDraft();
    navigate('/products');
  }

  if (isEdit && productApi.error && !productApi.data) {
    return <RetryError message="Couldn't load product." onRetry={productApi.refetch} />;
  }

  // After a successful save we hide the form and render the success
  // page. The user is in control: they can navigate away (top nav still
  // works) or stay to notify partners.
  if (publishedProduct) {
    return <ProductPublishedSuccess product={publishedProduct} action={publishedAction} />;
  }

  return (
    <div className="space-y-5 max-w-[1500px]">
      {/* ───── Header ───── */}
      <div className="flex items-start sm:items-center justify-between gap-3 flex-col sm:flex-row">
        <div>
          <div className="flex items-center gap-2 text-label-md text-on-surface-variant mb-1">
            <Link to="/products" className="hover:text-primary">{translate("Products")}</Link>
            <Icon name="chevron_right" className="text-[16px]" />
            <span>{isEdit ? translate("Edit") : translate("New")}</span>
          </div>
          <h1 className="text-headline-lg font-bold">
            {isEdit ? translate("Edit product") : translate("Add a new product")}
          </h1>
          <p className="text-on-surface-variant text-sm">
            {isEdit
              ? translate("Update the product details. Changes appear on the storefront immediately.")
              : translate("List a product on the Yobou storefront. The cover image is what shoppers see first.")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handleCancel} className="btn-secondary">{translate("Cancel")}</button>
          {form.status !== 'LIVE' && (
            <button
              onClick={() => submit({ statusOverride: 'DRAFT' })}
              disabled={busy}
              className="btn-secondary"
            >
              {busy && <Icon name="progress_activity" className="text-[18px] animate-spin" />} {translate("Save as draft")} </button>
          )}
          <button
            onClick={() => submit({ statusOverride: 'LIVE' })}
            disabled={busy}
            className="btn-primary"
          >
            {busy && <Icon name="progress_activity" className="text-[18px] animate-spin" />}
            <Icon name="publish" className="text-[18px]" />
            {isEdit ? translate("Save changes") : translate("Publish product")}
          </button>
        </div>
      </div>

      {/* ───── Top-level errors ───── */}
      {err && (
        <div role="alert" aria-live="polite" className="card p-4 bg-error/10 text-error text-sm flex items-start gap-2">
          <Icon name="error" className="text-[20px] shrink-0" />
          <span>{err}</span>
        </div>
      )}

      {/* ───── Draft restore prompt ───── */}
      {pendingDraft && (
        <div className="card p-4 bg-secondary/10 text-on-surface flex items-start gap-3">
          <Icon name="history" className="text-[22px] shrink-0 text-secondary" />
          <div className="flex-1 text-sm">
            <div className="font-semibold">{translate("Restore unsaved draft?")}</div>
            <div className="text-on-surface-variant mt-1"> {translate("You started filling in a product earlier. Your draft is")} {timeAgo(pendingDraft.savedAt)}.
            </div>
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                className="btn-primary py-1 px-3 text-sm"
                onClick={() => {
                  const draft = restoreDraft();
                  if (draft) setForm({ ...EMPTY_FORM, ...draft });
                }}
              > {translate("Restore draft")} </button>
              <button
                type="button"
                className="btn-secondary py-1 px-3 text-sm"
                onClick={dismissDraft}
              > {translate("Discard draft")} </button>
            </div>
          </div>
        </div>
      )}

      {/* ───── Main two-column layout ───── */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-5 items-start">
        <div className="xl:col-span-3 card p-5">
          <ProductFormFields form={form} update={update} errors={errors} />
        </div>

        <aside className="xl:col-span-2 space-y-4 xl:sticky xl:top-28 xl:self-start">
          <div className="card p-4">
            <div className="text-label-md text-on-surface-variant mb-2">{translate("Live preview")}</div>
            <ProductPreviewCard form={form} />
            <p className="text-label-sm text-on-surface-variant mt-3"> {translate("This is what shoppers will see in the catalog grid. Updates as you type.")} </p>
          </div>


          <div className="card p-4">
            <div className="font-bold mb-1">{translate("Publication checklist")}</div>
            {[
              [Boolean(form.name?.trim()), translate("Product name")],
              [Boolean(form.category), translate("Category")],
              [form.priceCents > 0, translate("Price (FCFA)")],
              [(form.imageUrls || []).length > 0, translate("Cover photo")],
              [form.productKind === 'STANDARD' || (form.variants || []).length > 0, translate("Variants (clothing / fabric)")],
            ].map(([ok, label]) => (
              <div key={label} className="pf-check">
                <Icon name={ok ? 'check_circle' : 'radio_button_unchecked'} className={`text-[20px] ${ok ? 'text-tertiary' : 'text-on-surface-variant'}`} />
                <span>{label}</span>
              </div>
            ))}
            <p className="text-label-sm text-on-surface-variant mt-2">{translate("Cash on delivery only")} · {translate("Delivery fee to be confirmed")}</p>
          </div>
          <div className="card p-4 space-y-3">
            <div>
              <label htmlFor="pf-status" className="text-label-md text-on-surface-variant">{translate("Visibility")}</label>
              <select
                id="pf-status"
                value={form.status}
                onChange={(e) => update('status', e.target.value)}
                className="input mt-1 w-full"
              >
                <option value="LIVE">{translate("Live — visible to customers")}</option>
                <option value="DRAFT">{translate("Draft — hidden, still editing")}</option>
                <option value="HIDDEN">{translate("Hidden — not for sale")}</option>
              </select>
            </div>

            <div className="text-label-md text-on-surface-variant pt-2 border-t border-outline-variant/30 space-y-1">
              <div>
                {isEdit ? (
                  <>{translate("Editing product")} <strong>#{String(id || '').slice(-6)}</strong>.</>
                ) : (
                  <>{translate("Selling as")} <strong>{translate("Yobou Direct")}</strong>.</>
                )}
              </div>
              {savedAt && (
                <div className="flex items-center gap-1 text-tertiary">
                  <Icon name="check_circle" className="text-[14px]" /> {translate("Saved")} {savedAt.toLocaleTimeString(getLocale())}
                </div>
              )}
              <div className="text-label-sm pt-1"> {translate("Your draft auto-saves every 1.5 seconds while you edit.")} </div>
            </div>
          </div>
        </aside>
      </div>

      <DirtyGuardModal
        open={confirmDiscard}
        onKeep={() => setConfirmDiscard(false)}
        onDiscard={confirmDiscardAndLeave}
      />
    </div>
  );
}

function timeAgo(ts) {
  const s = Math.max(1, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return translate('{count} seconds ago', { count: s });
  const m = Math.round(s / 60);
  if (m < 60) return translate('{count} minutes ago', { count: m });
  const h = Math.round(m / 60);
  return translate('{count} hours ago', { count: h });
}