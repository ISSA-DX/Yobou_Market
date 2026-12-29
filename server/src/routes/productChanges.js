const express = require('express');
const crypto = require('crypto');
const { z } = require('zod');
const { prisma } = require('../prisma');
const { productChangeCreate, adminReview } = require('../lib/validators');
const { requireAuth, requireRole, requireApprovedVendor } = require('../auth/middleware');
const { notify, audit, notifyProductChange, notifyAdminsProductChangeSubmitted } = require('../lib/notifications');
const { applyVariants, VARIANT_SELECT, variantStockSum } = require('./products');
const { normalizeExtraCategories, applyExtraCategories, parseProposedPins } = require('../lib/placement');
const { resolveCategoryFks } = require('../lib/categoryFk');
const { PartnerLimitError, sendLimit, assertCanSubmit, diffEdit } = require('../lib/partnerLimits');

const router = express.Router();

// Parses the JSON-stored proposedImageUrls + proposedVariants strings
// back to arrays on read. Both columns are nullable, so check each
// independently rather than bailing out when one is missing.
function parseChange(change) {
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
  // proposedExtraCategories is a JSON snapshot of category pins. Surface
  // it as a real array so the admin review page can render it without
  // re-parsing. Null on the row becomes null here (distinct from
  // undefined, which would mean the change didn't touch the field at all).
  if (typeof change.proposedExtraCategories === 'string' && change.proposedExtraCategories) {
    // Normalized to [{ name, subcategory }] whatever shape was stored.
    out.proposedExtraCategories = parseProposedPins(change.proposedExtraCategories);
  }
  if ('proposedClears' in change) out.proposedClears = parseClears(change.proposedClears);
  if (out.product && typeof out.product.imageUrls === 'string') {
    try { out.product = { ...out.product, imageUrls: JSON.parse(out.product.imageUrls) }; }
    catch { out.product = { ...out.product, imageUrls: [] }; }
  }
  return out;
}

// Only columns that may be emptied; the list comes from diffEdit but is
// re-checked here because it decides which columns are written.
const CLEARABLE = ['compareAtPriceCents', 'dealStartsAt', 'dealEndsAt', 'homePinOrder'];
function parseClears(raw) {
  try { return JSON.parse(raw || '[]').filter((c) => CLEARABLE.includes(c)); } catch { return []; }
}

function stringifyImageUrls(arr) {
  return JSON.stringify(Array.isArray(arr) ? arr : []);
}

function stringifyVariants(arr) {
  return JSON.stringify(Array.isArray(arr) ? arr : []);
}


// Vendor submits a change request for admin approval.
// Action CREATE -> proposed* fields required and applied on approval.
// Action UPDATE -> productId required; only non-null proposed* fields are applied.
// Action DELETE -> productId required; no proposed* fields.
router.post('/', requireAuth, requireApprovedVendor, async (req, res, next) => {
  try {
    let data = productChangeCreate.parse(req.body);
    const vendorId = req.user.vendor.id;

    if (data.action === 'CREATE' && (!data.name || !data.category || data.priceCents === undefined)) {
      return res.status(400).json({
        error: 'INVALID_INPUT',
        issues: [{ path: ['name'], message: 'CREATE requires name, category and priceCents' }],
      });
    }
    if (data.action === 'UPDATE'
      && !['name', 'description', 'priceCents', 'compareAtPriceCents', 'category', 'subcategory', 'productKind',
        'imageUrls', 'stock', 'status', 'variants', 'extraCategories', 'audience', 'gender',
        'showOnHome', 'showOnDeals', 'showOnFlashDeals', 'showOnSearch', 'showOnRecentDeals',
        'showOnNewArrivals', 'showOnCategorySpotlight', 'showOnBestSellers',
        'dealStartsAt', 'dealEndsAt', 'homePinOrder'].some((k) => data[k] !== undefined)) {
      return res.status(400).json({ error: 'NO_OP' });
    }

    let product = null;
    if (data.action === 'UPDATE' || data.action === 'DELETE') {
      product = await prisma.product.findUnique({
        where: { id: data.productId },
        include: { variants: true, extraCategories: true },
      });
      if (!product) return res.status(404).json({ error: 'PRODUCT_NOT_FOUND' });
      if (product.vendorId !== vendorId) return res.status(403).json({ error: 'FORBIDDEN' });
      // For UPDATE with a proposed compareAt price, the live product's
      // priceCents is the comparison target (the body may or may not
      // carry a new priceCents). Enforce the "deal is cheaper than
      // current" invariant here, since the validator can't see the
      // product row at parse time.
      if (data.action === 'UPDATE' && data.compareAtPriceCents != null) {
        const targetPrice = (data.priceCents != null) ? data.priceCents : product.priceCents;
        if (data.compareAtPriceCents <= targetPrice) {
          return res.status(400).json({
            error: 'INVALID_INPUT',
            issues: [{ path: ['compareAtPriceCents'], message: 'compareAtPriceCents must be greater than priceCents' }],
          });
        }
      }
    }

    await assertCanSubmit({ vendorId, action: data.action, data, product });
    let clears = [];
    let baseStock = null;
    if (data.action === 'UPDATE') {
      const diff = diffEdit(data, product);
      if (Object.keys(diff.data).length === 0) return res.status(400).json({ error: 'NO_OP', message: 'Nothing changed.' });
      data = { action: data.action, productId: data.productId, ...diff.data };
      clears = diff.clears;
      baseStock = diff.baseStock;
    }
    const change = await prisma.productChange.create({
      data: {
        vendorId,
        productId: data.action === 'CREATE' ? null : (data.productId || null),
        action: data.action,
        baseStock,
        proposedClears: clears.length ? JSON.stringify(clears) : null,
        proposedName: data.name ?? null,
        proposedDescription: data.description ?? null,
        proposedPriceCents: data.priceCents ?? null,
        proposedCompareAtPriceCents: data.compareAtPriceCents !== undefined ? data.compareAtPriceCents : null,
        proposedCategory: data.category ?? null,
        proposedProductKind: data.productKind ?? null,
        proposedAudience: data.audience ?? null,
        proposedGender: data.gender ?? null,
        proposedSubcategory: data.subcategory !== undefined ? (data.subcategory || '').trim() : null,
        proposedImageUrls: data.imageUrls !== undefined ? stringifyImageUrls(data.imageUrls) : null,
        proposedStock: data.stock ?? null,
        proposedStatus: data.status ?? null,
        proposedVariants: data.variants !== undefined ? stringifyVariants(data.variants) : null,
        variantsAction: data.variants !== undefined ? 'replace' : null,
        // Placement flags. null = "leave alone" on UPDATE (the standard
        // proposed* convention); the approve path only writes the
        // Product column when the proposed value is non-null. On CREATE
        // the approve path falls through to the schema defaults for any
        // unset flag, so a vendor that only cares about flash doesn't
        // have to opt in to the other three.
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
        // Extra categories: JSON snapshot of the normalized list (trim,
        // drop empties, dedupe, cap 10, cap 80 chars each). The approve
        // path reconciles the CategoryExtra join table from this string.
        proposedExtraCategories: data.extraCategories !== undefined
          ? JSON.stringify(normalizeExtraCategories(data.extraCategories))
          : null,
        status: 'PENDING',
      },
    });

    // Fan out to every admin so the bell rings immediately and the
    // vendor's submission doesn't sit in the queue unnoticed.
    await notifyAdminsProductChangeSubmitted({
      changeId: change.id,
      vendorId,
      action: data.action,
      productId: change.productId,
      productName: data.name || product?.name || null,
    });

    res.status(201).json({ change: parseChange(change) });
  } catch (err) {
    if (err instanceof PartnerLimitError) return sendLimit(res, err);
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

// Vendor lists their own change requests.
// Supports ?status=PENDING|APPROVED|REJECTED, ?limit=&?offset= — returns { changes, total, limit, offset }.
router.get('/mine', requireAuth, requireApprovedVendor, async (req, res, next) => {
  try {
    const { status } = req.query;
    const limit = req.query.limit ? Math.max(1, Math.min(200, Number(req.query.limit) || 50)) : 50;
    const offset = req.query.offset ? Math.max(0, Number(req.query.offset) || 0) : 0;
    const where = { vendorId: req.user.vendor.id };
    if (status) {
      if (!['PENDING', 'APPROVED', 'REJECTED'].includes(String(status))) {
        return res.status(400).json({ error: 'INVALID_FILTER', field: 'status', allowed: ['PENDING', 'APPROVED', 'REJECTED'] });
      }
      where.status = String(status);
    }
    const [changes, total] = await Promise.all([
      prisma.productChange.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit,
        include: {
          product: { select: { id: true, name: true, imageUrls: true } },
          reviewedBy: { select: { id: true, name: true, email: true } },
        },
      }),
      prisma.productChange.count({ where }),
    ]);
    res.json({ changes: changes.map(parseChange), total, limit, offset });
  } catch (err) { next(err); }
});

// Vendor withdraws their own still-pending request. Conditional delete
// so a concurrent admin approve/reject cannot be overwritten; approved
// or rejected history can never be erased by the partner.
router.delete('/:id', requireAuth, requireApprovedVendor, async (req, res, next) => {
  try {
    const deleted = await prisma.productChange.deleteMany({
      where: { id: req.params.id, vendorId: req.user.vendor.id, status: 'PENDING' },
    });
    if (deleted.count === 0) return res.status(404).json({ error: 'NOT_FOUND' });
    await audit(req.user.id, {
      action: 'product_change.withdraw', entityType: 'product_change', entityId: req.params.id,
    }).catch(() => {});
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// Admin lists all change requests.
router.get('/', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const status = req.query.status ? String(req.query.status) : null;
    const where = {};
    if (status) {
      if (!['PENDING', 'APPROVED', 'REJECTED'].includes(status)) {
        return res.status(400).json({ error: 'INVALID_FILTER', field: 'status', allowed: ['PENDING', 'APPROVED', 'REJECTED'] });
      }
      where.status = status;
    }
    const changes = await prisma.productChange.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        vendor: { select: { id: true, businessName: true } },
        // Current values, so the reviewer sees "now → requested".
        product: {
          select: {
            id: true, name: true, imageUrls: true, description: true, priceCents: true,
            compareAtPriceCents: true, category: true, subcategory: true, stock: true, status: true,
            showOnHome: true, showOnDeals: true, showOnFlashDeals: true, showOnSearch: true,
            showOnRecentDeals: true, showOnNewArrivals: true, showOnCategorySpotlight: true,
            variants: { select: { id: true, color: true, size: true, material: true, quality: true, priceCents: true, stock: true, active: true } },
          },
        },
        reviewedBy: { select: { id: true, name: true, email: true } },
      },
    });
    res.json({ changes: changes.map(parseChange) });
  } catch (err) { next(err); }
});

// Admin approves a change — applies the proposed payload to live data.
router.post('/:id/approve', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const { adminNote } = adminReview.parse(req.body || {});
    const change = await prisma.productChange.findUnique({
      where: { id: req.params.id },
      include: { vendor: true },
    });
    if (!change) return res.status(404).json({ error: 'NOT_FOUND' });
    if (change.status !== 'PENDING') return res.status(409).json({ error: 'ALREADY_REVIEWED' });
    if (!change.vendor || change.vendor.status !== 'APPROVED') {
      return res.status(409).json({ error: 'VENDOR_NOT_APPROVED' });
    }
    // Deleting a product empties productId on its other requests.
    if (change.action !== 'CREATE' && !change.productId) return res.status(404).json({ error: 'PRODUCT_GONE' });
    if (change.action !== 'CREATE') {
      const owned = await prisma.product.findUnique({ where: { id: change.productId }, select: { vendorId: true } });
      if (!owned || owned.vendorId !== change.vendorId) return res.status(409).json({ error: 'PRODUCT_OWNERSHIP_CHANGED' });
    }
    if ((change.proposedStatus || 'LIVE') === 'LIVE' && change.action === 'CREATE' && !(change.proposedPriceCents > 0)) {
      return res.status(400).json({ error: 'PRODUCT_PRICE_NOT_SET' });
    }

    let deletedProduct = null;
    const result = await prisma.$transaction(async (tx) => {
      // Claim first: concurrent approvals must not both apply (a CREATE
      // would duplicate the product). A later failure rolls this back.
      const claimed = await tx.productChange.updateMany({
        where: { id: change.id, status: 'PENDING' },
        data: { status: 'APPROVED', reviewedById: req.user.id, reviewedAt: new Date(), adminNote: adminNote || null },
      });
      if (claimed.count === 0) {
        const err = new Error('ALREADY_REVIEWED');
        err.code = 'ALREADY_REVIEWED';
        throw err;
      }
      let appliedProductId = change.productId;

      if (change.action === 'CREATE') {
        // If the vendor proposed variants, Product.stock is the sum —
        // else the legacy proposedStock is used.
        let proposedVariants = [];
        try {
          if (change.proposedVariants) proposedVariants = JSON.parse(change.proposedVariants);
        } catch { /* ignore */ }
        // Parse the proposed extras JSON snapshot. Empty/missing →
        // empty array. The proposedExtraCategories column is
        // JSON-encoded, not a join table reference, so it survives a
        // rejected-change cycle unchanged.
        const proposedPins = parseProposedPins(change.proposedExtraCategories);
        const stock = Array.isArray(proposedVariants) && proposedVariants.length > 0
          ? variantStockSum(proposedVariants)
          : (change.proposedStock ?? 0);
        // Placement flags on CREATE. null values fall through to the
        // schema defaults (home=true, deals=true, flash=false,
        // search=true) so vendors who don't touch the placement
        // section don't have to fill it in just to publish.
        const created = await tx.product.create({
          data: {
            vendorId: change.vendorId,
            name: change.proposedName,
            description: change.proposedDescription || '',
            priceCents: change.proposedPriceCents ?? 0,
            compareAtPriceCents: change.proposedCompareAtPriceCents ?? null,
            category: change.proposedCategory || 'Uncategorized',
            productKind: change.proposedProductKind || 'STANDARD',
            audience: change.proposedAudience ?? '',
            gender: change.proposedGender ?? '',
            subcategory: change.proposedSubcategory || null,
            ...(await resolveCategoryFks(tx, change.proposedCategory || 'Uncategorized', change.proposedSubcategory || null)),
            imageUrls: change.proposedImageUrls || '[]',
            stock,
            status: change.proposedStatus || 'LIVE',
            showOnHome:       change.proposedShowOnHome       ?? true,
            showOnDeals:      change.proposedShowOnDeals      ?? true,
            showOnFlashDeals: change.proposedShowOnFlashDeals ?? false,
            showOnSearch:     change.proposedShowOnSearch     ?? true,
            showOnRecentDeals: change.proposedShowOnRecentDeals ?? false,
            showOnNewArrivals: change.proposedShowOnNewArrivals ?? true,
            showOnCategorySpotlight: change.proposedShowOnCategorySpotlight ?? false,
            showOnBestSellers: change.proposedShowOnBestSellers ?? true,
            dealStartsAt: change.proposedDealStartsAt ?? null,
            dealEndsAt: change.proposedDealEndsAt ?? null,
            homePinOrder: change.proposedHomePinOrder ?? null,
          },
        });
        if (Array.isArray(proposedVariants) && proposedVariants.length > 0) {
          await applyVariants(tx, created.id, proposedVariants);
        }
        // Persist the proposed category pins (normalized on parse).
        await applyExtraCategories(tx, created.id, proposedPins);
        appliedProductId = created.id;
      } else if (change.action === 'UPDATE') {
        // Build the update payload from non-null proposed fields only.
        // For proposedCompareAtPriceCents, presence in the change is the
        // signal: null = "leave the existing value alone" (vendor didn't
        // touch the deal), non-null = "apply this value (could be null
        // if the vendor is removing the deal)". We use the column's
        // nullability to distinguish "absent" from "explicit null" — see
        // proposedCompareAtPriceCentsSet below.
        const data = {};
        if (change.proposedName !== null) data.name = change.proposedName;
        if (change.proposedDescription !== null) data.description = change.proposedDescription;
        if (change.proposedPriceCents !== null) data.priceCents = change.proposedPriceCents;
        if (change.proposedCategory !== null) data.category = change.proposedCategory;
        if (change.proposedProductKind !== null) data.productKind = change.proposedProductKind;
        if (change.proposedAudience !== null) data.audience = change.proposedAudience;
        if (change.proposedGender !== null) data.gender = change.proposedGender;
        if (change.proposedSubcategory !== null) data.subcategory = change.proposedSubcategory || null;
        if (change.proposedCategory !== null || change.proposedSubcategory !== null) {
          const cur = await tx.product.findUnique({ where: { id: change.productId }, select: { category: true, subcategory: true } });
          Object.assign(data, await resolveCategoryFks(tx, data.category ?? cur?.category, data.subcategory !== undefined ? data.subcategory : cur?.subcategory));
        }
        if (change.proposedImageUrls !== null) data.imageUrls = change.proposedImageUrls;
        if (change.proposedStock !== null) {
          data.stock = change.proposedStock;
          // Units sold (or returned) since the partner submitted still count.
          if (change.baseStock !== null) {
            const now = await tx.product.findUnique({ where: { id: change.productId }, select: { stock: true } });
            data.stock = Math.max(0, (now?.stock ?? 0) + change.proposedStock - change.baseStock);
          }
        }
        if (change.proposedStatus !== null) data.status = change.proposedStatus;
        // compareAtPriceCents — apply when the change explicitly proposes
        // one. The zod validator already enforces compareAt > priceCents
        // for CREATE; here we re-check on UPDATE so a stale change can't
        // be approved after the live price moved up to meet the deal.
        if (change.proposedCompareAtPriceCents !== null) {
          const currentProduct = await tx.product.findUnique({ where: { id: change.productId }, select: { priceCents: true } });
          if (!currentProduct) {
            throw new Error('PRODUCT_GONE');
          }
          const targetPrice = (change.proposedPriceCents != null) ? change.proposedPriceCents : currentProduct.priceCents;
          if (change.proposedCompareAtPriceCents <= targetPrice) {
            throw new Error('INVALID_COMPARE_AT');
          }
          data.compareAtPriceCents = change.proposedCompareAtPriceCents;
        } else if (data.priceCents !== undefined) {
          // New price reached the old crossed-out price: the deal is over.
          const cur = await tx.product.findUnique({ where: { id: change.productId }, select: { compareAtPriceCents: true } });
          if (cur?.compareAtPriceCents != null && cur.compareAtPriceCents <= data.priceCents) data.compareAtPriceCents = null;
        }
        for (const column of parseClears(change.proposedClears)) data[column] = null;
        // Variants: when the vendor set proposedVariants, replace the
        // existing variant set (variantsAction='replace') and recompute
        // Product.stock to keep the storefront's "in stock" filter honest.
        let proposedVariants = null;
        if (typeof change.proposedVariants === 'string' && change.proposedVariants) {
          try { proposedVariants = JSON.parse(change.proposedVariants); }
          catch { proposedVariants = []; }
        }
        if (Array.isArray(proposedVariants) && proposedVariants.some((v) => typeof v.baseStock === 'number')) {
          const rows = await tx.productVariant.findMany({ where: { productId: change.productId }, select: { id: true, stock: true } });
          const nowById = new Map(rows.map((v) => [v.id, v.stock]));
          proposedVariants = proposedVariants.map((v) => (typeof v.baseStock === 'number' && nowById.has(v.id)
            ? { ...v, stock: Math.max(0, nowById.get(v.id) + v.stock - v.baseStock) } : v));
        }
        if (Array.isArray(proposedVariants)) {
          if (proposedVariants.length > 0) {
            data.stock = variantStockSum(proposedVariants);
          } else {
            // Empty list — drop all variants. Stock is intentionally
            // untouched here so a vendor clearing variants doesn't
            // silently zero their inventory.
            if (data.stock === undefined) {
              const now = await tx.product.findUnique({ where: { id: change.productId }, select: { stock: true } });
              data.stock = now?.stock ?? 0;
            }
          }
        }
        // Placement flags on UPDATE. null = "leave the existing
        // Product column alone" (the standard proposed* convention),
        // non-null = "apply this value" (the admin cannot be more
        // permissive than the vendor's submission). Booleans are
        // unambiguous in SQLite: a non-null Boolean is always the
        // vendor's intent, so we can write the column directly.
        if (change.proposedShowOnHome       !== null) data.showOnHome       = change.proposedShowOnHome;
        if (change.proposedShowOnDeals      !== null) data.showOnDeals      = change.proposedShowOnDeals;
        if (change.proposedShowOnFlashDeals !== null) data.showOnFlashDeals = change.proposedShowOnFlashDeals;
        if (change.proposedShowOnSearch     !== null) data.showOnSearch     = change.proposedShowOnSearch;
        if (change.proposedShowOnRecentDeals !== null) data.showOnRecentDeals = change.proposedShowOnRecentDeals;
        if (change.proposedShowOnNewArrivals !== null) data.showOnNewArrivals = change.proposedShowOnNewArrivals;
        if (change.proposedShowOnCategorySpotlight !== null) data.showOnCategorySpotlight = change.proposedShowOnCategorySpotlight;
        if (change.proposedShowOnBestSellers !== null) data.showOnBestSellers = change.proposedShowOnBestSellers;
        if (change.proposedDealStartsAt !== null) data.dealStartsAt = change.proposedDealStartsAt;
        if (change.proposedDealEndsAt !== null) data.dealEndsAt = change.proposedDealEndsAt;
        if (change.proposedHomePinOrder !== null) data.homePinOrder = change.proposedHomePinOrder;
        const live = await tx.product.findUnique({ where: { id: change.productId }, select: { id: true } });
        if (!live) throw new Error('PRODUCT_GONE');
        await tx.product.update({ where: { id: change.productId }, data });
        if (Array.isArray(proposedVariants)) {
          await applyVariants(tx, change.productId, proposedVariants);
        }
        // Extra categories: presence in the change is the signal.
        // null = "leave existing CategoryExtra rows alone", non-null
        // (even an empty array) = "reconcile to this exact list".
        // We re-parse + re-trim on apply in case the JSON was edited
        // out-of-band or the vendor's submission slipped past the
        // form's client-side cap.
        if (change.proposedExtraCategories !== null) {
          await applyExtraCategories(tx, change.productId, parseProposedPins(change.proposedExtraCategories));
        }
      } else if (change.action === 'DELETE') {
        const live = await tx.product.findUnique({ where: { id: change.productId } });
        if (!live) throw new Error('PRODUCT_GONE');
        // Preserve order history by hiding instead of hard-deleting.
        const ordered = await tx.orderItem.findFirst({ where: { productId: change.productId } });
        if (ordered) {
          await tx.product.update({ where: { id: change.productId }, data: { status: 'HIDDEN' } });
        } else {
          await tx.product.delete({ where: { id: change.productId } });
          // The row is gone: keep a copy for the live update and the audit
          // log, and do not point the request at a product that no longer
          // exists (that failed the whole approval).
          deletedProduct = live;
          appliedProductId = null;
        }
      }

      const updated = await tx.productChange.update({
        where: { id: change.id },
        data: {
          status: 'APPROVED',
          reviewedById: req.user.id,
          reviewedAt: new Date(),
          adminNote: adminNote || null,
          productId: appliedProductId,
        },
        include: {
          vendor: { select: { id: true, businessName: true } },
          product: { select: { id: true, name: true } },
        },
      });
      return updated;
    });

    // Fan out the catalogue change to every connected client (customer +
    // admin + partner) BEFORE the vendor's personal "approved" ping, so
    // a list page subscribed via useNotificationStream refetches in sync
    // with the inbox bell. Re-read the product with the vendor relation so
    // notifyProductChange can include it in the SSE/catalog payload.
    let productForFanout = deletedProduct;
    if (result.productId) {
      productForFanout = await prisma.product.findUnique({
        where: { id: result.productId },
        include: {
          vendor: { select: { userId: true } },
          variants: { select: VARIANT_SELECT },
        },
      });
    }
    if (productForFanout) {
      const action = change.action === 'CREATE' ? 'create'
                    : change.action === 'UPDATE' ? 'update'
                    : 'delete';
      await notifyProductChange({ action, product: productForFanout });
    }

    await audit(req.user.id, {
      action: change.action === 'CREATE' ? 'product.create'
            : change.action === 'UPDATE' ? 'product.update'
            : 'product.delete',
      entityType: 'product',
      entityId: result.productId || change.productId,
      meta: { changeId: change.id, vendorId: change.vendorId, ...(deletedProduct ? { name: deletedProduct.name } : {}) },
    });

    // Notify the vendor that their change was approved.
    const vendorUser = await prisma.user.findUnique({
      where: { id: change.vendor.userId },
      select: { id: true },
    });
    if (vendorUser) {
      const productName = result.product?.name || deletedProduct?.name || change.proposedName || 'your product';
      await notify(vendorUser.id, {
        kind: 'product_approved',
        title: `Product change approved: ${productName}`,
        body: `Your ${change.action.toLowerCase()} request was approved${adminNote ? `. Note: ${adminNote}` : '.'}`,
        link: '/vendor/products',
        meta: { changeId: change.id, productId: result.productId, action: change.action },
      });
    }

    res.json({ change: parseChange(result) });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    // Sentinel errors thrown from inside the approve transaction. The
    // product vanished between submit and approve, or the live price
    // moved up so a stale deal no longer satisfies the cross-field
    // invariant. Both are 4xx — the client should re-fetch and retry.
    if (err && err.message === 'PRODUCT_GONE') {
      return res.status(404).json({ error: 'PRODUCT_GONE' });
    }
    if (err && err.code === 'ALREADY_REVIEWED') {
      return res.status(409).json({ error: 'ALREADY_REVIEWED' });
    }
    if (err && err.message === 'INVALID_COMPARE_AT') {
      return res.status(409).json({
        error: 'INVALID_COMPARE_AT',
        message: 'compareAtPriceCents must be greater than priceCents on the live product. Refresh and try again.',
      });
    }
    next(err);
  }
});

// Admin rejects a change — leaves live data untouched.
router.post('/:id/reject', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const { adminNote } = adminReview.parse(req.body || {});
    if (!adminNote || !adminNote.trim()) {
      return res.status(400).json({ error: 'NOTE_REQUIRED' });
    }
    const change = await prisma.productChange.findUnique({ where: { id: req.params.id } });
    if (!change) return res.status(404).json({ error: 'NOT_FOUND' });
    if (change.status !== 'PENDING') return res.status(409).json({ error: 'ALREADY_REVIEWED' });

    const claimed = await prisma.productChange.updateMany({
      where: { id: change.id, status: 'PENDING' },
      data: {
        status: 'REJECTED',
        reviewedById: req.user.id,
        reviewedAt: new Date(),
        adminNote: adminNote.trim(),
      },
    });
    if (claimed.count === 0) return res.status(409).json({ error: 'ALREADY_REVIEWED' });
    const updated = await prisma.productChange.findUnique({
      where: { id: change.id },
      include: { vendor: { select: { id: true, userId: true, businessName: true } } },
    });

    await audit(req.user.id, {
      action: 'product.reject',
      entityType: 'product',
      entityId: change.productId,
      meta: { changeId: change.id, vendorId: change.vendorId, adminNote: adminNote.trim() },
    });

    if (updated.vendor) {
      const product = change.productId
        ? await prisma.product.findUnique({ where: { id: change.productId }, select: { name: true } })
        : null;
      const productName = product?.name || change.proposedName || 'your product';
      await notify(updated.vendor.userId, {
        kind: 'product_rejected',
        title: `Product change rejected: ${productName}`,
        body: `Reason: ${adminNote.trim()}`,
        link: '/vendor/products',
        meta: { changeId: change.id, productId: change.productId, action: change.action },
      });
    }

    res.json({ change: parseChange(updated) });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

module.exports = router;