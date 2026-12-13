// VariantsEditor
// ---------------------------------------------------------------------------
// Optional variant matrix editor for the Add/Edit product form, extended
// for traditional clothing (approved prototype):
//   - READY_MADE (prêt-à-porter): colour × size (XS–XXXL, Taille unique,
//     enfant ages, numeric) × material (Bazin riche, Wax, Bogolan…)
//     × quality (standard / medium / premium).
//   - FABRIC (tissu au mètre / coupon): the "size" dimension carries the
//     format — "1 mètre", "Coupon 3 yards", "Coupon 6 yards".
//   - STANDARD products keep the same editor; every extra field is
//     optional, so a plain colour/size matrix still works.
//
// Wire shape (backend contract):
//   variant { id?, color, size, material, quality, priceCents|null,
//             stock, active, sku, imageUrls }
//   product.productKind: 'STANDARD' | 'READY_MADE' | 'FABRIC'
// In form state material/quality/sku are strings ('' = unset) and
// priceCents is null when empty (= use the product price); ProductNew
// normalises '' → null on save.
//
// Photos are per colour: uploading (or removing) an image on a row
// applies the same imageUrls to every row with the same colour, and
// newly added/generated rows inherit that colour's photos.
//
// This file is kept identical in Internal_Web_Admin and
// Partner_Web_Vendor (separate Vite projects, no shared package).
import { useMemo, useRef, useState } from 'react';
import { apiForm } from '../api';
import Icon from './Icon';
import { t as translate } from '../i18n/core';

// Colour presets are French (the names Malian shoppers see on the
// storefront); chip/datalist labels are translated for the English UI.
// Older products with English colour names still edit fine (free text).
const COLOR_PRESETS = [
  'Noir', 'Blanc', 'Rouge', 'Bleu', 'Vert', 'Jaune',
  'Rose', 'Violet', 'Orange', 'Marron', 'Gris', 'Beige',
  'Marine', 'Turquoise', 'Doré', 'Argent', 'Ivoire',
];

// Ready-made clothing sizes: letters XS–XXXL, Taille unique, enfant
// ages and numeric sizes. Stored values are the French labels shoppers
// see in Mali; labels are translated for the English UI.
// Size presets follow the selected audience (product.audience):
// adults get XS–XXXL + numeric, teenagers XS–L, children age sizes.
const ADULT_SIZE_PRESETS = [
  'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'Taille unique',
  '36', '38', '40', '42', '44',
];
const TEENAGER_SIZE_PRESETS = [
  'XS', 'S', 'M', 'L', 'Taille unique',
  '34', '36', '38', '40',
];
const CHILDREN_SIZE_PRESETS = [
  'Enfant 2 ans', 'Enfant 4 ans', 'Enfant 6 ans', 'Enfant 8 ans',
  'Enfant 10 ans', 'Enfant 12 ans', 'Enfant 14 ans', 'Taille unique',
];
const STANDARD_SIZE_PRESETS = [
  'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'Taille unique',
  '36', '38', '40', '42', '44',
];
// Fabric is sold by length/coupon, so the size dimension is a format.
const FABRIC_SIZE_PRESETS = ['1 mètre', 'Coupon 3 yards', 'Coupon 6 yards'];

// Traditional-clothing materials first (bazin, wax, bogolan…), then the
// generic fabrics. Free text is allowed — these are presets, not a
// constraint.
const MATERIAL_PRESETS = [
  'Bazin riche', 'Bazin simple', 'Wax', 'Bogolan',
  'Coton', 'Lin', 'Dentelle', 'Brocart',
  'Satin', 'Velours', 'Soie', 'Jean', 'Polyester', 'Cuir',
];

// Quality tiers. Values are the backend enum; labels go through i18n
// (FR: Qualité standard / Qualité moyenne / Qualité premium).
const QUALITY_OPTIONS = [
  { value: 'standard', labelKey: 'Standard quality' },
  { value: 'medium', labelKey: 'Medium quality' },
  { value: 'premium', labelKey: 'Premium quality' },
];

const COLOR_HEX = {
  noir: '#000000', blanc: '#ffffff', rouge: '#ef4444', bleu: '#3b82f6',
  vert: '#22c55e', jaune: '#eab308', rose: '#ec4899', violet: '#a855f7',
  marron: '#92400e', gris: '#9ca3af', marine: '#1e3a8a',
  turquoise: '#14b8a6', argent: '#c0c0c0', doré: '#d4af37', ivoire: '#fffff0',
  black: '#000000', white: '#ffffff', red: '#ef4444', blue: '#3b82f6',
  green: '#22c55e', yellow: '#eab308', pink: '#ec4899', purple: '#a855f7',
  orange: '#f97316', brown: '#92400e', gray: '#9ca3af', grey: '#9ca3af',
  beige: '#d6c7a3', navy: '#1e3a8a', teal: '#14b8a6', cyan: '#06b6d4',
  magenta: '#d946ef', lime: '#84cc16', olive: '#65715b', maroon: '#800000',
  silver: '#c0c0c0', gold: '#d4af37', ivory: '#fffff0', cream: '#fffdd0',
};

const TINT_FACTORS = {
  '50': 1.35, '100': 1.25, '200': 1.15, '300': 1.05, '400': 1.0,
  '500': 1.0, '600': 0.85, '700': 0.7, '800': 0.55, '900': 0.4,
};

function hexToRgb(hex) {
  const m = hex.replace('#', '').match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return [128, 128, 128];
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}
function rgbToHex(r, g, b) {
  const c = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}
function applyTint(hex, factor) {
  const [r, g, b] = hexToRgb(hex);
  if (factor >= 1) {
    const f = factor - 1;
    return rgbToHex(r + (255 - r) * f, g + (255 - g) * f, b + (255 - b) * f);
  }
  return rgbToHex(r * factor, g * factor, b * factor);
}

// Hex for the colour swatch; unknown free-text names fall back to grey
// (the typed name is always shown next to the swatch).
function nameToHex(name) {
  if (!name) return '#9ca3af';
  const raw = String(name).trim();
  const MODIFIERS = new Set(['dark', 'light', 'pale', 'deep', 'bright',
    'sky', 'forest', 'sea', 'royal', 'hot', 'cold', 'mid',
    'pastel', 'muted', 'vivid', 'neon', 'matte', 'glossy',
    'metallic', 'navy', 'olive', 'teal', 'maroon', 'silver', 'gold',
    'crimson', 'scarlet', 'magenta', 'cyan', 'lime',
    'tan', 'khaki', 'salmon', 'coral', 'turquoise', 'lavender']);
  const words = raw.split(/\s+/);
  let baseWord = null;
  for (let i = words.length - 1; i >= 0; i -= 1) {
    const w = words[i].toLowerCase();
    if (COLOR_HEX[w]) { baseWord = w; break; }
    if (!MODIFIERS.has(w)) continue;
  }
  if (!baseWord) return '#9ca3af';
  const tintMatch = raw.match(/\b(50|100|200|300|400|500|600|700|800|900)\b/);
  const tint = tintMatch ? TINT_FACTORS[tintMatch[1]] || 1 : 1;
  return applyTint(COLOR_HEX[baseWord], tint);
}

const MAX_VARIANT_IMAGES = 10; // matches server validator cap
const LARGE_MATRIX_THRESHOLD = 60; // warn (and confirm) above this
const MAX_VARIANTS = 200; // server cap per product

const norm = (s) => String(s || '').trim().toLowerCase();
const sameColor = (a, b) => norm(a) !== '' && norm(a) === norm(b);
const variantKey = (v) => [norm(v.color), norm(v.size), norm(v.material), norm(v.quality)].join('|');

// First non-empty photo gallery per colour, so new rows of a colour
// that already has photos start with the same images.
function imagesByColor(variants) {
  const map = new Map();
  for (const v of variants) {
    const key = norm(v.color);
    if (key && !map.has(key) && Array.isArray(v.imageUrls) && v.imageUrls.length) {
      map.set(key, v.imageUrls);
    }
  }
  return map;
}

function Chip({ selected, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 min-h-[40px] text-label-md transition-colors ${
        selected
          ? 'bg-primary text-white border-primary'
          : 'bg-surface-low text-on-surface border-outline-variant/50 hover:border-primary/60'
      }`}
    >
      {children}
    </button>
  );
}

export default function VariantsEditor({ form, update, errors = {} }) {
  const variants = Array.isArray(form.variants) ? form.variants : [];
  const productKind = form.productKind || 'STANDARD';
  const isFabric = productKind === 'FABRIC';
  const sizePresets = isFabric
    ? FABRIC_SIZE_PRESETS
    : productKind === 'READY_MADE'
      ? (form.audience === 'children'
        ? CHILDREN_SIZE_PRESETS
        : form.audience === 'teenager'
          ? TEENAGER_SIZE_PRESETS
          : ADULT_SIZE_PRESETS)
      : STANDARD_SIZE_PRESETS;
  const sizeLabel = isFabric ? translate('Size / format') : translate('Size');

  // Quick-add draft (local until "Add variant" commits it).
  const [draftColor, setDraftColor] = useState('');
  const [draftSize, setDraftSize] = useState('');
  const [draftMaterial, setDraftMaterial] = useState('');
  const [draftQuality, setDraftQuality] = useState('');
  const [draftPrice, setDraftPrice] = useState('');
  const [draftStock, setDraftStock] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [rowUploading, setRowUploading] = useState({});
  const [rowUploadErr, setRowUploadErr] = useState({});
  const fileRefs = useRef(new Map());
  const FALLBACK = `${import.meta.env.BASE_URL || '/'}seed-images/placeholder.svg`;

  // Matrix generator selections.
  const [selColors, setSelColors] = useState([]);
  const [selSizes, setSelSizes] = useState([]);
  const [selMaterials, setSelMaterials] = useState([]);
  const [selQualities, setSelQualities] = useState([]);
  const [customColor, setCustomColor] = useState('');
  const [customSize, setCustomSize] = useState('');
  const [customMaterial, setCustomMaterial] = useState('');
  const [bulkPrice, setBulkPrice] = useState('');
  const [bulkStock, setBulkStock] = useState('');
  const [confirmLarge, setConfirmLarge] = useState(false);
  const [matrixMsg, setMatrixMsg] = useState('');

  const rowErrors = useMemo(() => {
    if (!Array.isArray(errors.rows)) return {};
    return errors.rows.reduce((acc, e, i) => { if (e) acc[i] = e; return acc; }, {});
  }, [errors.rows]);

  const totalStock = variants.reduce((s, v) => s + (Number(v.stock) || 0), 0);
  const hasVariants = variants.length > 0;
  const pricePlaceholder = Number(form.priceCents) > 0
    ? String(Math.round(Number(form.priceCents)))
    : translate('Product price');

  function setVariants(next) {
    update('variants', next);
    update('stock', next.reduce((s, v) => s + (Number(v.stock) || 0), 0));
  }

  function commitDraft() {
    const color = draftColor.trim();
    const size = draftSize.trim();
    if (!color || !size) return false;
    const row = {
      color,
      size,
      material: draftMaterial.trim(),
      quality: draftQuality || '',
      priceCents: draftPrice.trim() === ''
        ? null
        : Math.max(0, Math.round(Number(draftPrice) || 0)),
      stock: Math.max(0, parseInt(draftStock, 10) || 0),
      active: true,
      sku: '',
      imageUrls: [...(imagesByColor(variants).get(norm(color)) || [])],
    };
    setVariants([...variants, row]);
    setDraftColor('');
    setDraftSize('');
    setDraftPrice('');
    setDraftStock('');
    // Material/quality stay filled: the next row usually shares them.
    return true;
  }

  function removeRow(i) {
    setVariants(variants.filter((_, idx) => idx !== i));
  }

  function updateRow(i, patch) {
    update('variants', variants.map((v, idx) => (idx === i ? { ...v, ...patch } : v)));
  }

  function clearAll() {
    setVariants([]);
    setConfirmClear(false);
  }

  function onDraftKey(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitDraft();
    }
  }

  // ── Matrix generator ──────────────────────────────────────────────
  function toggleSelection(list, setter, value) {
    setConfirmLarge(false);
    setMatrixMsg('');
    setter(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  }

  function addCustom(list, setter, rawValue, clear) {
    const value = rawValue.trim();
    if (!value) return;
    setConfirmLarge(false);
    setMatrixMsg('');
    if (!list.some((v) => norm(v) === norm(value))) setter([...list, value]);
    clear('');
  }

  // Presets plus any custom values the user added, so custom chips
  // stay visible/toggleable after being added.
  const withCustom = (presets, selected) => [
    ...presets,
    ...selected.filter((v) => !presets.some((p) => norm(p) === norm(v))),
  ];

  const comboCount = selColors.length && selSizes.length
    ? selColors.length * selSizes.length
      * Math.max(1, selMaterials.length) * Math.max(1, selQualities.length)
    : 0;
  const isLargeMatrix = comboCount > LARGE_MATRIX_THRESHOLD;
  const exceedsCap = variants.length + comboCount > MAX_VARIANTS;

  function generateMatrix() {
    if (!comboCount) return;
    if (isLargeMatrix && !confirmLarge) {
      // First click only arms the confirmation; the warning banner
      // above the button explains why.
      setConfirmLarge(true);
      return;
    }
    const existingKeys = new Set(variants.map(variantKey));
    const colorImages = imagesByColor(variants);
    const priceCents = bulkPrice.trim() === ''
      ? null
      : Math.max(0, Math.round(Number(bulkPrice) || 0));
    const stock = Math.max(0, parseInt(bulkStock, 10) || 0);
    const materials = selMaterials.length ? selMaterials : [''];
    const qualities = selQualities.length ? selQualities : [''];
    const generated = [];
    let skipped = 0;
    for (const color of selColors) {
      for (const size of selSizes) {
        for (const material of materials) {
          for (const quality of qualities) {
            const row = {
              color, size, material, quality, priceCents, stock,
              active: true, sku: '',
              imageUrls: [...(colorImages.get(norm(color)) || [])],
            };
            if (existingKeys.has(variantKey(row))) {
              skipped += 1;
            } else {
              existingKeys.add(variantKey(row));
              generated.push(row);
            }
          }
        }
      }
    }
    if (generated.length) setVariants([...variants, ...generated]);
    setConfirmLarge(false);
    setMatrixMsg([
      translate('{count} variant(s) generated.', { count: generated.length }),
      skipped ? translate('{count} duplicate(s) skipped.', { count: skipped }) : '',
    ].filter(Boolean).join(' '));
  }

  // ── Per-colour photos ─────────────────────────────────────────────
  function pickFileFor(i) {
    const ref = fileRefs.current.get(i);
    if (ref) ref.click();
  }

  // Apply one gallery to every row sharing the colour.
  function applyImagesToColor(color, imageUrls) {
    update('variants', variants.map((v) => (
      sameColor(v.color, color) ? { ...v, imageUrls } : v
    )));
  }

  async function uploadForRow(i, files) {
    const images = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (!images.length) {
      setRowUploadErr((s) => ({ ...s, [i]: translate('Only image files (PNG, JPG, WEBP) are supported.') }));
      return;
    }
    const color = variants[i].color;
    const existing = Array.isArray(variants[i].imageUrls) ? variants[i].imageUrls : [];
    const room = Math.max(0, MAX_VARIANT_IMAGES - existing.length);
    if (room === 0) {
      setRowUploadErr((s) => ({ ...s, [i]: translate('Max {count} images per variant.', { count: MAX_VARIANT_IMAGES }) }));
      return;
    }
    const accepted = images.slice(0, room);
    setRowUploading((s) => ({ ...s, [i]: true }));
    setRowUploadErr((s) => ({ ...s, [i]: '' }));
    try {
      const urls = [];
      for (const file of accepted) {
        const body = new FormData();
        body.append('image', file);
        const { url } = await apiForm('/api/products/upload', { body });
        urls.push(url);
      }
      applyImagesToColor(color, [...existing, ...urls].slice(0, MAX_VARIANT_IMAGES));
    } catch (e) {
      setRowUploadErr((s) => ({
        ...s,
        [i]: e?.data?.message ? translate(e.data.message) : translate('Could not upload image(s).'),
      }));
    } finally {
      setRowUploading((s) => ({ ...s, [i]: false }));
      const ref = fileRefs.current.get(i);
      if (ref) ref.value = '';
    }
  }

  function removeVariantImage(i, j) {
    const arr = Array.isArray(variants[i].imageUrls) ? [...variants[i].imageUrls] : [];
    arr.splice(j, 1);
    applyImagesToColor(variants[i].color, arr);
  }

  const fieldLabel = 'block text-label-sm text-on-surface-variant mb-1';

  return (
    <section aria-labelledby="pf-variants" className="space-y-3 pt-3 border-t border-outline-variant/30">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id="pf-variants" className="font-bold text-base">{translate('Variants')} <span className="text-on-surface-variant font-normal text-sm">{translate('(optional)')}</span></h3>
          <p className="text-label-md text-on-surface-variant">
            {translate('Add colors, sizes, materials and qualities with per-option price and stock. Skip this section if your product is one-size / one-color.')}
          </p>
          <p className="text-label-sm text-on-surface-variant mt-1">
            {translate('Leave the variant price empty to use the product price. Photos apply to all variants with the same color.')}
          </p>
        </div>
        {hasVariants && (
          <div className="text-right shrink-0">
            <div className="text-label-sm text-on-surface-variant">{translate('Total stock')}</div>
            <div className="text-title-md font-bold">{totalStock}</div>
          </div>
        )}
      </div>

      {/* Shared datalists (hints only — free text stays allowed). */}
      <datalist id="ve-color-list">
        {COLOR_PRESETS.map((c) => <option key={c} value={c} label={translate(c)} />)}
      </datalist>
      <datalist id="ve-size-list">
        {sizePresets.map((s) => <option key={s} value={s} label={translate(s)} />)}
      </datalist>
      <datalist id="ve-material-list">
        {MATERIAL_PRESETS.map((m) => <option key={m} value={m} label={translate(m)} />)}
      </datalist>

      {/* ───── Matrix generator ───── */}
      <div className="rounded-md border border-outline-variant/40 bg-surface-low p-3 space-y-3">
        <div>
          <h4 className="font-semibold text-sm">{translate('Generate variants (matrix)')}</h4>
          <p className="text-label-sm text-on-surface-variant">
            {translate('Select colors, sizes, materials and qualities, then generate all combinations at once.')}
          </p>
        </div>

        <fieldset>
          <legend className="text-label-md font-medium mb-1.5">{translate('Colors')}</legend>
          <div className="flex flex-wrap gap-1.5">
            {withCustom(COLOR_PRESETS, selColors).map((c) => (
              <Chip key={c} selected={selColors.includes(c)} onClick={() => toggleSelection(selColors, setSelColors, c)}>
                <span
                  className="w-3.5 h-3.5 rounded-full border border-outline-variant/60 shrink-0"
                  style={{ backgroundColor: nameToHex(c) }}
                  aria-hidden="true"
                />
                {translate(c)}
              </Chip>
            ))}
          </div>
          <div className="flex gap-2 mt-2 max-w-sm">
            <input
              aria-label={translate('Other color')}
              className="input flex-1"
              placeholder={translate('Other color')}
              value={customColor}
              onChange={(e) => setCustomColor(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addCustom(selColors, setSelColors, customColor, setCustomColor);
                }
              }}
            />
            <button
              type="button"
              className="btn-secondary whitespace-nowrap min-h-[40px]"
              onClick={() => addCustom(selColors, setSelColors, customColor, setCustomColor)}
              disabled={!customColor.trim()}
            >
              <Icon name="add" className="text-[18px]" /> {translate('Add')}
            </button>
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-label-md font-medium mb-1.5">{isFabric ? translate('Sizes / formats') : translate('Sizes')}</legend>
          <div className="flex flex-wrap gap-1.5">
            {withCustom(sizePresets, selSizes).map((s) => (
              <Chip key={s} selected={selSizes.includes(s)} onClick={() => toggleSelection(selSizes, setSelSizes, s)}>
                {translate(s)}
              </Chip>
            ))}
          </div>
          <div className="flex gap-2 mt-2 max-w-sm">
            <input
              aria-label={translate('Other size / format')}
              className="input flex-1"
              placeholder={translate('Other size / format')}
              value={customSize}
              onChange={(e) => setCustomSize(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addCustom(selSizes, setSelSizes, customSize, setCustomSize);
                }
              }}
            />
            <button
              type="button"
              className="btn-secondary whitespace-nowrap min-h-[40px]"
              onClick={() => addCustom(selSizes, setSelSizes, customSize, setCustomSize)}
              disabled={!customSize.trim()}
            >
              <Icon name="add" className="text-[18px]" /> {translate('Add')}
            </button>
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-label-md font-medium mb-1.5">
            {translate('Materials')} <span className="text-on-surface-variant font-normal">{translate('(optional)')}</span>
          </legend>
          <div className="flex flex-wrap gap-1.5">
            {withCustom(MATERIAL_PRESETS, selMaterials).map((m) => (
              <Chip key={m} selected={selMaterials.includes(m)} onClick={() => toggleSelection(selMaterials, setSelMaterials, m)}>
                {translate(m)}
              </Chip>
            ))}
          </div>
          <div className="flex gap-2 mt-2 max-w-sm">
            <input
              aria-label={translate('Other material')}
              className="input flex-1"
              placeholder={translate('Other material')}
              value={customMaterial}
              onChange={(e) => setCustomMaterial(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addCustom(selMaterials, setSelMaterials, customMaterial, setCustomMaterial);
                }
              }}
            />
            <button
              type="button"
              className="btn-secondary whitespace-nowrap min-h-[40px]"
              onClick={() => addCustom(selMaterials, setSelMaterials, customMaterial, setCustomMaterial)}
              disabled={!customMaterial.trim()}
            >
              <Icon name="add" className="text-[18px]" /> {translate('Add')}
            </button>
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-label-md font-medium mb-1.5">
            {translate('Qualities')} <span className="text-on-surface-variant font-normal">{translate('(optional)')}</span>
          </legend>
          <div className="flex flex-wrap gap-1.5">
            {QUALITY_OPTIONS.map((q) => (
              <Chip
                key={q.value}
                selected={selQualities.includes(q.value)}
                onClick={() => toggleSelection(selQualities, setSelQualities, q.value)}
              >
                {translate(q.labelKey)}
              </Chip>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-end">
          <div>
            <label htmlFor="ve-bulk-price" className={fieldLabel}>{translate('Price for all (FCFA)')}</label>
            <input
              id="ve-bulk-price"
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              className="input w-full"
              placeholder={pricePlaceholder}
              value={bulkPrice}
              onChange={(e) => setBulkPrice(e.target.value)}
            />
            <div className="text-label-sm text-on-surface-variant mt-1">
              {translate('Leave empty to use the product price.')}
            </div>
          </div>
          <div>
            <label htmlFor="ve-bulk-stock" className={fieldLabel}>{translate('Stock for all')}</label>
            <input
              id="ve-bulk-stock"
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              className="input w-full"
              placeholder={translate('Stock')}
              value={bulkStock}
              onChange={(e) => setBulkStock(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn-primary whitespace-nowrap min-h-[44px]"
            onClick={generateMatrix}
            disabled={!comboCount || exceedsCap}
          >
            <Icon name="add" className="text-[18px]" />
            {comboCount
              ? (confirmLarge
                ? translate('Generate anyway ({count})', { count: comboCount })
                : translate('Generate {count} variant(s)', { count: comboCount }))
              : translate('Generate variants')}
          </button>
        </div>

        {!comboCount && (
          <div className="text-label-sm text-on-surface-variant">
            {translate('Select at least one color and one size to generate variants.')}
          </div>
        )}
        {isLargeMatrix && (
          <div role="alert" className="rounded-md bg-error/10 text-error text-sm p-3 flex items-start gap-2">
            <Icon name="error" className="text-[18px] shrink-0" />
            <span>
              {translate('Warning: {count} combinations — that is a lot of variants to manage.', { count: comboCount })}
              {' '}
              {confirmLarge
                ? translate('Click “Generate anyway” to create them all.')
                : translate('Reduce the selection, or click Generate and confirm.')}
            </span>
          </div>
        )}
        {exceedsCap && (
          <div role="alert" className="rounded-md bg-error/10 text-error text-sm p-3 flex items-start gap-2">
            <Icon name="error" className="text-[18px] shrink-0" />
            <span>{translate('Too many variants: {max} maximum per product.', { max: MAX_VARIANTS })}</span>
          </div>
        )}
        {matrixMsg && (
          <div role="status" className="text-label-md text-tertiary">{matrixMsg}</div>
        )}
      </div>

      {/* ───── Quick add (single row) ───── */}
      <div className="grid grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_7rem_5rem_auto] gap-2 items-end">
        <div>
          <label htmlFor="ve-color" className={fieldLabel}>{translate('Color')}</label>
          <input
            id="ve-color"
            list="ve-color-list"
            className="input w-full"
            placeholder={translate('Color (e.g. Black)')}
            maxLength={40}
            value={draftColor}
            onChange={(e) => setDraftColor(e.target.value)}
            onKeyDown={onDraftKey}
          />
        </div>
        <div>
          <label htmlFor="ve-size" className={fieldLabel}>{sizeLabel}</label>
          <input
            id="ve-size"
            list="ve-size-list"
            className="input w-full"
            placeholder={isFabric ? translate('Format (e.g. Coupon 3 yards)') : translate('Size (e.g. M)')}
            maxLength={40}
            value={draftSize}
            onChange={(e) => setDraftSize(e.target.value)}
            onKeyDown={onDraftKey}
          />
        </div>
        <div>
          <label htmlFor="ve-material" className={fieldLabel}>{translate('Material')}</label>
          <input
            id="ve-material"
            list="ve-material-list"
            className="input w-full"
            placeholder={translate('Material (e.g. Bazin riche)')}
            maxLength={60}
            value={draftMaterial}
            onChange={(e) => setDraftMaterial(e.target.value)}
            onKeyDown={onDraftKey}
          />
        </div>
        <div>
          <label htmlFor="ve-quality" className={fieldLabel}>{translate('Quality')}</label>
          <select
            id="ve-quality"
            className="input w-full"
            value={draftQuality}
            onChange={(e) => setDraftQuality(e.target.value)}
          >
            <option value="">{translate('(optional)')}</option>
            {QUALITY_OPTIONS.map((q) => (
              <option key={q.value} value={q.value}>{translate(q.labelKey)}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="ve-price" className={fieldLabel}>{translate('Price (FCFA)')}</label>
          <input
            id="ve-price"
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            className="input w-full"
            placeholder={pricePlaceholder}
            value={draftPrice}
            onChange={(e) => setDraftPrice(e.target.value)}
            onKeyDown={onDraftKey}
          />
        </div>
        <div>
          <label htmlFor="ve-stock" className={fieldLabel}>{translate('Stock')}</label>
          <input
            id="ve-stock"
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            className="input w-full"
            placeholder={translate('Stock')}
            value={draftStock}
            onChange={(e) => setDraftStock(e.target.value)}
            onKeyDown={onDraftKey}
          />
        </div>
        <button
          type="button"
          className="btn-secondary whitespace-nowrap min-h-[44px] col-span-2 lg:col-span-1"
          onClick={commitDraft}
          disabled={!draftColor.trim() || !draftSize.trim()}
          aria-label={translate('Add variant')}
        >
          <Icon name="add" className="text-[18px]" /> {translate('Add variant')}
        </button>
      </div>

      {/* ───── Variant list ───── */}
      {variants.length === 0 ? (
        <div className="text-label-md text-on-surface-variant italic">
          {translate('No variants yet. The product will use a single stock count.')}
        </div>
      ) : (
        <ol className="space-y-2" aria-label={translate('Product variants')}>
          {variants.map((v, i) => {
            const err = rowErrors[i];
            const imgs = Array.isArray(v.imageUrls) ? v.imageUrls : [];
            const uploadingRow = !!rowUploading[i];
            const errMsg = rowUploadErr[i];
            const active = v.active !== false;
            return (
              <li
                key={v.id || `${v.color}-${v.size}-${v.material || ''}-${v.quality || ''}-${i}`}
                className={`flex flex-col gap-2 p-3 rounded-md border ${err ? 'border-error bg-error/5' : 'border-outline-variant/40 bg-surface-low'}`}
              >
                <div className={`flex items-start gap-3 ${active ? '' : 'opacity-70'}`}>
                  <span
                    className="w-6 h-6 rounded-full border border-outline-variant/40 shrink-0 mt-6"
                    style={{ backgroundColor: nameToHex(v.color) }}
                    aria-hidden="true"
                  />
                  <div className="flex-1 grid grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_7rem_5rem] gap-2">
                    <div>
                      <span className={fieldLabel} aria-hidden="true">{translate('Color')}</span>
                      <input
                        aria-label={translate('Variant {number} color', { number: i + 1 })}
                        className="input w-full"
                        list="ve-color-list"
                        maxLength={40}
                        value={v.color || ''}
                        onChange={(e) => updateRow(i, { color: e.target.value })}
                      />
                    </div>
                    <div>
                      <span className={fieldLabel} aria-hidden="true">{sizeLabel}</span>
                      <input
                        aria-label={translate('Variant {number} size', { number: i + 1 })}
                        className="input w-full"
                        list="ve-size-list"
                        maxLength={40}
                        value={v.size || ''}
                        onChange={(e) => updateRow(i, { size: e.target.value })}
                      />
                    </div>
                    <div>
                      <span className={fieldLabel} aria-hidden="true">{translate('Material')}</span>
                      <input
                        aria-label={translate('Variant {number} material', { number: i + 1 })}
                        className="input w-full"
                        list="ve-material-list"
                        placeholder={translate('Material (e.g. Bazin riche)')}
                        maxLength={60}
                        value={v.material || ''}
                        onChange={(e) => updateRow(i, { material: e.target.value })}
                      />
                    </div>
                    <div>
                      <span className={fieldLabel} aria-hidden="true">{translate('Quality')}</span>
                      <select
                        aria-label={translate('Variant {number} quality', { number: i + 1 })}
                        className="input w-full"
                        value={v.quality || ''}
                        onChange={(e) => updateRow(i, { quality: e.target.value })}
                      >
                        <option value="">{translate('(optional)')}</option>
                        {QUALITY_OPTIONS.map((q) => (
                          <option key={q.value} value={q.value}>{translate(q.labelKey)}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <span className={fieldLabel} aria-hidden="true">{translate('Price (FCFA)')}</span>
                      <input
                        aria-label={translate('Variant {number} price (FCFA)', { number: i + 1 })}
                        type="number"
                        min="0"
                        step="1"
                        inputMode="numeric"
                        className="input w-full"
                        placeholder={pricePlaceholder}
                        value={v.priceCents == null ? '' : v.priceCents}
                        onChange={(e) => updateRow(i, {
                          priceCents: e.target.value === ''
                            ? null
                            : Math.max(0, Math.round(Number(e.target.value) || 0)),
                        })}
                      />
                    </div>
                    <div>
                      <span className={fieldLabel} aria-hidden="true">{translate('Stock')}</span>
                      <input
                        aria-label={translate('Variant {number} stock', { number: i + 1 })}
                        type="number"
                        min="0"
                        step="1"
                        inputMode="numeric"
                        className="input w-full"
                        value={v.stock ?? 0}
                        onChange={(e) => updateRow(i, { stock: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                      />
                    </div>
                    <div>
                      <span className={fieldLabel} aria-hidden="true">{translate('SKU')}</span>
                      <input
                        aria-label={translate('Variant {number} SKU', { number: i + 1 })}
                        className="input w-full"
                        placeholder={translate('SKU (optional)')}
                        maxLength={64}
                        value={v.sku || ''}
                        onChange={(e) => updateRow(i, { sku: e.target.value })}
                      />
                    </div>
                    <div className="flex items-end pb-1">
                      <label className="inline-flex items-center gap-2 min-h-[44px] cursor-pointer text-label-md">
                        <input
                          type="checkbox"
                          className="w-5 h-5 accent-primary"
                          checked={active}
                          onChange={(e) => updateRow(i, { active: e.target.checked })}
                          aria-label={translate('Variant {number} active', { number: i + 1 })}
                        />
                        {active ? translate('Active') : translate('Inactive')}
                      </label>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeRow(i)}
                    className="w-9 h-9 min-w-[40px] min-h-[40px] rounded-md text-error hover:bg-error/10 shrink-0 mt-6"
                    aria-label={translate('Remove variant {color} / {size}', { color: v.color, size: v.size })}
                    title={translate('Remove variant')}
                  >
                    <Icon name="delete" className="text-[20px]" />
                  </button>
                </div>

                {/* Per-colour photo gallery: uploading here applies the
                    same images to every row of this colour. Empty means
                    "fall back to the product-level images". */}
                <div className="pl-9 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-label-sm text-on-surface-variant">
                      {imgs.length === 0
                        ? translate('Cover image (optional) — falls back to product images')
                        : translate('{count} / {max} image(s) for this color', { count: imgs.length, max: MAX_VARIANT_IMAGES })}
                    </div>
                    <input
                      ref={(el) => {
                        if (el) fileRefs.current.set(i, el);
                        else fileRefs.current.delete(i);
                      }}
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => uploadForRow(i, e.target.files)}
                    />
                    <button
                      type="button"
                      onClick={() => pickFileFor(i)}
                      disabled={uploadingRow || imgs.length >= MAX_VARIANT_IMAGES}
                      className="btn-secondary py-1 px-2 text-label-sm min-h-[40px]"
                      aria-label={translate('Upload images for {color} / {size}', { color: v.color, size: v.size })}
                    >
                      {uploadingRow ? (
                        <>
                          <Icon name="progress_activity" className="text-[16px] animate-spin" /> {translate('Uploading…')}
                        </>
                      ) : (
                        <>
                          <Icon name="add_photo_alternate" className="text-[16px]" />
                          {imgs.length === 0 ? translate('Add cover image') : translate('Add image')}
                        </>
                      )}
                    </button>
                  </div>

                  {imgs.length > 0 && (
                    <ol
                      className="flex flex-wrap gap-2"
                      aria-label={translate('Images for {color} / {size}', { color: v.color, size: v.size })}
                    >
                      {imgs.map((url, j) => (
                        <li
                          key={`${url}-${j}`}
                          className="relative w-14 h-14 rounded-md overflow-hidden bg-white border border-outline-variant/40"
                        >
                          <img
                            src={url}
                            alt=""
                            className="w-full h-full object-cover"
                            onError={(e) => { e.currentTarget.src = FALLBACK; }}
                          />
                          {j === 0 && (
                            <span className="absolute bottom-0 left-0 right-0 text-center text-[10px] bg-primary text-white px-1">
                              {translate('Cover')}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => removeVariantImage(i, j)}
                            className="absolute top-0 right-0 w-9 h-9 min-w-[36px] min-h-[36px] rounded-full bg-white/90 text-error shadow-card flex items-center justify-center"
                            aria-label={translate('Remove image {number} from {color} / {size}', { number: j + 1, color: v.color, size: v.size })}
                            title={translate('Remove')}
                          >
                            <Icon name="close" className="text-[14px]" />
                          </button>
                        </li>
                      ))}
                    </ol>
                  )}

                  {errMsg && (
                    <div role="alert" className="text-error text-label-sm">{errMsg}</div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {variants.length > 0 && (
        <div className="flex justify-end">
          {confirmClear ? (
            <div className="flex items-center gap-2 text-sm">
              <span>{translate('Remove all variants?')}</span>
              <button type="button" className="btn-secondary py-1 px-2 min-h-[40px]" onClick={() => setConfirmClear(false)}>{translate('Cancel')}</button>
              <button type="button" className="btn-primary py-1 px-2 min-h-[40px] bg-error text-white" onClick={clearAll}>{translate('Clear all')}</button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="text-label-md text-error hover:underline inline-flex items-center min-h-[44px] px-2"
            >
              {translate('Clear all variants')}
            </button>
          )}
        </div>
      )}

      {errors.variants && (
        <div role="alert" className="text-error text-sm">{translate(errors.variants)}</div>
      )}
    </section>
  );
}
