// Home page composition — GET /api/home resolution.
//
// The shopper home is a list of sections. Admins customise them via
// HomeSection rows (/api/admin/home-sections); when no row exists the
// built-in defaults below are served, so a fresh install needs no seed
// and never shows fake products — an empty catalogue simply resolves
// to sections with empty `products` (the shopper renders empty states).
//
// Everything is read live from Product/Category/Vendor/Deal on every
// request (no cache), so an admin product edit flows to every section
// immediately.
const { prisma } = require('../prisma');
const { SELLABLE } = require('./sellable');
const { PRODUCT_INCLUDE, formatProduct, parseJson, isInternalLink } = require('./merch');

const DEFAULT_SECTIONS = [
  { type: 'hero', titleFr: 'À la une', titleEn: 'Featured', config: {} },
  { type: 'category_rail', titleFr: 'Catégories', titleEn: 'Categories', config: {} },
  { type: 'deals', titleFr: 'Offres du jour', titleEn: "Today's deals", config: { maxItems: 12 } },
  { type: 'best_sellers', titleFr: 'Meilleures ventes', titleEn: 'Best sellers', config: { maxItems: 12 } },
  { type: 'new_arrivals', titleFr: 'Nouveautés', titleEn: 'New arrivals', config: { maxItems: 12 } },
  { type: 'trusted_stores', titleFr: 'Boutiques de confiance', titleEn: 'Trusted stores', config: { maxItems: 12 } },
  { type: 'trust', titleFr: 'Pourquoi Yobou', titleEn: 'Why Yobou', config: {} },
].map((s, i) => ({ id: `default-${s.type}`, enabled: true, sortOrder: i, ...s }));

function parseConfig(raw) {
  if (raw && typeof raw === 'object') return raw;
  const v = parseJson(raw, {});
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

function serializeHomeSection(s) {
  return {
    id: s.id,
    type: s.type,
    titleFr: s.titleFr,
    titleEn: s.titleEn,
    enabled: s.enabled,
    sortOrder: s.sortOrder,
    config: parseConfig(s.config),
    ...(s.createdAt ? { createdAt: s.createdAt } : {}),
    ...(s.updatedAt ? { updatedAt: s.updatedAt } : {}),
  };
}

function serializeDeal(d) {
  const ids = parseJson(d.productIds, []);
  return {
    id: d.id,
    titleFr: d.titleFr,
    titleEn: d.titleEn,
    startsAt: d.startsAt,
    endsAt: d.endsAt,
    source: d.source,
    maxItems: d.maxItems,
    productIds: Array.isArray(ids) ? ids.filter((x) => typeof x === 'string') : [],
    enabled: d.enabled,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

function serializeHomeCategory(c, productCount = 0) {
  return {
    id: c.id,
    name: c.name,
    slug: c.slug,
    icon: c.icon || null,
    imageUrl: c.imageUrl || null,
    tagline: c.tagline || null,
    featured: Boolean(c.featured),
    sortOrder: c.sortOrder,
    isActive: c.isActive,
    productCount,
    subcategories: (c.subcategories || [])
      .filter((s) => s.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
      .map((s) => ({ id: s.id, name: s.name, slug: s.slug, icon: s.icon || null, sortOrder: s.sortOrder })),
  };
}

// ---------------------------------------------------------------------------
// Home slides (marketing carousel)
//
// Shopper routes (APP_shopper_and_buyer/src/App.jsx): categories live at
// /categories/:slug, products at /product/:id, shops at /stores/:id.
// There is no /deals route — deals are a section of /home — so a deal
// link resolves there. A page link is honoured only when it is a safe
// in-app path (isInternalLink rejects //host and schemes); anything
// unresolvable falls back to /categories rather than a dead link.
function resolveSlideTo(slide, categorySlugByKey = new Map()) {
  const linkId = typeof slide.linkId === 'string' ? slide.linkId.trim() : '';
  switch (slide.linkType) {
    case 'category':
      return linkId ? `/categories/${encodeURIComponent(categorySlugByKey.get(linkId) || linkId)}` : '/categories';
    case 'product':
      return linkId ? `/product/${encodeURIComponent(linkId)}` : '/categories';
    case 'shop':
      return linkId ? `/stores/${encodeURIComponent(linkId)}` : '/categories';
    case 'deal':
      return '/home';
    case 'page':
      return isInternalLink(linkId) ? linkId : '/categories';
    default:
      return '/categories';
  }
}

function serializeHomeSlide(s, categorySlugByKey) {
  return {
    id: s.id,
    type: s.type,
    imageUrl: s.imageUrl || null,
    titleFr: s.titleFr,
    titleEn: s.titleEn,
    bodyFr: s.bodyFr || null,
    bodyEn: s.bodyEn || null,
    ctaFr: s.ctaFr || null,
    ctaEn: s.ctaEn || null,
    linkType: s.linkType || null,
    linkId: s.linkId || null,
    to: resolveSlideTo(s, categorySlugByKey),
    durationSec: Math.min(15, Math.max(2, s.durationSec ?? 4)),
    sortOrder: s.sortOrder ?? 0,
    startsAt: s.startsAt || null,
    endsAt: s.endsAt || null,
    isActive: s.isActive !== false,
    ...(s.createdBy !== undefined ? { createdBy: s.createdBy || null } : {}),
    ...(s.createdAt ? { createdAt: s.createdAt } : {}),
    ...(s.updatedAt ? { updatedAt: s.updatedAt } : {}),
  };
}

// Category linkIds may be a Category id or its slug (admin UI choice);
// resolve both to the slug the shopper route expects.
async function categorySlugMap(slides) {
  const keys = [...new Set(slides.filter((s) => s.linkType === 'category' && s.linkId).map((s) => s.linkId.trim()))];
  if (!keys.length) return new Map();
  const rows = await prisma.category.findMany({
    where: { OR: [{ id: { in: keys } }, { slug: { in: keys } }] },
    select: { id: true, slug: true },
  });
  const map = new Map();
  for (const r of rows) { map.set(r.id, r.slug); map.set(r.slug, r.slug); }
  return map;
}

async function serializeHomeSlides(rows) {
  const map = await categorySlugMap(rows);
  return rows.map((s) => serializeHomeSlide(s, map));
}

const firstImage = (p) => {
  const urls = parseJson(p.imageUrls, []);
  return Array.isArray(urls) && typeof urls[0] === 'string' && urls[0] ? urls[0] : null;
};

/**
 * Auto slides, derived from real products only (no fake product, price
 * or discount): the biggest live deal and the newest arrival. Prices
 * are deliberately not rendered — stored priceCents must not be printed
 * as whole FCFA (see lib/currency.js); the real discount % is safe.
 * Empty catalogue -> [] and the shopper's own defaults take over.
 */
async function autoSlides(now) {
  const [dealRows, newRows] = await Promise.all([
    prisma.product.findMany({
      where: {
        ...SELLABLE,
        showOnDeals: true,
        compareAtPriceCents: { not: null },
        ...dealWindowWhere(now),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    prisma.product.findMany({
      where: { ...SELLABLE, showOnNewArrivals: true },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),
  ]);
  const deal = dealRows
    .filter((p) => p.compareAtPriceCents > p.priceCents)
    .sort((a, b) => discountPct(b) - discountPct(a) || b.createdAt - a.createdAt)[0] || null;
  const fresh = newRows.find((p) => !deal || p.id !== deal.id) || null;

  const slides = [];
  if (deal) {
    slides.push(serializeHomeSlide({
      id: `auto-deal-${deal.id}`,
      type: 'deal',
      imageUrl: firstImage(deal),
      titleFr: deal.name,
      titleEn: deal.name,
      bodyFr: `Offre en cours · -${discountPct(deal)}%`,
      bodyEn: `Deal on now · -${discountPct(deal)}%`,
      ctaFr: "Voir l'offre",
      ctaEn: 'Shop the deal',
      linkType: 'product',
      linkId: deal.id,
      durationSec: 4,
      sortOrder: slides.length,
      startsAt: deal.dealStartsAt || null,
      endsAt: deal.dealEndsAt || null,
      isActive: true,
    }));
  }
  if (fresh) {
    slides.push(serializeHomeSlide({
      id: `auto-new-${fresh.id}`,
      type: 'new_arrivals',
      imageUrl: firstImage(fresh),
      titleFr: fresh.name,
      titleEn: fresh.name,
      bodyFr: `Nouveauté · ${fresh.category}`,
      bodyEn: `New arrival · ${fresh.category}`,
      ctaFr: 'Découvrir',
      ctaEn: 'Discover',
      linkType: 'product',
      linkId: fresh.id,
      durationSec: 4,
      sortOrder: slides.length,
      startsAt: null,
      endsAt: null,
      isActive: true,
    }));
  }
  return slides;
}

/** Visible slides: active + in-window admin slides, else auto slides. */
async function resolveSlides(now = new Date()) {
  const rows = await prisma.homeSlide.findMany({
    where: {
      isActive: true,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
      ],
    },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  });
  if (rows.length) return serializeHomeSlides(rows);
  return autoSlides(now);
}

const maxItemsOf = (section, fallback = 12) => {
  const n = Number(parseConfig(section.config).maxItems);
  return Number.isInteger(n) && n > 0 ? Math.min(n, 60) : fallback;
};

// Pinned products (homePinOrder set) first, ascending; the rest keep
// the order they arrived in (stable sort).
function pinFirst(rows) {
  return [...rows].sort((a, b) => {
    const pa = a.homePinOrder == null ? Infinity : a.homePinOrder;
    const pb = b.homePinOrder == null ? Infinity : b.homePinOrder;
    return pa - pb;
  });
}

const discountPct = (p) => (p.compareAtPriceCents > p.priceCents
  ? Math.round(((p.compareAtPriceCents - p.priceCents) / p.compareAtPriceCents) * 100)
  : 0);

function dealWindowWhere(now) {
  return {
    AND: [
      { OR: [{ dealStartsAt: null }, { dealStartsAt: { lte: now } }] },
      { OR: [{ dealEndsAt: null }, { dealEndsAt: { gte: now } }] },
    ],
  };
}

async function activeDeal(now) {
  const rows = await prisma.deal.findMany({
    where: {
      enabled: true,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
      ],
    },
    orderBy: [{ endsAt: 'asc' }, { createdAt: 'desc' }],
  });
  // Soonest-ending first; open-ended deals (endsAt null) last.
  rows.sort((a, b) => {
    if (!a.endsAt && !b.endsAt) return 0;
    if (!a.endsAt) return 1;
    if (!b.endsAt) return -1;
    return a.endsAt - b.endsAt;
  });
  return rows[0] || null;
}

/**
 * Deals: LIVE + showOnDeals + compareAt > price + product deal window
 * open. An active Deal campaign's pinned products lead (in pin order,
 * still only if they qualify), then the rest by biggest discount.
 * Returns { products, endsAt } — endsAt drives the countdown and is
 * only set when a real end exists.
 */
async function resolveDeals(section, now, deal) {
  const limit = Math.min(maxItemsOf(section), deal ? deal.maxItems || 12 : 60);
  const rows = await prisma.product.findMany({
    where: {
      ...SELLABLE,
      showOnDeals: true,
      compareAtPriceCents: { not: null },
      ...dealWindowWhere(now),
    },
    include: PRODUCT_INCLUDE,
    orderBy: { createdAt: 'desc' },
    take: 500,
  });
  const qualifying = rows.filter((p) => p.compareAtPriceCents > p.priceCents);
  const byId = new Map(qualifying.map((p) => [p.id, p]));
  const pinnedIds = deal ? serializeDeal(deal).productIds : [];
  const pinned = pinnedIds.map((id) => byId.get(id)).filter(Boolean);
  const pinnedSet = new Set(pinned.map((p) => p.id));
  let rest = qualifying.filter((p) => !pinnedSet.has(p.id));
  // Campaign source orders the non-pinned tail.
  if (deal?.source === 'new_arrivals') {
    rest = [...rest].sort((a, b) => b.createdAt - a.createdAt);
  } else if (deal?.source === 'best_sellers') {
    const sold = await soldQuantities(rest.map((p) => p.id));
    rest = [...rest].sort((a, b) => (sold.get(b.id) || 0) - (sold.get(a.id) || 0) || b.createdAt - a.createdAt);
  } else {
    rest = pinFirst([...rest].sort((a, b) => discountPct(b) - discountPct(a) || b.createdAt - a.createdAt));
  }
  const products = [...pinned, ...rest].slice(0, limit);
  let endsAt = deal?.endsAt || null;
  if (!endsAt) {
    const ends = products.map((p) => p.dealEndsAt).filter(Boolean).sort((a, b) => a - b);
    endsAt = ends[0] || null;
  }
  return { products: products.map(formatProduct), endsAt };
}

async function soldQuantities(productIds) {
  if (!productIds.length) return new Map();
  const groups = await prisma.orderItem.groupBy({
    by: ['productId'],
    where: { productId: { in: productIds } },
    _sum: { quantity: true },
  });
  return new Map(groups.map((g) => [g.productId, g._sum.quantity || 0]));
}

/** Best sellers: units sold desc, then newest; admin pins first. */
async function resolveBestSellers(section) {
  const limit = maxItemsOf(section);
  const rows = await prisma.product.findMany({
    where: { ...SELLABLE, showOnBestSellers: true },
    include: PRODUCT_INCLUDE,
    orderBy: { createdAt: 'desc' },
    take: 500,
  });
  const sold = await soldQuantities(rows.map((p) => p.id));
  const ranked = [...rows].sort(
    (a, b) => (sold.get(b.id) || 0) - (sold.get(a.id) || 0) || b.createdAt - a.createdAt
  );
  return pinFirst(ranked).slice(0, limit).map(formatProduct);
}

async function resolveNewArrivals(section) {
  const rows = await prisma.product.findMany({
    where: { ...SELLABLE, showOnNewArrivals: true },
    include: PRODUCT_INCLUDE,
    orderBy: { createdAt: 'desc' },
    take: 500,
  });
  return pinFirst(rows).slice(0, maxItemsOf(section)).map(formatProduct);
}

async function loadCategories() {
  const [rows, counts] = await Promise.all([
    prisma.category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { subcategories: { where: { isActive: true } } },
    }),
    prisma.product.groupBy({ by: ['category'], where: SELLABLE, _count: { _all: true } }),
  ]);
  const countByName = new Map(counts.map((c) => [c.category, c._count._all]));
  return rows.map((c) => serializeHomeCategory(c, countByName.get(c.name) || 0));
}

/** Approved stores with live products, busiest first (merch shape). */
async function resolveTrustedStores(section) {
  const limit = Math.min(maxItemsOf(section), 12);
  const rows = await prisma.product.findMany({
    where: { status: 'LIVE', vendorId: { not: null } },
    select: { vendorId: true, priceCents: true, compareAtPriceCents: true },
  });
  const agg = new Map();
  for (const r of rows) {
    const a = agg.get(r.vendorId) || { productCount: 0, dealCount: 0 };
    a.productCount += 1;
    if (r.compareAtPriceCents > r.priceCents) a.dealCount += 1;
    agg.set(r.vendorId, a);
  }
  if (agg.size === 0) return [];
  const vendors = await prisma.vendor.findMany({
    where: { id: { in: [...agg.keys()] }, status: 'APPROVED' },
    select: { id: true, businessName: true, logoUrl: true, bannerUrl: true, description: true },
  });
  return vendors
    .map((v) => ({ ...v, ...agg.get(v.id) }))
    .sort((a, b) => b.productCount - a.productCount || a.businessName.localeCompare(b.businessName))
    .slice(0, limit);
}

/**
 * Full GET /api/home payload. Disabled sections are omitted; unknown
 * section types resolve to empty content rather than failing.
 */
async function buildHome(now = new Date()) {
  const rows = await prisma.homeSection.findMany({
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  });
  const sections = (rows.length ? rows : DEFAULT_SECTIONS).filter((s) => s.enabled);
  const [categories, deal, slides] = await Promise.all([loadCategories(), activeDeal(now), resolveSlides(now)]);

  const out = [];
  for (const section of sections) {
    const base = { ...serializeHomeSection(section), endsAt: null, products: [], categories: [], stores: [] };
    switch (section.type) {
      case 'category_rail':
        base.categories = categories.slice(0, maxItemsOf(section, categories.length || 12));
        break;
      case 'deals': {
        const resolved = await resolveDeals(section, now, deal);
        base.products = resolved.products;
        base.endsAt = resolved.endsAt;
        if (deal) base.deal = serializeDeal(deal);
        break;
      }
      case 'best_sellers':
        base.products = await resolveBestSellers(section);
        break;
      case 'new_arrivals':
        base.products = await resolveNewArrivals(section);
        break;
      case 'trusted_stores':
        base.stores = await resolveTrustedStores(section);
        break;
      default:
        break; // hero / trust: config-driven, no resolved content
    }
    out.push(base);
  }
  return { sections: out, categories, slides, generatedAt: now.toISOString() };
}

module.exports = {
  DEFAULT_SECTIONS,
  parseConfig,
  serializeHomeSection,
  serializeDeal,
  serializeHomeCategory,
  serializeHomeSlide,
  serializeHomeSlides,
  resolveSlideTo,
  resolveSlides,
  buildHome,
};
