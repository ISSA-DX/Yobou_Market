// Unit tests for home section derivation / countdown / category chips.
// Run: npm run test:unit  (Node built-in runner, no new dependencies)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countdownParts,
  deriveHomeSections,
  hasFutureEnd,
  normalizeHomeSections,
  sectionTitle,
} from './homeSections.js';
import {
  categoryStats,
  filterCategories,
  filterProducts,
  sortProducts,
} from './categoryBrowse.js';

const product = (overrides = {}) => ({
  id: 'p1',
  name: 'Produit',
  priceCents: 1000,
  compareAtPriceCents: null,
  stock: 10,
  status: 'LIVE',
  category: 'Phones',
  createdAt: '2026-12-01T00:00:00.000Z',
  ...overrides,
});

test('countdown only exists for a future programmed end', () => {
  const now = Date.parse('2026-12-13T08:00:00.000Z');
  assert.equal(countdownParts(null, now), null);
  assert.equal(countdownParts('not-a-date', now), null);
  assert.equal(countdownParts('2026-12-13T07:59:59.000Z', now), null);
  assert.equal(countdownParts('2026-12-13T08:00:00.000Z', now), null);
  assert.deepEqual(
    (({ days, hours, minutes, seconds }) => ({ days, hours, minutes, seconds }))(
      countdownParts('2026-12-14T09:02:03.000Z', now),
    ),
    { days: 1, hours: 1, minutes: 2, seconds: 3 },
  );
  assert.equal(hasFutureEnd({ endsAt: null, config: {} }, now), false);
  assert.equal(hasFutureEnd({ config: { endsAt: '2026-12-20T00:00:00.000Z' } }, now), true);
});

test('fallback derivation uses real flags and never invents a countdown', () => {
  const products = [
    product({ id: 'deal', compareAtPriceCents: 2000 }),
    product({ id: 'hidden-deal', compareAtPriceCents: 2000, showOnDeals: false }),
    product({ id: 'flash', compareAtPriceCents: 1250, showOnFlashDeals: true }),
    product({ id: 'fresh', createdAt: '2026-12-12T00:00:00.000Z' }),
    product({ id: 'not-new', showOnNewArrivals: false, createdAt: '2026-12-12T00:00:00.000Z' }),
    product({ id: 'sold-out', stock: 0, compareAtPriceCents: 5000 }),
    product({ id: 'draft', status: 'DRAFT', compareAtPriceCents: 5000 }),
  ];
  const sections = deriveHomeSections({ products, categories: [{ name: 'Phones', slug: 'phones' }] });
  const byType = Object.fromEntries(sections.map((s) => [s.type, s]));

  assert.deepEqual(
    sections.map((s) => s.type),
    ['category_rail', 'hero', 'deals', 'best_sellers', 'new_arrivals', 'trusted_stores', 'trust'],
  );
  // Curated flash deal leads, then biggest discount; opted-out, sold-out
  // and non-live products never appear.
  assert.deepEqual(byType.deals.products.map((p) => p.id), ['flash', 'deal']);
  assert.equal(byType.deals.endsAt, null);
  assert.ok(!byType.new_arrivals.products.some((p) => p.id === 'not-new'));
  assert.equal(byType.new_arrivals.products[0].id, 'fresh');
  assert.ok(!byType.best_sellers.products.some((p) => ['sold-out', 'draft'].includes(p.id)));
});

test('empty catalogue derives empty product sections (renderer hides them)', () => {
  const sections = deriveHomeSections({ products: [], categories: [] });
  for (const section of sections) {
    assert.deepEqual(section.products, []);
    assert.deepEqual(section.stores, []);
  }
});

test('trusted stores derive only from real vendors', () => {
  const sections = deriveHomeSections({
    products: [
      product({ id: 'a', vendorId: 'v1', vendor: { id: 'v1', businessName: 'Boutique A' } }),
      product({ id: 'b', vendorId: 'v1', vendor: { id: 'v1', businessName: 'Boutique A' }, compareAtPriceCents: 2000 }),
      product({ id: 'c' }),
    ],
    categories: [],
  });
  const stores = sections.find((s) => s.type === 'trusted_stores').stores;
  assert.equal(stores.length, 1);
  assert.equal(stores[0].businessName, 'Boutique A');
  assert.equal(stores[0].productCount, 2);
  assert.equal(stores[0].dealCount, 1);
});

test('normalize: missing/empty /api/home config falls back fully', () => {
  const fallbackData = { products: [product()], categories: [{ name: 'Phones', slug: 'phones' }] };
  for (const payload of [null, undefined, {}, { sections: [] }, { sections: [{ type: 'deals', enabled: false }] }, { sections: [{ type: 'unknown' }] }]) {
    const result = normalizeHomeSections(payload, fallbackData);
    assert.equal(result.source, 'fallback');
    assert.equal(result.sections.length, 7);
    assert.equal(result.categories[0].slug, 'phones');
  }
});

test('normalize: admin order/titles/endsAt respected, unresolved rail filled', () => {
  const payload = {
    sections: [
      { id: 's2', type: 'deals', titleFr: 'Offres du jour', titleEn: "Today's deals", enabled: true, sortOrder: 2, endsAt: '2026-12-20T00:00:00.000Z', products: [product({ id: 'x', compareAtPriceCents: 2000 })] },
      { id: 's1', type: 'category_rail', enabled: true, sortOrder: 1, categories: [] },
      { id: 's3', type: 'trust', enabled: false, sortOrder: 3 },
    ],
    categories: [{ name: 'Phones', slug: 'phones' }],
  };
  const result = normalizeHomeSections(payload, {
    products: [product({ id: 'fallback-product' })],
    categories: [{ name: 'Phones', slug: 'phones' }],
  });
  assert.equal(result.source, 'api');
  assert.deepEqual(result.sections.map((s) => s.type), ['category_rail', 'deals']);
  assert.equal(result.sections[0].categories[0].slug, 'phones');
  // Admin resolved deals: fallback products must not leak in.
  assert.deepEqual(result.sections[1].products.map((p) => p.id), ['x']);
  assert.equal(sectionTitle(result.sections[1], 'fr', 'Offres'), 'Offres du jour');
  assert.equal(sectionTitle(result.sections[1], 'en', 'Deals'), "Today's deals");
});

test('normalize: API live but no products resolved anywhere → fallback fills', () => {
  const payload = {
    sections: [{ id: 's1', type: 'deals', enabled: true, sortOrder: 1, products: [] }],
    categories: [],
  };
  const result = normalizeHomeSections(payload, {
    products: [product({ id: 'real-deal', compareAtPriceCents: 2000 })],
    categories: [],
  });
  assert.deepEqual(result.sections[0].products.map((p) => p.id), ['real-deal']);
});

test('category chips filter/sort on real counts only', () => {
  const categories = [
    { name: 'Phones', slug: 'phones', productCount: 3, subcategories: [{ name: 'Chargers', slug: 'chargers' }] },
    { name: 'Fashion', slug: 'fashion', productCount: 9, subcategories: [] },
    { name: 'Toys', slug: 'toys', productCount: 0, subcategories: [] },
  ];
  const products = [
    product({ id: 'a', category: 'Phones', compareAtPriceCents: 2000, vendorId: 'v1' }),
    product({ id: 'b', category: 'Phones', showOnNewArrivals: false, vendorId: 'v2' }),
    product({ id: 'c', category: 'Fashion', showOnNewArrivals: false }),
  ];
  const stats = categoryStats(categories, products);
  assert.equal(stats.get('Phones').dealCount, 1);
  assert.equal(stats.get('Phones').storeCount, 2);

  const names = (chip, query = '') =>
    filterCategories(categories, { chip, query, stats }).map((c) => c.name);
  assert.deepEqual(names('popular'), ['Fashion', 'Phones', 'Toys']);
  assert.deepEqual(names('promotions'), ['Phones']);
  assert.deepEqual(names('new'), ['Phones']);
  assert.deepEqual(names('local'), ['Phones']);
  assert.deepEqual(names('all', 'chargers'), ['Phones']);
  assert.deepEqual(names('all', 'introuvable'), []);
});

test('promo toggle + sort for the category grid', () => {
  const products = [
    product({ id: 'cheap', priceCents: 500 }),
    product({ id: 'promo', priceCents: 800, compareAtPriceCents: 1600 }),
    product({ id: 'hidden-promo', priceCents: 700, compareAtPriceCents: 1400, showOnDeals: false }),
    product({ id: 'out', priceCents: 100, compareAtPriceCents: 200, stock: 0 }),
  ];
  assert.deepEqual(
    filterProducts(products, { promoOnly: true, inStockOnly: true }).map((p) => p.id),
    ['promo'],
  );
  assert.deepEqual(
    sortProducts(products, 'price-asc').map((p) => p.id),
    ['out', 'cheap', 'hidden-promo', 'promo'],
  );
  assert.deepEqual(
    sortProducts(products, 'price-desc').map((p) => p.id),
    ['promo', 'hidden-promo', 'cheap', 'out'],
  );
});

test('normalize: API slides attach to hero, or insert one after the rail', () => {
  const slides = [{ id: 'slide-1', type: 'lifestyle', titleFr: 'Bonjour', titleEn: 'Hello' }];
  const withHero = normalizeHomeSections({
    sections: [
      { id: 'h', type: 'hero', enabled: true, sortOrder: 1, products: [] },
      { id: 'd', type: 'deals', enabled: true, sortOrder: 2, products: [] },
    ],
    slides,
  }, { products: [], categories: [] });
  assert.deepEqual(withHero.slides, slides);
  assert.deepEqual(
    withHero.sections.find((s) => s.type === 'hero').slides,
    slides,
  );

  const withoutHero = normalizeHomeSections({
    sections: [
      { id: 'd', type: 'deals', enabled: true, sortOrder: 2, products: [] },
      { id: 'r', type: 'category_rail', enabled: true, sortOrder: 1, categories: [] },
    ],
    slides,
  }, { products: [], categories: [] });
  assert.deepEqual(
    withoutHero.sections.map((s) => s.type),
    ['category_rail', 'hero', 'deals'],
  );
  assert.deepEqual(withoutHero.sections[1].slides, slides);

  // Slides with no usable sections: fallback layout, slides on its hero.
  const fallback = normalizeHomeSections({ slides }, { products: [], categories: [] });
  assert.equal(fallback.source, 'fallback');
  assert.deepEqual(
    fallback.sections.find((s) => s.type === 'hero').slides,
    slides,
  );

  // No slides in payload: unchanged behaviour, empty list reported.
  const none = normalizeHomeSections(null, { products: [], categories: [] });
  assert.deepEqual(none.slides, []);
  assert.equal(none.sections.find((s) => s.type === 'hero').slides, undefined);
});
