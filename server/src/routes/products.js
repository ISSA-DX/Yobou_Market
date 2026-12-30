const express = require('express');
const path = require('path');
const { z } = require('zod');
const { prisma, containsText } = require('../prisma');
const { productUpsert, productUpsertPartial, productListQuery } = require('../lib/validators');
const { requireAuth, requireRole, requireApprovedVendor, maybeLoadUser } = require('../auth/middleware');
const { audit, notifyProductChange, notifyAdminsProductChangeSubmitted, pushProductFrame } = require('../lib/notifications');
const categoriesRouter = require('./categories');
const { FLAG_KEYS, normalizeExtraCategories, applyExtraCategories, inCategoryWhere, pinsToWire } = require('../lib/placement');
const { liveCampaignWhere, serializeCampaign, storesInCategory, resolveCollection, serializeCollection } = require('../lib/merch');
const { uploadImageMemory, processProductImage, InvalidImageError } = require('../lib/imageUpload');
const { resolveCategoryFks } = require('../lib/categoryFk');
const { getRules } = require('../lib/platformRules');
const { PartnerLimitError, sendLimit, assertCanSubmit, diffEdit } = require('../lib/partnerLimits');
const { SELLABLE } = require('../lib/sellable');

const router = express.Router();

const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || './uploads');

function parseImageUrls(product) {
  if (!product || typeof product.imageUrls !== 'string') return product;
  // discountPercent rides along on every serialized product (home
  // sections, lists, detail) so clients never recompute it differently.
  const discountPercent = product.compareAtPriceCents > product.priceCents
    ? Math.round(((product.compareAtPriceCents - product.priceCents) / product.compareAtPriceCents) * 100)
    : 0;
  try {
    return { ...product, imageUrls: JSON.parse(product.imageUrls), discountPercent };
  } catch {
    return { ...product, imageUrls: [], discountPercent };
  }
}

function stringifyImageUrls(data) {
  if (data.imageUrls === undefined) return data;
  return { ...data, imageUrls: JSON.stringify(data.imageUrls || []) };
}

// JSON.parse wrapper used for the per-row ProductVariant.imageUrls
// column. Returns null on any parse failure so the caller can fall back
// to an empty array; the variant input validator (see
// server/src/lib/validators.js variantInput) guarantees well-formed
// values on write, so a non-null result on read is the happy path.
function safeParse(raw) {
  if (typeof raw !== 'string') return null;
  try { return JSON.parse(raw); } catch { return null; }
}

// Re-shape Product.variants into a clean client-facing array. Caller may
// pass either the raw Prisma row or a transformed one (without variants).
// imageUrls is the per-color photo gallery override (JSON-string in DB).
// Single source for the variant wire fields — every product serializer
// (list/detail/vendor/merch/visual-search/change fan-out) selects these.
const VARIANT_SELECT = {
  id: true, color: true, size: true, material: true, quality: true,
  priceCents: true, active: true, sku: true, stock: true, imageUrls: true,
};

function parseVariants(product) {
  if (!product || !Array.isArray(product.variants)) return product;
  return { ...product, variants: product.variants.map((v) => ({
    id: v.id,
    color: v.color,
    size: v.size,
    material: v.material || '',
    quality: v.quality || '',
    // Null = charge/display the product price.
    priceCents: v.priceCents ?? null,
    active: v.active !== false,
    sku: v.sku || null,
    stock: v.stock,
    imageUrls: safeParse(v.imageUrls) || (Array.isArray(v.imageUrls) ? v.imageUrls : []),
  })) };
}

// Sellable stock: inactive variants cannot be ordered, so their stock
// must not inflate Product.stock (the storefront in-stock signal).
function variantStockSum(variants) {
  return (variants || []).reduce(
    (s, v) => s + (v.active === false ? 0 : (typeof v.stock === 'number' ? v.stock : 0)), 0);
}

// Normalize one variant input (validator output or legacy proposedVariants
// JSON that predates the clothes fields) into ProductVariant column data.
function variantData(v) {
  return {
    color: v.color,
    size: v.size,
    material: typeof v.material === 'string' ? v.material.trim() : '',
    quality: typeof v.quality === 'string' ? v.quality.trim() : '',
    priceCents: typeof v.priceCents === 'number' ? v.priceCents : null,
    active: v.active !== false,
    sku: typeof v.sku === 'string' && v.sku.trim() ? v.sku.trim() : null,
    stock: typeof v.stock === 'number' ? v.stock : 0,
    imageUrls: JSON.stringify(Array.isArray(v.imageUrls) ? v.imageUrls : []),
  };
}

// Reshape the CategoryExtra join-table rows into a clean
// { name } array on the product wire shape. Mirrors parseImageUrls'
// JSON-string → array pattern. Returns the product unchanged when
// the field is absent (e.g. legacy include without the relation).
function parseExtraCategories(product) {
  if (!product || !Array.isArray(product.extraCategories)) return product;
  return { ...product, extraCategories: pinsToWire(product.extraCategories) };
}

/**
 * Reconcile a product's variant rows in `db.productVariant` with the
 * caller-provided array. The reconciliation rules:
 *
 * - Rows in `variants` whose `id` matches an existing row are updated.
 * - Rows in `variants` without an `id` are created.
 * - Existing rows not present (by id) in `variants` are deleted.
 *
 * Run inside a `prisma.$transaction` that already holds a lock on the
 * product row so the resulting Product.stock stays in sync with the new
 * variant set.
 *
 * Returns the final sum-of-variant-stock. Caller is responsible for
 * updating Product.stock to this value on the same transaction.
 */
async function applyVariants(tx, productId, variants) {
  if (!Array.isArray(variants)) return 0;
  const ids = variants.map((v) => v.id).filter(Boolean);
  // A variant id belonging to another product must never be updated
  // through this product's edit (cross-store tampering via change
  // approval). Unknown/foreign ids are treated as new rows.
  if (ids.length > 0) {
    const owned = await tx.productVariant.findMany({
      where: { id: { in: ids }, productId },
      select: { id: true },
    });
    const ownedIds = new Set(owned.map((r) => r.id));
    variants = variants.map((v) => (v.id && !ownedIds.has(v.id) ? { ...v, id: undefined } : v));
  }
  const ownedVariantIds = variants.map((v) => v.id).filter(Boolean);
  // Delete-then-create-then-update is sufficient because we're inside a
  // transaction holding the product row. Order matters: delete first so
  // the @@unique(productId, color, size, material, quality) doesn't fire while
  // we add a "new" row that duplicates one we're about to drop.
  if (ownedVariantIds.length === 0) {
    await tx.productVariant.deleteMany({ where: { productId } });
    for (const v of variants) {
      await tx.productVariant.create({ data: { productId, ...variantData(v) } });
    }
  } else {
    await tx.productVariant.deleteMany({
      where: { productId, NOT: { id: { in: ownedVariantIds } } },
    });
    for (const v of variants) {
      if (v.id) {
        await tx.productVariant.update({ where: { id: v.id }, data: variantData(v) });
      } else {
        await tx.productVariant.create({ data: { productId, ...variantData(v) } });
      }
    }
  }
  return variantStockSum(variants);
}

function requireAdminOrApprovedVendor(req, res, next) {
  if (req.user?.role === 'ADMIN') return next();
  return requireApprovedVendor(req, res, next);
}

// Normalize the extraCategories array. Mirrors the invariants the
// admin form applies client-side (trim, drop empties, dedupe) plus a
// 10-entry cap and an 80-char per-name cap to match `Product.category`.
// Idempotent — safe to call on every write.
// '' / whitespace / null all mean "no subcategory".
function normalizeSubcategory(v) {
  if (typeof v !== 'string') return null;
  const t = v.trim().slice(0, 80);
  return t || null;
}



// Build an absolute URL from the live request so <img src=...> resolves
// correctly when the SPA is served from a different origin than the API
// (e.g. the GitHub-Pages deployment where the API is on Render and the
// SPA is on isaa-dx.github.io). `app.set('trust proxy', 1)` in
// server/src/index.js makes x-forwarded-proto/host trustworthy.
function absoluteUploadUrl(req, filename) {
  // Preferred: a fixed public URL, so a forged Host header can never be
  // stored inside a product's image links.
  const fixed = String(process.env.PUBLIC_API_URL || '').trim().replace(/\/+$/, '');
  if (fixed) return `${fixed}/uploads/${filename}`;
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0];
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0];
  if (!host) return `/uploads/${filename}`; // single-host fallback
  return `${proto}://${host}/uploads/${filename}`;
}


// Image upload for product media (admin + approved vendors).
// Hardened: type decided by magic bytes, image re-encoded to WebP,
// random server-side filename. SVG / script-bearing files are rejected
// before anything is written to disk. See lib/imageUpload.js.
router.post('/upload', requireAuth, requireAdminOrApprovedVendor, (req, res, next) => {
  uploadImageMemory(req, res, async (err) => {
    try {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'FILE_TOO_LARGE' });
        return res.status(400).json({ error: 'INVALID_IMAGE' });
      }
      if (!req.file) return res.status(400).json({ error: 'NO_FILE' });
      const { filename, thumbFilename, url, thumbUrl } = await processProductImage(req.file.buffer, UPLOAD_DIR);
      // Absolute URL — see absoluteUploadUrl. Required so the deployed
      // GitHub-Pages admin can render the thumbnail without same-origin
      // collision with the API.
      res.json({
        url: url || absoluteUploadUrl(req, filename),
        thumbUrl: thumbUrl || absoluteUploadUrl(req, thumbFilename),
      });
    } catch (e) {
      if (e instanceof InvalidImageError) return res.status(400).json({ error: 'INVALID_IMAGE' });
      next(e);
    }
  });
});

// Map the `sort` query value to a Prisma orderBy spec. Single-key
// orders for now — features sort uses createdAt desc (same as
// newest) so the Phase-0 UX costs nothing; promoting featured to
// an ML score is a future-session problem.
function sortToOrderBy(sort) {
  switch (sort) {
    case 'price-asc':  return [{ priceCents: 'asc' }, { createdAt: 'desc' }];
    case 'price-desc': return [{ priceCents: 'desc' }, { createdAt: 'desc' }];
    case 'name-asc':   return [{ name: 'asc' }];
    case 'newest':     return [{ createdAt: 'desc' }];
    case 'featured':
    default:           return [{ createdAt: 'desc' }];
  }
}

// Public list — anyone (including guests) can browse products.
// Phase-0 storefront: accepts the full productListQuery schema
// (q / category / vendor / minPrice / maxPrice / inStock / sort /
// page / pageSize) and returns { products, facets, pagination }.
// Facets are computed *unfiltered* against status='LIVE' so the
// shopper sees the full range of available categories/vendors even
// when a category is currently selected — this is the Shopify +
// Amazon pattern and prevents the empty-facet death-spiral where
// picking a leaf filter removes all alternative chips.
router.get('/', async (req, res, next) => {
  try {
    const parsed = productListQuery.parse(req.query);
    const where = { ...SELLABLE };
    const and = [];
    // A category (and department) page lists its own products plus any
    // pinned there from other categories — see lib/placement.js.
    if (parsed.category) and.push(inCategoryWhere(parsed.category, parsed.subcategory, await resolveCategoryFks(prisma, parsed.category, parsed.subcategory)));
    if (parsed.vendor) where.vendorId = parsed.vendor;
    if (parsed.audience) where.audience = parsed.audience;
    if (parsed.gender) where.gender = parsed.gender;
    if (parsed.q) {
      const term = parsed.q;
      and.push({ OR: [
        { name: containsText(term) },
        { category: containsText(term) },
        { subcategory: containsText(term) },
        { description: containsText(term) },
      ] });
    }
    if (and.length) where.AND = and;
    if (parsed.minPrice != null) where.priceCents = { ...(where.priceCents || {}), gte: parsed.minPrice };
    if (parsed.maxPrice != null) where.priceCents = { ...(where.priceCents || {}), lte: parsed.maxPrice };
    if (parsed.inStock === true) where.stock = { gt: 0 };
    for (const flag of FLAG_KEYS) {
      if (parsed[flag] != null) where[flag] = parsed[flag];
    }

    // Resolved page size: explicit pageSize wins, legacy `limit`
    // follows (kept for callers like Home.jsx that don't pass a
    // pageSize), otherwise 24 (Shopify-style default).
    const pageSize = parsed.pageSize ?? parsed.limit ?? 24;
    const skip = (parsed.page - 1) * pageSize;
    const orderBy = sortToOrderBy(parsed.sort);

    // Six round-trips in parallel: filtered count + filtered page +
    // four facet aggregations over the unfiltered live set. SQLite +
    // Prisma's `groupBy` is fast enough on pilot-scale catalogs that
    // we don't need a denormalized facet cache for Phase 0; when the
    // catalog crosses ~10k products, swap this for a single raw
    // `SELECT ... GROUP BY` batch.
    const facetWhere = SELLABLE;
    const [total, products, categoriesFacet, vendorsFacet, priceRange] = await Promise.all([
      prisma.product.count({ where }),
      prisma.product.findMany({
        where, orderBy, skip, take: pageSize,
        include: {
          vendor: { select: { id: true, businessName: true } },
          variants: { select: VARIANT_SELECT },
          extraCategories: { select: { id: true, name: true, subcategory: true } },
        },
      }),
      prisma.product.groupBy({ by: ['category'], where: facetWhere, _count: { _all: true } }),
      prisma.product.groupBy({ by: ['vendorId'], where: { ...facetWhere, vendorId: { not: null } }, _count: { _all: true } }),
      prisma.product.aggregate({ where: facetWhere, _min: { priceCents: true }, _max: { priceCents: true } }),
    ]);

    // Vendor name lookup: groupBy gives vendorId+count only; need one
    // extra query for the names. Done as a second Promise.all slot
    // so the rest of the response still ships together.
    const vendorIds = vendorsFacet.map((v) => v.vendorId).filter(Boolean);
    const vendorRows = vendorIds.length
      ? await prisma.vendor.findMany({ where: { id: { in: vendorIds } }, select: { id: true, businessName: true } })
      : [];
    const vendorNameById = new Map(vendorRows.map((v) => [v.id, v.businessName]));

    const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
    res.json({
      products: products.map((p) => parseExtraCategories(parseVariants(parseImageUrls(p)))),
      facets: {
        categories: categoriesFacet
          .map((c) => ({ name: c.category, count: c._count._all }))
          .sort((a, b) => a.name.localeCompare(b.name)),
        vendors: vendorsFacet
          .map((v) => ({ id: v.vendorId, name: vendorNameById.get(v.vendorId) || '', count: v._count._all }))
          .sort((a, b) => a.name.localeCompare(b.name)),
        priceRange: { min: priceRange._min.priceCents, max: priceRange._max.priceCents },
      },
      pagination: {
        page: parsed.page,
        pageSize,
        total,
        totalPages,
        hasMore: skip + products.length < total,
      },
    });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

// Backwards-compatible legacy list — derived from the curated Category
// table. Shopper pages still call `/api/products/categories` for the
// name+count shape; new admin/partner pickers should hit
// `/api/categories` which adds id/slug/isActive.
async function loadPublicCategories() {
  const rows = await prisma.category.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    include: { subcategories: { where: { isActive: true } } },
  });
  const [counts, subCounts] = await Promise.all([
    categoriesRouter.getCategoryCounts(),
    categoriesRouter.getSubcategoryCounts(),
  ]);
  return rows.map((c) => categoriesRouter.serializeCategory(c, counts, subCounts));
}

// `count` is kept alongside `productCount` for older shopper builds.
function publicSummary(c) {
  return {
    id: c.id,
    name: c.name,
    slug: c.slug,
    icon: c.icon,
    imageUrl: c.imageUrl || null,
    sortOrder: c.sortOrder,
    tagline: c.tagline,
    featured: c.featured,
    count: c.productCount,
    productCount: c.productCount,
    subcategories: c.subcategories.map(({ name, slug, icon, productCount }) => ({ name, slug, icon, productCount })),
  };
}

router.get('/categories', async (_req, res, next) => {
  try {
    const all = await loadPublicCategories();
    res.json({ categories: all.map(publicSummary) });
  } catch (err) { next(err); }
});

// Public category page payload. `:key` accepts the slug, the exact
// name, or a legacy name-based link (e.g. "TV%20%26%20Audio"), so old
// deep links keep working.
router.get('/categories/:key', async (req, res, next) => {
  try {
    const key = String(req.params.key || '').trim();
    const keySlug = categoriesRouter.slugify(key);
    const all = await loadPublicCategories();
    const category = all.find((c) => c.slug === key || c.slug === keySlug
      || c.name.toLowerCase() === key.toLowerCase()
      || categoriesRouter.slugify(c.name) === keySlug);
    if (!category) return res.status(404).json({ error: 'CATEGORY_NOT_FOUND' });
    // Related: featured first, then the busiest categories.
    const related = all
      .filter((c) => c.name !== category.name)
      .sort((a, b) => Number(b.featured) - Number(a.featured) || b.productCount - a.productCount || a.sortOrder - b.sortOrder)
      .slice(0, 8)
      .map(publicSummary);
    // Merchandising (lib/merch.js): live banners, the stores selling
    // here, and active collections with their first products. Each item
    // carries `subcategory` so the app can show department-specific ones.
    const [campaigns, stores, collectionRows] = await Promise.all([
      prisma.campaign.findMany({
        where: { category: category.name, ...liveCampaignWhere() },
        include: { vendor: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
        take: 10,
      }),
      storesInCategory(category.name),
      prisma.collection.findMany({
        where: { category: category.name, isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
    ]);
    const collections = [];
    for (const c of collectionRows) {
      const items = await resolveCollection(c, { limit: 12 });
      if (items.length) collections.push(serializeCollection(c, items));
    }
    res.json({
      category: { ...category, count: category.productCount },
      related,
      campaigns: campaigns.map(serializeCampaign),
      stores,
      collections,
    });
  } catch (err) { next(err); }
});

// Vendor-only: list own products (for /vendor/products page).
// Must be defined BEFORE /:id so it isn't captured as an ID.
// Supports ?status=LIVE|DRAFT|HIDDEN and ?q=foo (search name/category/description).
router.get('/vendor/mine', requireAuth, requireApprovedVendor, async (req, res, next) => {
  try {
    const { status, q } = req.query;
    const where = { vendorId: req.user.vendor.id };
    if (status) {
      if (!['LIVE', 'DRAFT', 'HIDDEN'].includes(String(status))) {
        return res.status(400).json({ error: 'INVALID_FILTER', field: 'status', allowed: ['LIVE', 'DRAFT', 'HIDDEN'] });
      }
      where.status = String(status);
    }
    if (q) {
      const term = String(q);
      where.OR = [
        { name: containsText(term) },
        { category: containsText(term) },
        { description: containsText(term) },
      ];
    }
    const products = await prisma.product.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        variants: { select: VARIANT_SELECT },
        extraCategories: { select: { id: true, name: true, subcategory: true } },
      },
    });
    res.json({ products: products.map((p) => parseVariants(parseImageUrls(p))) });
  } catch (err) { next(err); }
});

// Vendor-only: read one of the vendor's OWN products (any status) for the
// partner edit form. Another store's product is a 404, so the partner
// app can never load a competitor's listing into its editor.
router.get('/vendor/:id', requireAuth, requireApprovedVendor, async (req, res, next) => {
  try {
    const product = await prisma.product.findFirst({
      where: { id: req.params.id, vendorId: req.user.vendor.id },
      include: {
        variants: { select: VARIANT_SELECT },
        extraCategories: { select: { id: true, name: true, subcategory: true } },
      },
    });
    if (!product) return res.status(404).json({ error: 'NOT_FOUND' });
    res.json({ product: parseExtraCategories(parseVariants(parseImageUrls(product))) });
  } catch (err) { next(err); }
});

// Vendor-only: quick stock-only edit. Queues a ProductChange with action
// UPDATE and only `proposedStock` set, so admin approval flips stock
// atomically and audit history stays intact. Must be BEFORE /:id.
const vendorStockEdit = z.object({
  stock: z.number().int().nonnegative().max(1000000),
  // Stock the partner saw when editing. Sales made since are kept.
  fromStock: z.number().int().nonnegative().optional(),
});
router.patch('/vendor/:id/stock', requireAuth, requireApprovedVendor, async (req, res, next) => {
  try {
    const { stock, fromStock } = vendorStockEdit.parse(req.body);
    const vendorId = req.user.vendor.id;
    const product = await prisma.product.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { variants: true } } },
    });
    if (!product) return res.status(404).json({ error: 'NOT_FOUND' });
    if (product.vendorId !== vendorId) return res.status(403).json({ error: 'FORBIDDEN' });
    // Variant stock is per-row; a single proposedStock would desync
    // Product.stock from the variant sum.
    if (product._count.variants > 0) {
      return res.status(400).json({ error: 'HAS_VARIANTS', message: 'Edit variant stock per variant.' });
    }

    // Admin → Platform rules can let partners manage quantities without
    // approval (names, prices and photos always need it).
    if ((await getRules()).partnerStockAutoApply) {
      const updated = await prisma.$transaction(async (tx) => {
        const live = await tx.product.findUnique({ where: { id: product.id }, select: { stock: true } });
        const next = Math.max(0, live.stock + (stock - (fromStock ?? live.stock)));
        return tx.product.update({ where: { id: product.id }, data: { stock: next } });
      });
      await audit(req.user.id, {
        action: 'product.stock',
        entityType: 'Product',
        entityId: product.id,
        meta: { from: product.stock, to: updated.stock, by: 'VENDOR' },
      });
      pushProductFrame('product_updated', updated);
      return res.json({ applied: true, product: parseImageUrls(updated) });
    }

    await assertCanSubmit({ vendorId, action: 'UPDATE' });
    const change = await prisma.productChange.create({
      data: {
        vendorId,
        productId: product.id,
        action: 'UPDATE',
        proposedStock: stock,
        baseStock: fromStock ?? product.stock,
        status: 'PENDING',
      },
    });
    await notifyAdminsProductChangeSubmitted({
      changeId: change.id,
      vendorId,
      action: 'UPDATE',
      productId: product.id,
      productName: product.name,
    });
    res.status(202).json({
      change: parseChange(change),
      product: parseImageUrls(product),
    });
  } catch (err) {
    if (err instanceof PartnerLimitError) return sendLimit(res, err);
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

const parseChange = (change) => {
  if (!change) return change;
  const out = { ...change };
  if (typeof change.proposedImageUrls === 'string') {
    try { out.proposedImageUrls = JSON.parse(change.proposedImageUrls); }
    catch { out.proposedImageUrls = []; }
  }
  if (typeof change.proposedVariants === 'string' && change.proposedVariants) {
    try { out.proposedVariants = JSON.parse(change.proposedVariants); }
    catch { out.proposedVariants = []; }
  }
  return out;
};

// "Customers also viewed" — products in the same category, excluding
// the current product. Public, no auth. In-stock items sort before
// out-of-stock; ties broken by recency. We do not fall back across
// categories — when the rail is empty we return [] and the shopper
// UI hides the section silently. This route is declared BEFORE
// `/:id` so the literal "related" path doesn't get captured as an ID.
router.get('/:id/related', async (req, res, next) => {
  try {
    const limit = Math.max(1, Math.min(20, Number(req.query.limit) || 10));
    const target = await prisma.product.findUnique({
      where: { id: req.params.id },
      select: { id: true, category: true, status: true },
    });
    if (!target) return res.status(404).json({ error: 'NOT_FOUND' });
    const rows = await prisma.product.findMany({
      where: { ...SELLABLE, category: target.category, NOT: { id: target.id } },
      orderBy: [{ stock: 'desc' }, { createdAt: 'desc' }],
      take: limit,
      include: {
        vendor: { select: { id: true, businessName: true } },
        variants: { select: VARIANT_SELECT },
      },
    });
    res.json({ products: rows.map((p) => parseVariants(parseImageUrls(p))) });
  } catch (err) { next(err); }
});

router.get('/:id', maybeLoadUser, async (req, res, next) => {
  try {
    const product = await prisma.product.findUnique({
      where: { id: req.params.id },
      include: {
        vendor: { select: { id: true, businessName: true, status: true } },
        variants: { select: VARIANT_SELECT },
        extraCategories: { select: { id: true, name: true, subcategory: true } },
      },
    });
    if (!product) return res.status(404).json({ error: 'NOT_FOUND' });
    // Hide non-live products from the public storefront unless owner/admin.
    const isOwner = req.user?.role === 'VENDOR' && product.vendorId === req.user.vendor?.id;
    const isAdmin = req.user?.role === 'ADMIN';
    const storeClosed = Boolean(product.vendor && product.vendor.status !== 'APPROVED');
    if ((product.status !== 'LIVE' || storeClosed) && !isOwner && !isAdmin) {
      return res.status(404).json({ error: 'NOT_FOUND' });
    }
    if (product.vendor && !isAdmin) delete product.vendor.status;
    res.json({ product: parseExtraCategories(parseVariants(parseImageUrls(product))) });
  } catch (err) { next(err); }
});

// Vendor submits a CREATE change for admin approval (does not write a Product yet).
router.post('/', requireAuth, requireApprovedVendor, async (req, res, next) => {
  try {
    const data = productUpsert.parse(req.body);
    await assertCanSubmit({ vendorId: req.user.vendor.id, action: 'CREATE', data });
    const { variants, extraCategories, ...rest } = data;
    // Normalize extras once at submit time so the admin can read the
    // proposal exactly as it will land after approval. Stored as a
    // JSON string on the change row.
    const normalizedExtras = normalizeExtraCategories(extraCategories);
    const change = await prisma.productChange.create({
      data: {
        vendorId: req.user.vendor.id,
        action: 'CREATE',
        proposedName: rest.name,
        proposedDescription: rest.description || '',
        proposedPriceCents: rest.priceCents,
        // Empty string on the form = "no deal" → null on the change. The
        // admin-approval apply step will set Product.compareAtPriceCents
        // to null in that case, which keeps the storefront from rendering
        // a strikethrough/percentage badge.
        proposedCompareAtPriceCents: rest.compareAtPriceCents ?? null,
        proposedCategory: rest.category,
        proposedProductKind: rest.productKind || 'STANDARD',
        proposedAudience: rest.audience ?? '',
        proposedGender: rest.gender ?? '',
        proposedSubcategory: rest.subcategory ? rest.subcategory.trim() : null,
        proposedImageUrls: stringifyImageUrls(rest).imageUrls,
        proposedStock: rest.stock ?? 0,
        proposedStatus: rest.status || 'LIVE',
        proposedVariants: Array.isArray(variants) && variants.length > 0
          ? JSON.stringify(variants.map((v) => ({ ...variantData(v), imageUrls: v.imageUrls || [] })))
          : null,
        variantsAction: Array.isArray(variants) && variants.length > 0 ? 'replace' : null,
        // Placement flags for CREATE. We pass through the values
        // directly (not the schema defaults) so the admin can see
        // what the vendor submitted. Approval falls through to the
        // schema defaults on a null value so vendors who don't care
        // about placements don't have to fill this in.
        proposedShowOnHome:       rest.showOnHome       ?? null,
        proposedShowOnDeals:      rest.showOnDeals      ?? null,
        proposedShowOnFlashDeals: rest.showOnFlashDeals ?? null,
        proposedShowOnSearch:     rest.showOnSearch     ?? null,
        proposedShowOnRecentDeals: rest.showOnRecentDeals ?? null,
        proposedShowOnNewArrivals: rest.showOnNewArrivals ?? null,
        proposedShowOnCategorySpotlight: rest.showOnCategorySpotlight ?? null,
        proposedShowOnBestSellers: rest.showOnBestSellers ?? null,
        proposedDealStartsAt: rest.dealStartsAt ? new Date(rest.dealStartsAt) : null,
        proposedDealEndsAt: rest.dealEndsAt ? new Date(rest.dealEndsAt) : null,
        proposedHomePinOrder: rest.homePinOrder ?? null,
        proposedExtraCategories:  JSON.stringify(normalizedExtras),
        status: 'PENDING',
      },
    });
    await notifyAdminsProductChangeSubmitted({
      changeId: change.id,
      vendorId: req.user.vendor.id,
      action: 'CREATE',
      productId: null,
      productName: rest.name,
    });
    res.status(201).json({ change: parseChange(change) });
  } catch (err) {
    if (err instanceof PartnerLimitError) return sendLimit(res, err);
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

// Admin can create products without a vendor (vendorId = null = "Yobou Direct") — applies immediately.
router.post('/admin', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const data = productUpsert.parse(req.body);
    const product = await prisma.$transaction(async (tx) => {
      // Pull out the relation-only fields that don't belong on the
      // Product row itself. The 4 booleans DO go on Product; the
      // extraCategories array is normalized then persisted via the
      // CategoryExtra join table.
      const { variants, extraCategories, ...rest } = data;
      const normalizedExtras = normalizeExtraCategories(extraCategories);
      // If variants are provided, Product.stock is the sum — server is
      // the source of truth, not the client.
      const stock = Array.isArray(variants) && variants.length > 0
        ? variantStockSum(variants)
        : data.stock;
      const fks = await resolveCategoryFks(tx, rest.category, normalizeSubcategory(rest.subcategory));
      const created = await tx.product.create({
        data: {
          ...stringifyImageUrls(rest),
          ...fks,
          subcategory: normalizeSubcategory(rest.subcategory),
          dealStartsAt: rest.dealStartsAt ? new Date(rest.dealStartsAt) : null,
          dealEndsAt: rest.dealEndsAt ? new Date(rest.dealEndsAt) : null,
          homePinOrder: rest.homePinOrder ?? null,
          stock,
        },
      });
      if (Array.isArray(variants) && variants.length > 0) {
        await applyVariants(tx, created.id, variants.map((v) => ({ ...v, id: undefined })));
      }
      if (normalizedExtras.length > 0) {
        await applyExtraCategories(tx, created.id, normalizedExtras);
      }
      return tx.product.findUnique({
        where: { id: created.id },
        include: {
          variants: { select: VARIANT_SELECT },
          extraCategories: { select: { id: true, name: true, subcategory: true } },
        },
      });
    });
    // Audit + live fan-out. notifyProductChange handles "vendor-less"
    // products by skipping the vendor owner branch internally.
    await audit(req.user.id, {
      action: 'product.create',
      entityType: 'Product',
      entityId: product.id,
      meta: { name: product.name, category: product.category, vendorId: product.vendorId, variantCount: product.variants.length },
    });
    await notifyProductChange({ action: 'create', product });
    res.status(201).json({ product: parseExtraCategories(parseVariants(parseImageUrls(product))) });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

// Vendor submits an UPDATE change for admin approval; admin updates
// apply directly via the `if (isAdmin)` branch below.
router.patch('/:id', requireAuth, requireAdminOrApprovedVendor, async (req, res, next) => {
  try {
    const submitted = productUpsertPartial.parse(req.body);
    const product = await prisma.product.findUnique({
      where: { id: req.params.id },
      include: { variants: true, extraCategories: true },
    });
    if (!product) return res.status(404).json({ error: 'NOT_FOUND' });
    const isOwner = req.user.role === 'VENDOR' && product.vendorId === req.user.vendor?.id;
    const isAdmin = req.user.role === 'ADMIN';
    if (!isOwner && !isAdmin) return res.status(403).json({ error: 'FORBIDDEN' });

    // Cross-field deal-price check. The partial validator only enforces
    // compareAt > priceCents when BOTH are present in the body, so when
    // the vendor sets just `compareAtPriceCents` we re-check against the
    // live product here. Same rule as productChanges.js POST + approve.
    if (submitted.compareAtPriceCents != null) {
      const targetPrice = (submitted.priceCents != null) ? submitted.priceCents : product.priceCents;
      if (submitted.compareAtPriceCents <= targetPrice) {
        return res.status(400).json({
          error: 'INVALID_INPUT',
          issues: [{ path: ['compareAtPriceCents'], message: 'compareAtPriceCents must be greater than priceCents' }],
        });
      }
    }

    // Deal-window cross-check against the live product when only one
    // bound is being changed.
    const nextDealStart = submitted.dealStartsAt !== undefined ? submitted.dealStartsAt : product.dealStartsAt;
    const nextDealEnd = submitted.dealEndsAt !== undefined ? submitted.dealEndsAt : product.dealEndsAt;
    if (nextDealStart && nextDealEnd && new Date(nextDealEnd) < new Date(nextDealStart)) {
      return res.status(400).json({
        error: 'INVALID_INPUT',
        issues: [{ path: ['dealEndsAt'], message: 'dealEndsAt must not be before dealStartsAt' }],
      });
    }

    // Admin updates apply immediately; vendor updates go through approval.
    if (isAdmin) {
      const updated = await prisma.$transaction(async (tx) => {
        // Pull out the relation-only fields. The 4 booleans stay on
        // the Product row (the partial schema makes them optional,
        // so an admin PATCH that only updates a price doesn't have
        // to send them). extraCategories is normalized then
        // reconciled against the CategoryExtra join table.
        const { variants, extraCategories, ...rest } = submitted;
        const updateData = stringifyImageUrls(rest);
        // Raising the price to or above the old crossed-out price ends the
        // deal; otherwise the product keeps a "was" price below its price.
        if (rest.priceCents !== undefined && rest.compareAtPriceCents === undefined
          && product.compareAtPriceCents != null && product.compareAtPriceCents <= rest.priceCents) {
          updateData.compareAtPriceCents = null;
        }
        if (rest.subcategory !== undefined) updateData.subcategory = normalizeSubcategory(rest.subcategory);
        if (rest.category !== undefined || rest.subcategory !== undefined) {
          Object.assign(updateData, await resolveCategoryFks(tx,
            rest.category !== undefined ? rest.category : product.category,
            rest.subcategory !== undefined ? normalizeSubcategory(rest.subcategory) : product.subcategory));
        }
        // Home deal window: explicit null clears the bound, a string sets it.
        if (rest.dealStartsAt !== undefined) updateData.dealStartsAt = rest.dealStartsAt ? new Date(rest.dealStartsAt) : null;
        if (rest.dealEndsAt !== undefined) updateData.dealEndsAt = rest.dealEndsAt ? new Date(rest.dealEndsAt) : null;
        // If variants are provided, recompute Product.stock. If variants
        // is an empty array, that's "clear all variants" — stock falls
        // back to the legacy `submitted.stock` (or stays where it is if the
        // client didn't change it; we never wipe the field here).
        if (Array.isArray(variants)) {
          if (variants.length > 0) {
            updateData.stock = variantStockSum(variants);
          } else {
            updateData.stock = submitted.stock ?? product.stock;
          }
        }
        await tx.product.update({ where: { id: req.params.id }, data: updateData });
        if (Array.isArray(variants)) {
          await applyVariants(tx, req.params.id, variants);
        }
        // Only reconcile CategoryExtra when the field was actually
        // sent in the body. An admin PATCH that doesn't touch
        // placements leaves existing rows alone.
        if (extraCategories !== undefined) {
          const normalizedExtras = normalizeExtraCategories(extraCategories);
          await applyExtraCategories(tx, req.params.id, normalizedExtras);
        }
        return tx.product.findUnique({
          where: { id: req.params.id },
          include: {
            variants: { select: VARIANT_SELECT },
            extraCategories: { select: { id: true, name: true, subcategory: true } },
          },
        });
      });
      await audit(req.user.id, {
        action: 'product.update',
        entityType: 'Product',
        entityId: updated.id,
        meta: { name: updated.name, category: updated.category, vendorId: updated.vendorId, variantCount: updated.variants.length },
      });
      await notifyProductChange({ action: 'update', product: updated });
      const vendor = updated.vendorId
        ? await prisma.vendor.findUnique({ where: { id: updated.vendorId }, select: { id: true, businessName: true, userId: true } })
        : null;
      return res.json({ product: { ...parseExtraCategories(parseVariants(parseImageUrls(updated))), vendor } });
    }

    await assertCanSubmit({ vendorId: req.user.vendor.id, action: 'UPDATE', data: submitted, product });
    // Keep only what really changed, so approving a description edit never
    // rolls back a price or stock the admin (or a sale) changed meanwhile.
    const { data, clears, baseStock } = diffEdit(submitted, product);
    if (Object.keys(data).length === 0) {
      return res.status(400).json({ error: 'NO_OP', message: 'Nothing changed.' });
    }
    const change = await prisma.productChange.create({
      data: {
        vendorId: req.user.vendor.id,
        productId: product.id,
        action: 'UPDATE',
        baseStock,
        proposedClears: clears.length ? JSON.stringify(clears) : null,
        proposedName: data.name ?? null,
        proposedDescription: data.description ?? null,
        proposedPriceCents: data.priceCents ?? null,
        // Presence in the body is the signal: undefined = "don't touch
        // the deal" (preserves the existing value on the product); a
        // number = "apply this"; null = "remove the deal" (admin
        // approval path will set Product.compareAtPriceCents to null).
        // Route handler in productChanges.js re-validates compareAt >
        // priceCents against the live product before applying.
        proposedCompareAtPriceCents: data.compareAtPriceCents !== undefined ? data.compareAtPriceCents : null,
        proposedCategory: data.category ?? null,
        proposedProductKind: data.productKind ?? null,
        proposedAudience: data.audience ?? null,
        proposedGender: data.gender ?? null,
        // undefined = leave alone; '' (or null) = clear.
        proposedSubcategory: data.subcategory !== undefined ? (data.subcategory || '').trim() : null,
        proposedImageUrls: data.imageUrls !== undefined ? JSON.stringify(data.imageUrls || []) : null,
        proposedStock: data.stock ?? null,
        proposedStatus: data.status ?? null,
        proposedVariants: data.variants !== undefined ? JSON.stringify(data.variants || []) : null,
        variantsAction: data.variants !== undefined ? 'replace' : null,
        // Placement flags. null = "leave alone" (the standard
        // proposed* convention on UPDATE). On admin approval the
        // change-apply path only writes the Product column when the
        // proposed value is non-null, so an empty placement section
        // on the form is a true no-op.
        proposedShowOnHome:       data.showOnHome       ?? null,
        proposedShowOnDeals:      data.showOnDeals      ?? null,
        proposedShowOnFlashDeals: data.showOnFlashDeals ?? null,
        proposedShowOnSearch:     data.showOnSearch     ?? null,
        proposedShowOnRecentDeals: data.showOnRecentDeals ?? null,
        proposedShowOnNewArrivals: data.showOnNewArrivals ?? null,
        proposedShowOnCategorySpotlight: data.showOnCategorySpotlight ?? null,
        proposedShowOnBestSellers: data.showOnBestSellers ?? null,
        proposedDealStartsAt: data.dealStartsAt ? new Date(data.dealStartsAt) : null,
        proposedDealEndsAt: data.dealEndsAt ? new Date(data.dealEndsAt) : null,
        proposedHomePinOrder: data.homePinOrder ?? null,
        // Extra categories: normalize then JSON-encode. The change
        // record only carries a JSON snapshot; the approval path
        // reconciles the join table.
        proposedExtraCategories: data.extraCategories !== undefined
          ? JSON.stringify(normalizeExtraCategories(data.extraCategories))
          : null,
        status: 'PENDING',
      },
    });
    await notifyAdminsProductChangeSubmitted({
      changeId: change.id,
      vendorId: req.user.vendor.id,
      action: 'UPDATE',
      productId: product.id,
      productName: data.name || product.name,
    });
    res.status(202).json({ change: parseChange(change) });
  } catch (err) {
    if (err instanceof PartnerLimitError) return sendLimit(res, err);
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

router.delete('/:id', requireAuth, requireAdminOrApprovedVendor, async (req, res, next) => {
  try {
    const product = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!product) return res.status(404).json({ error: 'NOT_FOUND' });
    const isOwner = req.user.role === 'VENDOR' && product.vendorId === req.user.vendor?.id;
    const isAdmin = req.user.role === 'ADMIN';
    if (!isOwner && !isAdmin) return res.status(403).json({ error: 'FORBIDDEN' });

    // Admin can hard-delete (with the existing order-history guard).
    if (isAdmin) {
      const ordered = await prisma.orderItem.findFirst({ where: { productId: req.params.id } });
      if (ordered) return res.status(409).json({ error: 'PRODUCT_HAS_ORDERS' });
      // Snapshot before delete so notifyProductChange has a name/category
      // to put in the audit + SSE payload.
      const product = await prisma.product.findUnique({ where: { id: req.params.id } });
      await prisma.product.delete({ where: { id: req.params.id } });
      await audit(req.user.id, {
        action: 'product.delete',
        entityType: 'Product',
        entityId: req.params.id,
        meta: { name: product?.name, category: product?.category, vendorId: product?.vendorId },
      });
      await notifyProductChange({ action: 'delete', product: { ...product, id: req.params.id } });
      return res.json({ ok: true });
    }

    // Vendor submits a DELETE change for admin approval (hides on approval unless no orders).
    const pendingDelete = await prisma.productChange.findFirst({
      where: { vendorId: req.user.vendor.id, productId: product.id, action: 'DELETE', status: 'PENDING' },
      select: { id: true },
    });
    if (pendingDelete) {
      return res.status(409).json({ error: 'CHANGE_ALREADY_PENDING', changeId: pendingDelete.id });
    }
    await assertCanSubmit({ vendorId: req.user.vendor.id, action: 'DELETE' });
    const change = await prisma.productChange.create({
      data: {
        vendorId: req.user.vendor.id,
        productId: product.id,
        action: 'DELETE',
        status: 'PENDING',
      },
    });
    await notifyAdminsProductChangeSubmitted({
      changeId: change.id,
      vendorId: req.user.vendor.id,
      action: 'DELETE',
      productId: product.id,
      productName: product.name,
    });
    res.status(202).json({ change });
  } catch (err) {
    if (err instanceof PartnerLimitError) return sendLimit(res, err); next(err); }
});

router.parseImageUrls = parseImageUrls;
router.stringifyImageUrls = stringifyImageUrls;
router.parseVariants = parseVariants;
router.applyVariants = applyVariants;
router.VARIANT_SELECT = VARIANT_SELECT;
router.variantStockSum = variantStockSum;
router.variantData = variantData;

module.exports = router;