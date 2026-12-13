import { useRef, useState } from 'react';
import { apiForm } from '../api';
import CategoryPicker from './CategoryPicker';
import SubcategoryPicker from './SubcategoryPicker';
import VariantsAccordion from './VariantsAccordion';
import Icon from './Icon';
import PlacementSection from './PlacementSection';
import { shrinkPhoto } from '../lib/photo';
import { t as translate } from '../i18n/core';


// Product kind (backend: product.productKind). READY_MADE = finished
// traditional clothing, FABRIC = tissu sold by the metre/coupon; both
// unlock the material/quality/format presets in VariantsEditor.
const PRODUCT_KINDS = [
  {
    value: 'STANDARD',
    icon: 'inventory_2',
    labelKey: 'Standard product',
    descKey: 'Any other product, with optional color/size variants.',
  },
  {
    value: 'READY_MADE',
    icon: 'checkroom',
    labelKey: 'Ready-to-wear',
    descKey: 'Finished clothing: sizes, materials and quality levels.',
  },
  {
    value: 'FABRIC',
    icon: 'texture',
    labelKey: 'Fabric by the metre / coupon',
    descKey: 'Bazin, wax and other fabrics sold by length or coupon.',
  },
];

// Demographics (backend: product.audience / product.gender). Shown for
// clothing/fabric kinds; values are the backend enums, labels via i18n
// (FR: Adulte/Adolescent/Enfant, Homme/Femme/Unisexe).
const AUDIENCES = [
  { value: 'adult', labelKey: 'Adult' },
  { value: 'teenager', labelKey: 'Teenager' },
  { value: 'children', labelKey: 'Children' },
];
const GENDERS = [
  { value: 'male', labelKey: 'Male' },
  { value: 'female', labelKey: 'Female' },
  { value: 'unisex', labelKey: 'Unisex' },
];

function OptionChips({ label, options, value, onChange, error }) {
  return (
    <fieldset>
      <legend className="text-label-md text-on-surface-variant">{label}</legend>
      <div className="flex flex-wrap gap-1.5 mt-1" role="group" aria-label={label}>
        {options.map((opt) => {
          const selected = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(opt.value)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 min-h-[44px] text-label-md transition-colors ${
                selected
                  ? 'bg-primary text-white border-primary'
                  : 'bg-surface-low text-on-surface border-outline-variant/50 hover:border-primary/60'
              }`}
            >
              {selected && <Icon name="check" className="text-[16px]" />}
              {translate(opt.labelKey)}
            </button>
          );
        })}
      </div>
      {error && <div role="alert" className="text-error text-sm mt-1">{translate(error)}</div>}
    </fieldset>
  );
}

export default function ProductFormFields({ form, update, errors = {} }) {
  const fileRef = useRef(null);
  const cameraRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [uploadErr, setUploadErr] = useState('');
  const [dragging, setDragging] = useState(false);

  async function uploadFile(file) {
    const body = new FormData();
    body.append('image', file);
    const { url } = await apiForm('/api/products/upload', { body });
    return url;
  }

  async function handleFiles(files, { fromCamera = false } = {}) {
    let images = Array.from(files).filter((f) => f.type.startsWith('image/'));
    // Camera shots can exceed the 5 MB upload limit; shrink them first.
    if (fromCamera) images = await Promise.all(images.map((f) => shrinkPhoto(f, 2048)));
    if (!images.length) {
      setUploadErr(translate('Only image files (PNG, JPG, WEBP) are supported.'));
      return;
    }
    setUploading(true);
    setUploadErr('');
    try {
      const settled = await Promise.allSettled(images.map(uploadFile));
      const urls = settled.filter((r) => r.status === 'fulfilled' && r.value).map((r) => r.value);
      if (urls.length) update('imageUrls', [...(form.imageUrls || []), ...urls]);
      if (urls.length < images.length) setUploadErr(translate('Could not upload image(s).'));
    } catch (e) {
      setUploadErr(e?.data?.message ? translate(e.data.message) : translate('Could not upload image(s).'));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
      if (cameraRef.current) cameraRef.current.value = '';
    }
  }

  function removeImage(i) {
    const arr = [...(form.imageUrls || [])];
    arr.splice(i, 1);
    update('imageUrls', arr);
  }

  function moveImage(i, dir) {
    const arr = [...(form.imageUrls || [])];
    const j = i + dir;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    update('imageUrls', arr);
  }

  function setAsCover(i) {
    if (i === 0) return;
    const arr = [...(form.imageUrls || [])];
    const [picked] = arr.splice(i, 1);
    arr.unshift(picked);
    update('imageUrls', arr);
  }

  function onDrop(e) {
    e.preventDefault();
    setDragging(false);
    handleFiles(e.dataTransfer.files);
  }

  const imgs = form.imageUrls || [];
  const FALLBACK = `${import.meta.env.BASE_URL || '/'}seed-images/placeholder.svg`;
  const onImgError = (e) => { e.currentTarget.src = FALLBACK; };

  return (
    <div className="space-y-6">
      {/* ───── Identity ───── */}
      <section aria-labelledby="pf-identity" className="space-y-3">
        <div>
          <h3 id="pf-identity" className="font-bold text-base">{translate("Identity")}</h3>
          <p className="text-label-md text-on-surface-variant">{translate("How shoppers find and recognise your product.")}</p>
        </div>

        <div>
          <label htmlFor="pf-name" className="text-label-md text-on-surface-variant"> {translate("Product name")} <span aria-hidden="true" className="text-error">*</span>
          </label>
          <input
            id="pf-name"
            className="input mt-1"
            value={form.name}
            onChange={(e) => update('name', e.target.value)}
            placeholder={translate("e.g. Wireless Earbuds Pro")}
            aria-required="true"
            aria-invalid={Boolean(errors.name) || undefined}
            aria-describedby={errors.name ? 'pf-name-err' : 'pf-name-help'}
            required
          />
          {errors.name ? (
            <div id="pf-name-err" role="alert" className="text-error text-sm mt-1">{translate(errors.name)}</div>
          ) : (
            <div id="pf-name-help" className="text-label-sm text-on-surface-variant mt-1"> {translate("Use the brand name shoppers search for.")} </div>
          )}
        </div>

        <fieldset>
          <legend className="text-label-md text-on-surface-variant">{translate('Product type')}</legend>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-1" role="group" aria-label={translate('Product type')}>
            {PRODUCT_KINDS.map((kind) => {
              const selected = (form.productKind || 'STANDARD') === kind.value;
              return (
                <button
                  key={kind.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    update('productKind', kind.value);
                    if (kind.value !== 'STANDARD') {
                      if (!form.audience) update('audience', 'adult');
                      if (!form.gender) update('gender', 'unisex');
                    }
                  }}
                  className={`rounded-md border p-3 text-left min-h-[44px] transition-colors ${
                    selected
                      ? 'border-primary bg-primary/5 ring-1 ring-primary'
                      : 'border-outline-variant/50 bg-white hover:border-primary/60'
                  }`}
                >
                  <span className="flex items-center gap-2 font-semibold text-sm">
                    <Icon name={kind.icon} className="text-[20px] text-primary" />
                    {translate(kind.labelKey)}
                    {selected && <Icon name="check_circle" className="text-[18px] text-primary ml-auto" />}
                  </span>
                  <span className="block text-label-sm text-on-surface-variant mt-1">
                    {translate(kind.descKey)}
                  </span>
                </button>
              );
            })}
          </div>
          {errors.productKind ? (
            <div role="alert" className="text-error text-sm mt-1">{translate(errors.productKind)}</div>
          ) : (
            <div className="text-label-sm text-on-surface-variant mt-1">
              {translate('For clothing and fabric, use the Variants section below to add colors, sizes, materials, qualities and prices.')}
            </div>
          )}
        </fieldset>

        {(form.productKind === 'READY_MADE' || form.productKind === 'FABRIC') && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <OptionChips
              label={translate('Audience')}
              options={AUDIENCES}
              value={form.audience || 'adult'}
              onChange={(v) => update('audience', v)}
              error={errors.audience}
            />
            <OptionChips
              label={translate('Gender')}
              options={GENDERS}
              value={form.gender || 'unisex'}
              onChange={(v) => update('gender', v)}
              error={errors.gender}
            />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="pf-category" className="text-label-md text-on-surface-variant"> {translate("Category")} <span aria-hidden="true" className="text-error">*</span>
            </label>
            <CategoryPicker
              id="pf-category"
              value={form.category}
              onChange={(v) => {
                // Subcategories belong to one category — clear on switch.
                if (v !== form.category) update('subcategory', '');
                update('category', v);
              }}
              error={errors.category}
            />
            {errors.category && (
              <div role="alert" className="text-error text-sm mt-1">{translate(errors.category)}</div>
            )}
          </div>
          <div>
            <label htmlFor="pf-subcategory" className="text-label-md text-on-surface-variant"> {translate("Subcategory")} </label>
            <SubcategoryPicker
              id="pf-subcategory"
              category={form.category}
              value={form.subcategory}
              onChange={(v) => update('subcategory', v)}
              error={errors.subcategory}
            />
          </div>
          <div>
            <label htmlFor="pf-stock" className="text-label-md text-on-surface-variant"> {translate("Stock")} <span aria-hidden="true" className="text-error">*</span>
            </label>
            <input
              id="pf-stock"
              type="number"
              min="0"
              // Once the product has variants, Product.stock is the
              // sum-of-variants — the legacy single field is derived
              // and read-only so the user can't type a contradictory
              // number. The variants matrix is the only source of truth.
              readOnly={Array.isArray(form.variants) && form.variants.length > 0}
              className="input mt-1"
              value={form.stock}
              onChange={(e) => update('stock', Math.max(0, Number(e.target.value) || 0))}
              aria-required="true"
              aria-invalid={Boolean(errors.stock) || undefined}
              aria-describedby="pf-stock-help"
              required
            />
            {errors.stock && <div role="alert" className="text-error text-sm mt-1">{translate(errors.stock)}</div>}
            <div id="pf-stock-help" className="text-label-sm text-on-surface-variant mt-1">
              {Array.isArray(form.variants) && form.variants.length > 0
                ? translate("Auto-calculated as the sum of variant stocks. Edit per-row stock below.")
                : translate("Units available. Set to 0 to mark “Out of stock”.")}
            </div>
          </div>
        </div>

        {/* Variants live in the Identity card, collapsed by default, so
            the optional feature is visible without scrolling past the
            rest of the form. */}
        <VariantsAccordion form={form} update={update} errors={errors} />
      </section>

      {/* ───── Pricing ───── */}
      <section aria-labelledby="pf-pricing" className="space-y-3 pt-3 border-t border-outline-variant/30">
        <div>
          <h3 id="pf-pricing" className="font-bold text-base">{translate("Pricing")}</h3>
          <p className="text-label-md text-on-surface-variant">{translate("What shoppers pay at checkout.")}</p>
        </div>
        <div>
          <label htmlFor="pf-price" className="text-label-md text-on-surface-variant"> {translate("Price (FCFA)")} <span aria-hidden="true" className="text-error">*</span>
          </label>
          <div className="mt-1 relative">
            <span aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-sm">FCFA</span>
            <input
              id="pf-price"
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              className="input pr-16"
              value={form.priceCents || ''}
              onChange={(e) => update('priceCents', Math.round(Math.max(0, Number(e.target.value) || 0)))}
              aria-required="true"
              aria-invalid={Boolean(errors.priceCents) || undefined}
              aria-describedby={errors.priceCents ? 'pf-price-err' : 'pf-price-help'}
              required
            />
          </div>
          {errors.priceCents ? (
            <div id="pf-price-err" role="alert" className="text-error text-sm mt-1">{translate(errors.priceCents)}</div>
          ) : (
            <div id="pf-price-help" className="text-label-sm text-on-surface-variant mt-1"> {translate("Whole FCFA amount — no cents, no conversion.")} </div>
          )}
        </div>

        {/* Compare-at / list price. Optional. The storefront renders a
            strikethrough + "% off" badge when this is set strictly above
            priceCents. Leave empty for a regular-priced product. */}
        <div className="pt-1">
          <label htmlFor="pf-compare-at" className="text-label-md text-on-surface-variant"> {translate("Compare-at price")} <span className="text-on-surface-variant/70 text-label-sm">{translate("(optional)")}</span>
          </label>
          <div className="mt-1 relative">
            <span aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-sm">FCFA</span>
            <input
              id="pf-compare-at"
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              // Empty string → "no deal" (null). Storing null rather than
              // 0 means the storefront's deal-filter check (`compareAt >
              // price`) correctly excludes the product and we don't
              // render a misleading "0 FCFA was X FCFA" badge.
              value={form.compareAtPriceCents == null ? '' : form.compareAtPriceCents}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === '') {
                  update('compareAtPriceCents', null);
                } else {
                  const cents = Math.round(Math.max(0, Number(raw) || 0)); // whole FCFA
                  update('compareAtPriceCents', cents);
                }
              }}
              placeholder={translate("No deal")}
              aria-invalid={Boolean(errors.compareAtPriceCents) || undefined}
              aria-describedby={errors.compareAtPriceCents ? 'pf-compare-at-err' : 'pf-compare-at-help'}
            />
          </div>
          {errors.compareAtPriceCents ? (
            <div id="pf-compare-at-err" role="alert" className="text-error text-sm mt-1">{translate(errors.compareAtPriceCents)}</div>
          ) : (
            <div id="pf-compare-at-help" className="text-label-sm text-on-surface-variant mt-1"> {translate("Optional. When set, the storefront shows a strikethrough and a discount badge. Must be higher than the price to be a real deal — leave empty if the product isn't on sale.")} </div>
          )}
        </div>
      </section>

      {/* ───── Description ───── */}
      <section aria-labelledby="pf-desc" className="space-y-3 pt-3 border-t border-outline-variant/30">
        <div>
          <h3 id="pf-desc" className="font-bold text-base">{translate("Description")}</h3>
          <p className="text-label-md text-on-surface-variant">{translate("Features, materials, dimensions, warranty.")}</p>
        </div>
        <div>
          <label htmlFor="pf-description" className="sr-only">{translate("Product description")}</label>
          <textarea
            id="pf-description"
            className="input min-h-32"
            value={form.description}
            onChange={(e) => update('description', e.target.value)}
            placeholder={translate("What makes this product special?")}
          />
        </div>
      </section>

      {/* ───── Placements (where shoppers see it) ───── */}
      <section className="pt-3 border-t border-outline-variant/30">
        <PlacementSection form={form} update={update} errors={errors.placement || {}} reviewNote={translate("Yobou reviews placement changes with the rest of your edit before they go live.")} />
      </section>

      {/* ───── Media ───── */}
      <section aria-labelledby="pf-media" className="space-y-3 pt-3 border-t border-outline-variant/30">
        <div>
          <h3 id="pf-media" className="font-bold text-base">{translate("Media")}</h3>
          <p className="text-label-md text-on-surface-variant"> {translate("The")} <strong>{translate("first image")}</strong> {translate("is the cover. Use a square photo for best results.")} </p>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <div
          role="button"
          tabIndex={0}
          aria-label={translate("Upload product images")}
          onClick={() => fileRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileRef.current?.click();
            }
          }}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`card border-2 border-dashed p-6 flex flex-col items-center text-on-surface-variant text-center cursor-pointer transition-colors ${
            dragging ? 'border-primary bg-primary/5' : 'border-outline/40 hover:bg-surface-low'
          }`}
        >
          <div className="w-10 h-10 rounded-full bg-surface-low flex items-center justify-center mb-2">
            {uploading ? (
              <Icon name="progress_activity" className="text-[22px] animate-spin text-primary" />
            ) : (
              <Icon name="add_photo_alternate" className="text-[22px]" />
            )}
          </div>
          <div className="text-sm font-medium text-on-surface">
            {uploading ? translate("Uploading…") : dragging ? translate("Release to upload") : translate("Drag & drop or click to upload")}
          </div>
          <div className="text-label-sm mt-1">{translate("PNG, JPG, WEBP up to 5 MB each · multiple files OK")}</div>
        </div>
        {/* Phones: shoot the product straight from the camera. */}
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files, { fromCamera: true })}
        />
        <button type="button" onClick={() => cameraRef.current?.click()} disabled={uploading} className="btn-secondary w-full sm:w-auto">
          <Icon name="photo_camera" /> {translate("Take a photo")} </button>

        {uploadErr && (
          <div role="alert" className="card p-3 bg-error/10 text-error text-sm flex items-start gap-2">
            <Icon name="error" className="text-[18px] shrink-0" />
            <span>{uploadErr}</span>
          </div>
        )}

        {imgs.length === 0 ? (
          <div className="text-label-md text-on-surface-variant italic"> {translate("You haven't added images yet.")} </div>
        ) : (
          <ol
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3"
            aria-label={translate("Uploaded product images. Use the arrows or Set as cover buttons to reorder.")}
          >
            {imgs.map((url, i) => (
              <li
                key={`${url}-${i}`}
                className={`relative aspect-square rounded-md overflow-hidden bg-surface-low border-2 ${
                  i === 0 ? 'border-primary' : 'border-transparent'
                }`}
              >
                <img src={url} alt={i === 0 ? translate("Cover image") : translate('Image {number}', { number: i + 1 })} className="w-full h-full object-cover" onError={onImgError} />
                {i === 0 && (
                  <span className="absolute top-1 left-1 chip bg-primary text-white text-[11px]">
                    <Icon name="star" className="text-[12px]" /> {translate("Cover")} </span>
                )}
                <div className="absolute top-1 right-1 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setAsCover(i)}
                    disabled={i === 0}
                    className="w-9 h-9 min-w-[36px] min-h-[36px] rounded-full bg-white/90 shadow-card text-on-surface disabled:opacity-30"
                    aria-label={translate('Set image {number} as cover', { number: i + 1 })}
                    title={translate("Set as cover")}
                  >
                    <Icon name="star" className="text-[16px]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeImage(i)}
                    className="w-9 h-9 min-w-[36px] min-h-[36px] rounded-full bg-white/90 shadow-card text-error"
                    aria-label={translate('Remove image {number}', { number: i + 1 })}
                    title={translate("Remove")}
                  >
                    <Icon name="close" className="text-[16px]" />
                  </button>
                </div>
                <div className="absolute bottom-1 left-1 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => moveImage(i, -1)}
                    disabled={i === 0}
                    className="w-9 h-9 min-w-[36px] min-h-[36px] rounded-full bg-white/90 shadow-card text-on-surface disabled:opacity-30"
                    aria-label={translate('Move image {number} up', { number: i + 1 })}
                    title={translate("Move up")}
                  >
                    <Icon name="arrow_upward" className="text-[16px]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveImage(i, 1)}
                    disabled={i === imgs.length - 1}
                    className="w-9 h-9 min-w-[36px] min-h-[36px] rounded-full bg-white/90 shadow-card text-on-surface disabled:opacity-30"
                    aria-label={translate('Move image {number} down', { number: i + 1 })}
                    title={translate("Move down")}
                  >
                    <Icon name="arrow_downward" className="text-[16px]" />
                  </button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

    </div>
  );
}