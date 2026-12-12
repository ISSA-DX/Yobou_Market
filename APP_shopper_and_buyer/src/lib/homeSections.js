// Home section model — pure logic, no React, unit-tested.
//
// Contract (GET /api/home):
//   { sections: [{ id, type, titleFr, titleEn, enabled, sortOrder,
//                  config, endsAt, products, categories, stores }],
//     categories, generatedAt }
//   type: hero | category_rail | deals | best_sellers | new_arrivals |
//         trusted_stores | trust
//   The payload may also carry top-level `slides[]` (marketing home
//   slides, see lib/homeSlides); they are attached to the hero section
//   here — inserting one after the category rail when the admin config
//   has no hero — so the carousel always receives them.
//
// Until that endpoint is deployed (Prisma `db push` pending) the home
// page must never break: when /api/home fails or returns an empty
// config, sections are derived client-side from the existing
// products/categories payloads and the placement flags already on
// each product (compareAtPriceCents, showOnDeals, showOnFlashDeals,
// showOnRecentDeals, showOnNewArrivals, showOnHome). Nothing here
// invents products, prices, ratings or countdowns: a countdown only
// exists when a section carries a future `endsAt` programmed by the
// admin, and empty product sections are hidden by the renderer.

export const SECTION_TYPES = [
  'hero',
  'category_rail',
  'deals',
  'best_sellers',
  'new_arrivals',
  'trusted_stores',
  'trust',
];

const PRODUCT_SECTION_TYPES = new Set(['deals', 'best_sellers', 'new_arrivals']);

export const isProductSection = (section) => PRODUCT_SECTION_TYPES.has(section?.type);

/** Real discount only: a compare-at price strictly above the price. */
export function discountPercent(product) {
  const compareAt = product?.compareAtPriceCents;
  const price = product?.priceCents;
  if (typeof compareAt !== 'number' || typeof price !== 'number') return 0;
  if (compareAt <= price || compareAt <= 0) return 0;
  return Math.round(((compareAt - price) / compareAt) * 100);
}

export const isDealProduct = (product) =>
  discountPercent(product) > 0 && product?.showOnDeals !== false;

const isSellable = (product) =>
  product
  && (typeof product.stock !== 'number' || product.stock > 0)
  && (!product.status || product.status === 'LIVE');

const createdAtMs = (product) => {
  const ms = new Date(product?.createdAt || 0).getTime();
  return Number.isNaN(ms) ? 0 : ms;
};

const byNewest = (a, b) => createdAtMs(b) - createdAtMs(a);

// Sales volume when the API provides it; otherwise real review/rating
// signals, then recency. Never a fabricated "sold" number.
function popularityScore(product) {
  const sales = [product?.soldCount, product?.salesCount, product?.unitsSold, product?.orderCount]
    .find((v) => typeof v === 'number' && v > 0) || 0;
  const reviews = typeof product?.reviewCount === 'number' ? product.reviewCount : 0;
  const rating = typeof product?.rating === 'number' ? product.rating : 0;
  return sales * 1000 + reviews * 10 + rating;
}

/**
 * Countdown parts for a programmed end time.
 * Returns null unless `endsAt` is a valid date strictly in the future —
 * the UI shows no timer at all in that case (no end-of-day fallback).
 */
export function countdownParts(endsAt, now = Date.now()) {
  if (!endsAt) return null;
  const end = new Date(endsAt).getTime();
  if (Number.isNaN(end) || end <= now) return null;
  const totalMs = end - now;
  const totalSeconds = Math.floor(totalMs / 1000);
  return {
    totalMs,
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
}

export const hasFutureEnd = (section, now = Date.now()) =>
  countdownParts(section?.endsAt ?? section?.config?.endsAt, now) !== null;

/** Trusted stores derived from real product vendors (fallback path). */
export function deriveStores(products = []) {
  const byId = new Map();
  for (const product of products) {
    const vendor = product?.vendor;
    const id = vendor?.id || product?.vendorId;
    const businessName = vendor?.businessName || product?.vendorName;
    if (!id || !businessName) continue;
    const store = byId.get(id) || {
      id,
      businessName,
      logoUrl: vendor?.logoUrl || null,
      bannerUrl: vendor?.bannerUrl || null,
      description: vendor?.description || null,
      productCount: 0,
      dealCount: 0,
    };
    store.productCount += 1;
    if (isDealProduct(product)) store.dealCount += 1;
    byId.set(id, store);
  }
  return [...byId.values()].sort((a, b) => b.productCount - a.productCount);
}

function sortCategories(categories = []) {
  return [...categories].sort((a, b) => {
    const orderA = typeof a?.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
    const orderB = typeof b?.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
    if (orderA !== orderB) return orderA - orderB;
    return Number(Boolean(b?.featured)) - Number(Boolean(a?.featured));
  });
}

/**
 * Client-side sections from the existing catalogue payloads.
 * Order matches the approved design: categories, hero, deals,
 * best sellers, new arrivals, trusted stores, trust strip.
 * `endsAt` is always null here — only the admin API can program one.
 */
export function deriveHomeSections({ products = [], categories = [], stores = null } = {}) {
  const sellable = (Array.isArray(products) ? products : []).filter(isSellable);
  const cats = sortCategories(Array.isArray(categories) ? categories : []);

  const deals = sellable
    .filter(isDealProduct)
    .sort((a, b) => {
      // Admin/seller-curated deal surfaces lead, then biggest discount.
      const curated = (p) => Number(Boolean(p.showOnFlashDeals)) * 2 + Number(Boolean(p.showOnRecentDeals));
      return curated(b) - curated(a) || discountPercent(b) - discountPercent(a) || byNewest(a, b);
    })
    .slice(0, 10);

  const bestSellers = sellable
    .filter((p) => p.showOnHome !== false)
    .sort((a, b) => popularityScore(b) - popularityScore(a) || byNewest(a, b))
    .slice(0, 8);

  const newArrivals = sellable
    .filter((p) => p.showOnNewArrivals !== false)
    .sort(byNewest)
    .slice(0, 10);

  const trustedStores = Array.isArray(stores) && stores.length ? stores : deriveStores(sellable);

  const base = { enabled: true, titleFr: null, titleEn: null, config: {}, endsAt: null };
  return [
    { ...base, id: 'fallback-category-rail', type: 'category_rail', sortOrder: 10, categories: cats, products: [], stores: [] },
    { ...base, id: 'fallback-hero', type: 'hero', sortOrder: 20, categories: [], products: deals.slice(0, 3), stores: [] },
    { ...base, id: 'fallback-deals', type: 'deals', sortOrder: 30, categories: [], products: deals, stores: [] },
    { ...base, id: 'fallback-best-sellers', type: 'best_sellers', sortOrder: 40, categories: [], products: bestSellers, stores: [] },
    { ...base, id: 'fallback-new-arrivals', type: 'new_arrivals', sortOrder: 50, categories: [], products: newArrivals, stores: [] },
    { ...base, id: 'fallback-trusted-stores', type: 'trusted_stores', sortOrder: 60, categories: [], products: [], stores: trustedStores },
    { ...base, id: 'fallback-trust', type: 'trust', sortOrder: 70, categories: [], products: [], stores: [] },
  ];
}

function normalizeSection(section, index) {
  if (!section || !SECTION_TYPES.includes(section.type)) return null;
  if (section.enabled === false) return null;
  return {
    ...section,
    id: section.id ?? `section-${section.type}-${index}`,
    sortOrder: typeof section.sortOrder === 'number' ? section.sortOrder : index,
    config: section.config && typeof section.config === 'object' ? section.config : {},
    endsAt: section.endsAt ?? section.config?.endsAt ?? null,
    products: Array.isArray(section.products) ? section.products : [],
    categories: Array.isArray(section.categories) ? section.categories : [],
    stores: Array.isArray(section.stores) ? section.stores : [],
  };
}

function attachSlides(sections, slides) {
  if (!slides.length) return sections;
  if (sections.some((s) => s.type === 'hero')) {
    return sections.map((s) => (s.type === 'hero' ? { ...s, slides } : s));
  }
  const hero = {
    id: 'api-slides-hero', type: 'hero', enabled: true, titleFr: null,
    titleEn: null, config: {}, endsAt: null, products: [], categories: [],
    stores: [], slides, sortOrder: 0,
  };
  const railIndex = sections.findIndex((s) => s.type === 'category_rail');
  const next = [...sections];
  next.splice(railIndex >= 0 ? railIndex + 1 : 0, 0, hero);
  return next;
}

/**
 * Merge an /api/home payload with the client-side fallback.
 * - No payload / no usable enabled sections → full fallback.
 * - Admin sections are respected (order, enabled, titles, endsAt).
 * - A category rail / trusted-stores section the API left unresolved
 *   is filled from the fallback data so it never renders blank.
 * - If the API resolved no products for ANY product section while the
 *   catalogue clearly has some (endpoint live before its data is),
 *   matching fallback products fill those sections. When the admin
 *   resolved at least one product section, empty ones stay empty
 *   (deliberate curation) and are hidden by the renderer.
 */
export function normalizeHomeSections(payload, fallbackData = {}) {
  const payloadSlides = Array.isArray(payload?.slides)
    ? payload.slides.filter((s) => s && typeof s === 'object')
    : [];
  const fallbackSections = deriveHomeSections(fallbackData);
  const fallbackByType = new Map(fallbackSections.map((s) => [s.type, s]));
  const fallbackCategories = fallbackByType.get('category_rail')?.categories || [];

  const apiSections = Array.isArray(payload?.sections)
    ? payload.sections.map(normalizeSection).filter(Boolean)
    : [];

  if (apiSections.length === 0) {
    return {
      sections: attachSlides(fallbackSections, payloadSlides),
      slides: payloadSlides,
      categories: Array.isArray(payload?.categories) && payload.categories.length
        ? sortCategories(payload.categories)
        : fallbackCategories,
      source: 'fallback',
    };
  }

  const anyResolvedProducts = apiSections.some(
    (s) => isProductSection(s) && s.products.length > 0,
  );
  const fallbackHasProducts = fallbackSections.some(
    (s) => isProductSection(s) && s.products.length > 0,
  );

  const sections = apiSections
    .map((section) => {
      const fallback = fallbackByType.get(section.type);
      if (!fallback) return section;
      if (section.type === 'category_rail' && section.categories.length === 0) {
        return { ...section, categories: fallback.categories };
      }
      if (section.type === 'trusted_stores' && section.stores.length === 0) {
        return { ...section, stores: fallback.stores };
      }
      if (section.type === 'hero' && section.products.length === 0
        && !payloadSlides.length && !section.config?.slides?.length) {
        return { ...section, products: fallback.products };
      }
      if (isProductSection(section) && section.products.length === 0
        && !anyResolvedProducts && fallbackHasProducts) {
        return { ...section, products: fallback.products };
      }
      return section;
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return {
    sections: attachSlides(sections, payloadSlides),
    slides: payloadSlides,
    categories: Array.isArray(payload?.categories) && payload.categories.length
      ? sortCategories(payload.categories)
      : fallbackCategories,
    source: 'api',
  };
}

/** Admin free title for the current language, else the i18n default. */
export function sectionTitle(section, language, defaultTitle) {
  const config = section?.config || {};
  const preferred = language === 'en'
    ? section?.titleEn || config.titleEn || section?.titleFr || config.titleFr
    : section?.titleFr || config.titleFr || section?.titleEn || config.titleEn;
  return typeof preferred === 'string' && preferred.trim() ? preferred.trim() : defaultTitle;
}
