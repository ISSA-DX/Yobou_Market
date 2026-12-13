// Clothes-variant helpers (ready-made clothes + fabric sold by length).
//
// Backend contract:
//   product.productKind: 'STANDARD' | 'READY_MADE' | 'FABRIC'
//   product.variants[]:  { id, color, size, material, quality,
//                          priceCents|null, stock, active, sku, imageUrls }
// `size` doubles as the fabric format (e.g. "6 yards", "largeur 160 cm").
// A null variant priceCents means "same price as the product".
// Legacy products may have variants with only color/size set, and legacy
// rows may omit `active` entirely — that means active.
//
// This module is pure (no React, no i18n import): display labels take the
// caller's translate function so the same code serves FR and EN and can be
// unit-tested with node --test (variant.test.js).

export const VARIANT_DIMENSIONS = ['color', 'size', 'material', 'quality'];

// Quality tiers. The backend stores standard/medium/premium; aliases cover
// the cheap/medium/expensive wording vendors also use, in either case.
const QUALITY_ALIASES = {
  standard: 'standard',
  cheap: 'standard',
  economique: 'standard',
  économique: 'standard',
  medium: 'medium',
  moyen: 'medium',
  moyenne: 'medium',
  premium: 'premium',
  expensive: 'premium',
  haut: 'premium',
  haute: 'premium',
};

// i18n source strings for the three tiers (see src/i18n/fr.json).
export const QUALITY_LABELS = {
  standard: 'Standard quality',
  medium: 'Medium quality',
  premium: 'Premium quality',
};

export function normalizeQuality(value) {
  if (!value) return '';
  const key = String(value).trim().toLowerCase();
  return QUALITY_ALIASES[key] || key;
}

export function qualityLabel(value, translate) {
  const key = normalizeQuality(value);
  if (!key) return '';
  const source = QUALITY_LABELS[key];
  if (!source) return String(value).trim();
  return translate ? translate(source) : source;
}

export function productKind(product) {
  return String(product?.productKind || 'STANDARD').toUpperCase();
}

export function isFabric(product) {
  return productKind(product) === 'FABRIC';
}

export function isReadyMade(product) {
  return productKind(product) === 'READY_MADE';
}

export function variantsOf(product) {
  return Array.isArray(product?.variants) ? product.variants.filter(Boolean) : [];
}

export function hasVariants(product) {
  return variantsOf(product).length > 0;
}

// A variant the shopper can actually buy right now.
export function isVariantAvailable(variant) {
  if (!variant) return false;
  if (variant.active === false) return false;
  return typeof variant.stock === 'number' ? variant.stock > 0 : false;
}

export function variantStock(variant) {
  return typeof variant?.stock === 'number' ? variant.stock : 0;
}

// Unit price for a variant: its own price when priced, else the product's.
export function variantUnitPriceCents(product, variant) {
  if (variant && typeof variant.priceCents === 'number') return variant.priceCents;
  return typeof product?.priceCents === 'number' ? product.priceCents : 0;
}

// Unit price for a cart line (variant price wins). Order lines carry a
// priceCents snapshot taken at purchase time; those screens read the
// snapshot directly so a later price edit never rewrites a placed order,
// and a bare snapshot line (no product/variant) resolves to it here.
export function lineUnitPriceCents(item) {
  if (!item) return 0;
  if (typeof item.unitPriceCents === 'number') return item.unitPriceCents;
  const variant = item.variant || item.productVariant || null;
  if (variant && typeof variant.priceCents === 'number') return variant.priceCents;
  if (item.product) return variantUnitPriceCents(item.product, variant);
  return typeof item.priceCents === 'number' ? item.priceCents : 0;
}

// "From" price for product cards: the cheapest buyable variant when at
// least one variant carries its own price, else null (show product price).
// Sold-out/inactive rows don't set the from-price while a buyable row
// exists — advertising a price nobody can pay would be a false promise.
export function minVariantPriceCents(product) {
  const variants = variantsOf(product);
  const priced = variants.filter((v) => typeof v.priceCents === 'number');
  if (priced.length === 0) {
    // List payloads may precompute the from-price instead of shipping rows.
    if (typeof product?.minVariantPriceCents === 'number') return product.minVariantPriceCents;
    return null;
  }
  const buyable = variants.filter(isVariantAvailable);
  const pool = buyable.length > 0 ? buyable : variants.filter((v) => v.active !== false);
  const rows = pool.length > 0 ? pool : variants;
  return Math.min(...rows.map((v) => variantUnitPriceCents(product, v)));
}

// Total buyable stock across variants (card out-of-stock / low-stock).
export function availableVariantStock(product) {
  return variantsOf(product)
    .filter((v) => v.active !== false)
    .reduce((sum, v) => sum + Math.max(0, variantStock(v)), 0);
}

export function dimensionValue(variant, dimension) {
  if (!variant) return '';
  const raw = variant[dimension];
  if (raw === null || raw === undefined) return '';
  return dimension === 'quality' ? normalizeQuality(raw) : String(raw).trim();
}

// Dimensions actually present on this product, in picker order
// (colour → size/format → material → quality).
export function presentDimensions(variants) {
  return VARIANT_DIMENSIONS.filter((dim) => variants.some((v) => dimensionValue(v, dim)));
}

export function dimensionOptions(variants, dimension) {
  const seen = [];
  for (const v of variants) {
    const value = dimensionValue(v, dimension);
    if (value && !seen.includes(value)) seen.push(value);
  }
  // Quality reads cheapest → finest, whatever order rows arrived in.
  if (dimension === 'quality') {
    const order = ['standard', 'medium', 'premium'];
    seen.sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      return (ia === -1 ? order.length : ia) - (ib === -1 ? order.length : ib);
    });
  }
  return seen;
}

export function matchesPicks(variant, picks, dimensions) {
  return dimensions.every(
    (dim) => !picks?.[dim] || dimensionValue(variant, dim) === picks[dim],
  );
}

export function findVariant(variants, picks, dimensions) {
  return variants.find((v) => matchesPicks(v, picks, dimensions)) || null;
}

function bestOf(rows) {
  let best = null;
  for (const v of rows) {
    if (!best || variantStock(v) > variantStock(best)) best = v;
  }
  return best;
}

// Default selection: the buyable row with the most stock, so the PDP opens
// on a combination that exists and can be added to the cart immediately.
export function defaultVariant(variants) {
  if (!variants.length) return null;
  return bestOf(variants.filter(isVariantAvailable))
    || bestOf(variants.filter((v) => v.active !== false))
    || variants[0];
}

export function picksOf(variant, dimensions) {
  const picks = {};
  for (const dim of dimensions) picks[dim] = dimensionValue(variant, dim);
  return picks;
}

// Is `value` for `dimension` buyable given the picks of the dimensions
// BEFORE it in picker order? Upstream picks (colour) stay switchable;
// downstream combos that are sold out / inactive / not stocked are the
// greyed-out, disabled ones. Judging every dimension against ALL other
// picks would deadlock sparse matrices (Red/M + Blue/L only: neither
// Blue nor L could ever be tapped).
export function isOptionAvailable(variants, dimensions, dimension, value, picks) {
  const upstream = dimensions.slice(0, dimensions.indexOf(dimension));
  return variants.some(
    (v) => isVariantAvailable(v)
      && dimensionValue(v, dimension) === value
      && matchesPicks(v, picks, upstream),
  );
}

// Apply a tap on one dimension and snap the downstream picks to a buyable
// combination: keep the shopper's other choices when that exact combo is
// buyable, otherwise fall to the best-stocked buyable row matching the
// upstream picks + the new value. Returns the new picks object.
export function pickOption(variants, dimensions, dimension, value, picks) {
  const next = { ...picks, [dimension]: value };
  const exact = findVariant(variants, next, dimensions);
  if (exact && isVariantAvailable(exact)) return next;
  const upstream = dimensions.slice(0, dimensions.indexOf(dimension) + 1);
  const candidate = bestOf(
    variants.filter((v) => isVariantAvailable(v) && matchesPicks(v, next, upstream)),
  ) || bestOf(variants.filter((v) => matchesPicks(v, next, upstream)));
  return candidate ? picksOf(candidate, dimensions) : next;
}

// Human label for a chosen variant, e.g. "Rouge · M · Bazin · Qualité
// premium". Accepts a variant row or a cart/order line carrying one.
export function variantLabel(variantOrItem, translate) {
  const v = variantOrItem?.variant || variantOrItem?.productVariant || variantOrItem;
  if (!v || typeof v !== 'object') return '';
  if (typeof v.variantLabel === 'string' && v.variantLabel.trim()) return v.variantLabel.trim();
  const parts = [
    dimensionValue(v, 'color'),
    dimensionValue(v, 'size'),
    dimensionValue(v, 'material'),
    qualityLabel(v.quality, translate),
  ].filter(Boolean);
  return parts.join(' · ');
}

// Distinct colours (for card swatch dots), buyable colours first.
export function variantColors(product) {
  const variants = variantsOf(product);
  const colors = dimensionOptions(variants, 'color');
  return colors.sort((a, b) => {
    const aBuyable = variants.some((v) => dimensionValue(v, 'color') === a && isVariantAvailable(v));
    const bBuyable = variants.some((v) => dimensionValue(v, 'color') === b && isVariantAvailable(v));
    return Number(bBuyable) - Number(aBuyable);
  });
}

// --- Demographics -------------------------------------------------------
// product.audience: 'adult' | 'teenager' | 'children'
// product.gender:   'male' | 'female' | 'unisex'
// Either may be null (most non-clothes products). Aliases cover the
// spellings vendors/admins also produce, in either case.
export const AUDIENCES = ['adult', 'teenager', 'children'];
export const GENDERS = ['male', 'female', 'unisex'];

const AUDIENCE_ALIASES = {
  adult: 'adult', adults: 'adult', adulte: 'adult', adultes: 'adult',
  teenager: 'teenager', teenagers: 'teenager', teen: 'teenager', teens: 'teenager',
  adolescent: 'teenager', adolescents: 'teenager',
  children: 'children', child: 'children', kids: 'children', kid: 'children',
  enfant: 'children', enfants: 'children',
};
const GENDER_ALIASES = {
  male: 'male', man: 'male', men: 'male', homme: 'male', hommes: 'male',
  female: 'female', woman: 'female', women: 'female', femme: 'female', femmes: 'female',
  unisex: 'unisex', unisexe: 'unisex', mixte: 'unisex',
};

export const AUDIENCE_LABELS = {
  adult: 'Adults',
  teenager: 'Teenagers',
  children: 'Children',
};
export const GENDER_LABELS = {
  male: 'Men',
  female: 'Women',
  unisex: 'Unisex',
};

export function normalizeAudience(value) {
  if (!value) return '';
  return AUDIENCE_ALIASES[String(value).trim().toLowerCase()] || '';
}

export function normalizeGender(value) {
  if (!value) return '';
  return GENDER_ALIASES[String(value).trim().toLowerCase()] || '';
}

export function audienceLabel(value, translate) {
  const key = normalizeAudience(value);
  if (!key) return '';
  return translate ? translate(AUDIENCE_LABELS[key]) : AUDIENCE_LABELS[key];
}

export function genderLabel(value, translate) {
  const key = normalizeGender(value);
  if (!key) return '';
  return translate ? translate(GENDER_LABELS[key]) : GENDER_LABELS[key];
}

// "Adultes · Hommes" / "Children · Unisex"; '' when neither is set.
export function demographicLabel(product, translate) {
  return [
    audienceLabel(product?.audience, translate),
    genderLabel(product?.gender, translate),
  ].filter(Boolean).join(' · ');
}

// Does a product carry any of the selected variant colours? Colour
// filter matching is case-insensitive on the variant colour name.
export function productHasColor(product, colors) {
  if (!colors?.length) return true;
  const wanted = colors.map((c) => String(c).trim().toLowerCase());
  return variantsOf(product).some(
    (v) => wanted.includes(dimensionValue(v, 'color').toLowerCase()),
  );
}

// Colour options with counts, derived from a product list (used until
// the API ships a colours facet).
export function colorFacetsFromProducts(products) {
  const counts = new Map();
  for (const product of Array.isArray(products) ? products : []) {
    for (const color of variantColors(product)) {
      counts.set(color, (counts.get(color) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
