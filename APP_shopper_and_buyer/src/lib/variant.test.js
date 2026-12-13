// Clothes-variant helper tests (node --test, no dependencies).
// Run: npm run test:unit
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isFabric,
  isVariantAvailable,
  variantUnitPriceCents,
  lineUnitPriceCents,
  minVariantPriceCents,
  presentDimensions,
  dimensionOptions,
  defaultVariant,
  picksOf,
  isOptionAvailable,
  pickOption,
  variantLabel,
  qualityLabel,
} from './variant.js';

const fr = (s) => ({
  'Standard quality': 'Qualité standard',
  'Medium quality': 'Qualité moyenne',
  'Premium quality': 'Qualité premium',
}[s] || s);

// Bazin fabric: colour × format × material × quality, sparse matrix.
const fabric = {
  id: 'p1',
  productKind: 'FABRIC',
  priceCents: 5000,
  variants: [
    { id: 'v1', color: 'Rouge', size: '6 yards', material: 'Bazin', quality: 'standard', priceCents: 4500, stock: 10, active: true },
    { id: 'v2', color: 'Rouge', size: '6 yards', material: 'Bazin', quality: 'premium', priceCents: 9000, stock: 2, active: true },
    { id: 'v3', color: 'Bleu', size: '3 yards', material: 'Bazin', quality: 'medium', priceCents: null, stock: 7, active: true },
    { id: 'v4', color: 'Bleu', size: '6 yards', material: 'Wax', quality: 'standard', priceCents: 3000, stock: 0, active: true },
    { id: 'v5', color: 'Vert', size: '6 yards', material: 'Bazin', quality: 'standard', priceCents: 1000, stock: 5, active: false },
  ],
};

test('fabric kind + availability honour active/stock', () => {
  assert.equal(isFabric(fabric), true);
  assert.equal(isFabric({ productKind: 'READY_MADE' }), false);
  assert.equal(isVariantAvailable(fabric.variants[0]), true);
  assert.equal(isVariantAvailable(fabric.variants[3]), false); // sold out
  assert.equal(isVariantAvailable(fabric.variants[4]), false); // inactive
  assert.equal(isVariantAvailable({ stock: 3 }), true); // legacy: no active flag
});

test('unit price falls back to product price when variant unpriced', () => {
  assert.equal(variantUnitPriceCents(fabric, fabric.variants[1]), 9000);
  assert.equal(variantUnitPriceCents(fabric, fabric.variants[2]), 5000);
  assert.equal(variantUnitPriceCents(fabric, null), 5000);
  assert.equal(lineUnitPriceCents({ product: fabric, variant: fabric.variants[1] }), 9000);
  // Bare order-snapshot line resolves to the snapshot.
  assert.equal(lineUnitPriceCents({ priceCents: 8000 }), 8000);
});

test('from-price is cheapest buyable variant, ignoring sold-out/inactive', () => {
  // 1000 inactive and 3000 sold out must not set the advertised price.
  assert.equal(minVariantPriceCents(fabric), 4500);
  assert.equal(minVariantPriceCents({ priceCents: 5000, variants: [{ priceCents: null, stock: 1 }] }), null);
  assert.equal(minVariantPriceCents({ priceCents: 5000 }), null);
  assert.equal(minVariantPriceCents({ priceCents: 5000, minVariantPriceCents: 4000 }), 4000);
});

test('dimensions/options in picker order, quality cheapest first', () => {
  const dims = presentDimensions(fabric.variants);
  assert.deepEqual(dims, ['color', 'size', 'material', 'quality']);
  assert.deepEqual(dimensionOptions(fabric.variants, 'quality'), ['standard', 'medium', 'premium']);
  assert.deepEqual(presentDimensions([{ color: 'Noir', size: 'M' }]), ['color', 'size']);
});

test('default variant is best-stocked buyable row', () => {
  assert.equal(defaultVariant(fabric.variants).id, 'v1');
});

test('downstream sold-out combos unavailable, upstream stays switchable', () => {
  const dims = presentDimensions(fabric.variants);
  const picks = picksOf(fabric.variants[0], dims); // Rouge/6 yards/Bazin/standard
  // Medium does not exist for Rouge+6 yards+Bazin → disabled combo.
  assert.equal(isOptionAvailable(fabric.variants, dims, 'quality', 'medium', picks), false);
  assert.equal(isOptionAvailable(fabric.variants, dims, 'quality', 'premium', picks), true);
  // Bleu stays tappable even though Bleu+6 yards is sold out (no deadlock).
  assert.equal(isOptionAvailable(fabric.variants, dims, 'color', 'Bleu', picks), true);
  // Vert exists only inactive → disabled.
  assert.equal(isOptionAvailable(fabric.variants, dims, 'color', 'Vert', picks), false);
  // 3 yards unavailable for Rouge, available once Bleu is picked.
  assert.equal(isOptionAvailable(fabric.variants, dims, 'size', '3 yards', picks), false);
});

test('picking a colour snaps downstream picks to a buyable combo', () => {
  const dims = presentDimensions(fabric.variants);
  const picks = picksOf(fabric.variants[0], dims);
  const next = pickOption(fabric.variants, dims, 'color', 'Bleu', picks);
  assert.deepEqual(next, { color: 'Bleu', size: '3 yards', material: 'Bazin', quality: 'medium' });
  // Keeping a still-buyable combo untouched.
  const premium = pickOption(fabric.variants, dims, 'quality', 'premium', picks);
  assert.deepEqual(premium, { ...picks, quality: 'premium' });
});

test('labels include material + quality, FR/EN, aliases normalised', () => {
  assert.equal(
    variantLabel(fabric.variants[1], fr),
    'Rouge · 6 yards · Bazin · Qualité premium',
  );
  assert.equal(variantLabel({ variant: fabric.variants[0] }), 'Rouge · 6 yards · Bazin · Standard quality');
  assert.equal(qualityLabel('PREMIUM', fr), 'Qualité premium');
  assert.equal(qualityLabel('cheap', fr), 'Qualité standard');
  assert.equal(variantLabel(null), '');
  assert.equal(variantLabel({ color: 'Noir', size: 'M' }), 'Noir · M');
});

import {
  normalizeAudience, normalizeGender, demographicLabel,
  productHasColor, colorFacetsFromProducts,
} from './variant.js';

test('demographics normalise + label FR/EN', () => {
  const frDemo = (s) => ({
    Adults: 'Adultes', Teenagers: 'Adolescents', Children: 'Enfants',
    Men: 'Hommes', Women: 'Femmes', Unisex: 'Unisexe',
  }[s] || s);
  assert.equal(normalizeAudience('TEENAGER'), 'teenager');
  assert.equal(normalizeAudience('kids'), 'children');
  assert.equal(normalizeAudience(''), '');
  assert.equal(normalizeGender('Female'), 'female');
  assert.equal(normalizeGender('unisexe'), 'unisex');
  assert.equal(demographicLabel({ audience: 'adult', gender: 'male' }, frDemo), 'Adultes · Hommes');
  assert.equal(demographicLabel({ audience: 'children', gender: 'unisex' }), 'Children · Unisex');
  assert.equal(demographicLabel({}), '');
  assert.equal(demographicLabel(null), '');
});

test('colour filter matching + facets from products', () => {
  assert.equal(productHasColor(fabric, ['bleu']), true);
  assert.equal(productHasColor(fabric, ['Noir']), false);
  assert.equal(productHasColor(fabric, []), true);
  assert.deepEqual(colorFacetsFromProducts([fabric]), [
    { name: 'Bleu', count: 1 },
    { name: 'Rouge', count: 1 },
    { name: 'Vert', count: 1 },
  ]);
});
