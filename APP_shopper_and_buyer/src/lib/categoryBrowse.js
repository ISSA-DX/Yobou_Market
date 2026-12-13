// Category browsing logic — pure, unit-tested.
//
// Powers the Categories page filter chips (Tout / Populaires /
// Promotions / Nouveautés / Boutiques locales) and the category-page
// Trier / Filtres / Promos toolbar. Counts come only from real
// catalogue data: a chip with nothing behind it yields an honest
// empty state in the UI, never invented numbers.
import { discountPercent, isDealProduct } from './homeSections.js';

export const CATEGORY_CHIPS = ['all', 'popular', 'promotions', 'new', 'local'];

const norm = (value) => String(value || '')
  .toLowerCase()
  .normalize('NFKD')
  .replace(/[̀-ͯ]/g, '');

/**
 * Per-category real counts derived from the product list.
 * Keyed by category name (products carry `category` as a name), with
 * the category's own `productCount` kept as the authoritative total.
 */
export function categoryStats(categories = [], products = []) {
  const stats = new Map();
  for (const category of Array.isArray(categories) ? categories : []) {
    if (!category?.name) continue;
    stats.set(category.name, {
      productCount: typeof category.productCount === 'number' ? category.productCount : 0,
      dealCount: 0,
      newCount: 0,
      storeIds: new Set(),
    });
  }
  for (const product of Array.isArray(products) ? products : []) {
    const entry = stats.get(product?.category);
    if (!entry) continue;
    if (isDealProduct(product)) entry.dealCount += 1;
    if (product.showOnNewArrivals !== false) entry.newCount += 1;
    const vendorId = product.vendor?.id || product.vendorId;
    if (vendorId) entry.storeIds.add(vendorId);
    // Pinned into extra categories counts there too.
    for (const pin of Array.isArray(product.extraCategories) ? product.extraCategories : []) {
      const pinned = stats.get(pin?.name);
      if (!pinned || pin.name === product.category) continue;
      if (isDealProduct(product)) pinned.dealCount += 1;
      if (product.showOnNewArrivals !== false) pinned.newCount += 1;
      if (vendorId) pinned.storeIds.add(vendorId);
    }
  }
  for (const entry of stats.values()) entry.storeCount = entry.storeIds.size;
  return stats;
}

/**
 * Filter + order category tiles for the search box and chips.
 * `labelOf(name)` lets the UI search the translated label too.
 * - popular: every tile, most products first (featured breaks ties)
 * - promotions / new / local: only tiles with real backing data,
 *   ordered by that count. Empty result is a real answer.
 */
export function filterCategories(categories = [], { query = '', chip = 'all', stats = new Map(), labelOf = (n) => n } = {}) {
  const q = norm(query.trim());
  let tiles = [...(Array.isArray(categories) ? categories : [])].filter((c) => c?.name);
  if (q) {
    tiles = tiles.filter((category) => {
      const haystacks = [
        category.name,
        labelOf(category.name),
        category.tagline,
        ...(Array.isArray(category.subcategories) ? category.subcategories : []).flatMap((s) => [s?.name, labelOf(s?.name)]),
      ];
      return haystacks.some((h) => norm(h).includes(q));
    });
  }
  const stat = (category) => stats.get(category.name)
    || { productCount: category.productCount || 0, dealCount: 0, newCount: 0, storeCount: 0 };
  const byCount = (key) => (a, b) =>
    (stat(b)[key] || 0) - (stat(a)[key] || 0)
    || Number(Boolean(b.featured)) - Number(Boolean(a.featured));

  switch (chip) {
    case 'popular':
      return tiles.sort(byCount('productCount'));
    case 'promotions':
      return tiles.filter((c) => stat(c).dealCount > 0).sort(byCount('dealCount'));
    case 'new':
      return tiles.filter((c) => stat(c).newCount > 0).sort(byCount('newCount'));
    case 'local':
      return tiles.filter((c) => stat(c).storeCount > 0).sort(byCount('storeCount'));
    default:
      return tiles.sort((a, b) => {
        const orderA = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
        const orderB = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
        return orderA - orderB || Number(Boolean(b.featured)) - Number(Boolean(a.featured));
      });
  }
}

/** Subcategory matches for the Categories search box. */
export function subcategoryMatches(categories = [], query = '', labelOf = (n) => n) {
  const q = norm(query.trim());
  if (!q) return [];
  const matches = [];
  for (const category of Array.isArray(categories) ? categories : []) {
    for (const sub of Array.isArray(category?.subcategories) ? category.subcategories : []) {
      if (sub?.name && (norm(sub.name).includes(q) || norm(labelOf(sub.name)).includes(q))) {
        matches.push({ category, sub });
      }
    }
  }
  return matches;
}

const createdAtMs = (p) => {
  const ms = new Date(p?.createdAt || 0).getTime();
  return Number.isNaN(ms) ? 0 : ms;
};

/** Client-side sort matching the server's sort keys. */
export function sortProducts(products = [], sort = 'featured') {
  const list = [...(Array.isArray(products) ? products : [])].filter(Boolean);
  switch (sort) {
    case 'newest':
      return list.sort((a, b) => createdAtMs(b) - createdAtMs(a));
    case 'price-asc':
      return list.sort((a, b) => (a.priceCents || 0) - (b.priceCents || 0));
    case 'price-desc':
      return list.sort((a, b) => (b.priceCents || 0) - (a.priceCents || 0));
    case 'name-asc':
      return list.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    default: // featured: real deals first, then newest
      return list.sort((a, b) =>
        discountPercent(b) - discountPercent(a) || createdAtMs(b) - createdAtMs(a));
  }
}

/**
 * Client-side grid filtering for the Promos toggle (the products API
 * has no promo-only parameter) and the in-rayon search/filters when
 * they are combined with it. `band` is { min, max } in priceCents.
 */
export function filterProducts(products = [], { query = '', promoOnly = false, inStockOnly = false, band = null } = {}) {
  const q = norm(query.trim());
  return (Array.isArray(products) ? products : []).filter((product) => {
    if (!product) return false;
    if (promoOnly && !isDealProduct(product)) return false;
    if (inStockOnly && !(typeof product.stock === 'number' && product.stock > 0)) return false;
    if (band) {
      const price = product.priceCents || 0;
      if (band.min != null && price < band.min) return false;
      if (band.max != null && price >= band.max) return false;
    }
    if (q && !norm(`${product.name || ''} ${product.subcategory || ''} ${product.brand || ''}`).includes(q)) {
      return false;
    }
    return true;
  });
}
