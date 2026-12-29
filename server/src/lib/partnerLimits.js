'use strict';
/**
 * What a partner's product request may contain, checked once for all
 * three submission routes (POST/PATCH /api/products, POST
 * /api/product-changes) so no route can be used to skip a limit.
 */
const { prisma } = require('../prisma');
const { getRules } = require('./platformRules');
const { balanceOf } = require('./ledger');
const { normalizeExtraCategories } = require('./placement');

class PartnerLimitError extends Error {
  constructor(status, code, extra = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}
const sendLimit = (res, err) => res.status(err.status).json({ error: err.code, ...err.extra });

async function assertCanSubmit({ vendorId, action, data = {}, product = null }) {
  const rules = await getRules();
  const pending = await prisma.productChange.count({ where: { vendorId, status: 'PENDING' } });
  if (pending >= rules.partnerMaxPendingChanges) {
    throw new PartnerLimitError(429, 'TOO_MANY_PENDING_REQUESTS', { limit: rules.partnerMaxPendingChanges });
  }
  if (action === 'CREATE') {
    const [live, waiting] = await Promise.all([
      prisma.product.count({ where: { vendorId } }),
      prisma.productChange.count({ where: { vendorId, status: 'PENDING', action: 'CREATE' } }),
    ]);
    if (live + waiting >= rules.partnerMaxProducts) {
      throw new PartnerLimitError(403, 'PRODUCT_LIMIT_REACHED', { limit: rules.partnerMaxProducts });
    }
  }
  const price = data.priceCents ?? product?.priceCents;
  if (data.compareAtPriceCents != null && price != null && data.compareAtPriceCents > price) {
    const pct = ((data.compareAtPriceCents - price) / data.compareAtPriceCents) * 100;
    if (pct > rules.partnerMaxDiscountPercent) {
      throw new PartnerLimitError(400, 'DISCOUNT_TOO_HIGH', { limit: rules.partnerMaxDiscountPercent });
    }
  }
}

/**
 * May this partner deliver the order themselves (and keep the COD cash)?
 * Self-delivered COD turns into commission the store owes Yobou.
 */
async function assertCanSelfDeliver(vendorId) {
  const rules = await getRules();
  if (!rules.partnerSelfDelivery) throw new PartnerLimitError(403, 'SELF_DELIVERY_DISABLED');
  const debt = -(await balanceOf(vendorId));
  if (debt > rules.partnerMaxDebtFcfa) {
    throw new PartnerLimitError(403, 'COMMISSION_DEBT_LIMIT', { debtCents: debt, limitCents: rules.partnerMaxDebtFcfa });
  }
}

// ---------------------------------------------------------------------------
// Edit requests. The partner form posts the whole product; keeping values
// that did not change would overwrite edits an admin made in the meantime.
// ---------------------------------------------------------------------------
const CLEARABLE = ['compareAtPriceCents', 'dealStartsAt', 'dealEndsAt', 'homePinOrder'];
const DATE_FIELDS = new Set(['dealStartsAt', 'dealEndsAt']);
const TEXT_FIELDS = new Set(['subcategory', 'audience', 'gender', 'description']);

function same(key, next, current) {
  if (DATE_FIELDS.has(key)) {
    return (next ? new Date(next).getTime() : null) === (current ? new Date(current).getTime() : null);
  }
  if (TEXT_FIELDS.has(key)) return String(next || '').trim() === String(current || '').trim();
  return next === current;
}

const VARIANT_KEYS = ['color', 'size', 'material', 'quality', 'priceCents', 'active', 'sku', 'stock'];
function parseUrls(raw) {
  if (Array.isArray(raw)) return raw;
  try { return JSON.parse(raw || '[]'); } catch { return []; }
}
function sameVariants(next, current) {
  if (next.length !== current.length) return false;
  const byId = new Map(current.map((v) => [v.id, v]));
  return next.every((v) => {
    const c = byId.get(v.id);
    return c && VARIANT_KEYS.every((k) => (v[k] ?? null) === (c[k] ?? null))
      && JSON.stringify(v.imageUrls || []) === JSON.stringify(parseUrls(c.imageUrls));
  });
}

/**
 * Reduce an edit to what really changed against the live product.
 * Returns { data, clears, baseStock }. `product` must include `variants`
 * and `extraCategories`.
 */
function diffEdit(data, product) {
  const out = {};
  const clears = [];
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined || key === 'action' || key === 'productId') continue;
    if (key === 'variants') {
      if (sameVariants(value, product.variants || [])) continue;
      const live = new Map((product.variants || []).map((v) => [v.id, v.stock]));
      out.variants = value.map((v) => (v.id && live.has(v.id) ? { ...v, baseStock: live.get(v.id) } : v));
    } else if (key === 'imageUrls') {
      if (JSON.stringify(value) !== JSON.stringify(parseUrls(product.imageUrls))) out[key] = value;
    } else if (key === 'extraCategories') {
      const pins = (list) => JSON.stringify(normalizeExtraCategories(list)
        .map((p) => `${p.name}/${p.subcategory || ''}`).sort());
      if (pins(value) !== pins(product.extraCategories || [])) out[key] = value;
    } else if (!same(key, value, product[key])) {
      out[key] = value;
      if (value === null && CLEARABLE.includes(key)) clears.push(key);
    }
  }
  // Variant products carry stock per row; the parent value is derived.
  if ((out.variants && out.variants.length > 0)
    || (data.variants === undefined && (product.variants || []).length > 0)
    || ((data.variants || []).length > 0 && !out.variants)) delete out.stock;
  return { data: out, clears, baseStock: out.stock !== undefined ? product.stock : null };
}

module.exports = { PartnerLimitError, sendLimit, assertCanSubmit, assertCanSelfDeliver, diffEdit };
