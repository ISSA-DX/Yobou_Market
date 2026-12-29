const express = require('express');
const { z } = require('zod');
const { prisma } = require('../prisma');
const { orderCreate, orderStatus, orderCancel, orderShip } = require('../lib/validators');
const { requireAuth, requireRole, requireApprovedVendor } = require('../auth/middleware');
const { pay } = require('../lib/paymentSimulator');
const { notify, notifyOrderAudience, audit, pushAvailability } = require('../lib/notifications');
const { scopeOrderToVendor } = require('../lib/vendorScope');
const { trackingFor } = require('../lib/tracking');
const { recordEarnings } = require('../lib/ledger');
const { evaluateCoupon, redeemCoupon, releaseCoupon, CouponError } = require('../lib/coupons');
const { sendMail, orderConfirmationEmail } = require('../lib/mailer');
const { appUrl } = require('../lib/appUrls');
const { formatFCFA } = require('../lib/currency');
const { claimOrder, sendOrderChanged } = require('../lib/orderClaim');
const { getRules } = require('../lib/platformRules');
const { PartnerLimitError, sendLimit, assertCanSelfDeliver } = require('../lib/partnerLimits');

const router = express.Router();

const STATUS_ORDER = ['PLACED', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED'];
const TERMINAL_STATUSES = ['DELIVERED', 'CANCELLED', 'REFUNDED'];

// Delivery fee: NOT yet decided by the owner (à confirmer). Orders
// therefore carry shippingCents = 0 and totals exclude any delivery
// fee — never invent a fee. Responses flag deliveryFeeToConfirm so
// clients display « frais de livraison à confirmer », not "free".
const SHIPPING_CENTS = 0;
// Only cash on delivery is active; card/PayPal/mobile money are
// paused (historical orders keep displaying their method).
const ACTIVE_PAYMENT_METHODS = ['COD'];
const KNOWN_PAYMENT_METHODS = ['CARD', 'PAYPAL', 'COD', 'MOBILE_MONEY'];

function statusIndex(status) {
  return STATUS_ORDER.indexOf(status);
}

function parseProductImages(product) {
  if (!product || typeof product.imageUrls !== 'string') return product;
  try {
    return { ...product, imageUrls: JSON.parse(product.imageUrls) };
  } catch {
    return { ...product, imageUrls: [] };
  }
}

// Human label for the chosen variant, snapshotted on the order item.
function variantLabel(variant) {
  if (!variant) return null;
  const parts = [variant.color, variant.size, variant.material, variant.quality]
    .filter((s) => typeof s === 'string' && s.trim());
  return parts.length ? parts.join(' · ') : null;
}

function parseOrder(order, { deliveryFeeToConfirm } = {}) {
  if (!order) return order;
  const flagged = {
    ...order,
    // Derived, not stored (no migration): a 0 shipping amount means
    // the delivery fee is still to be confirmed, not free delivery.
    deliveryFeeToConfirm: deliveryFeeToConfirm ?? order.shippingCents === 0,
  };
  if (!order.items) return flagged;
  return {
    ...flagged,
    items: order.items.map((i) => ({
      ...i,
      // Legacy rows predate the snapshot column: derive from the live
      // variant when it still exists.
      variantLabel: i.variantLabel ?? variantLabel(i.variant),
      product: parseProductImages(i.product),
    })),
  };
}

async function courierManaged(orderId) {
  const d = await prisma.delivery.findUnique({ where: { orderId }, select: { status: true } });
  return Boolean(d && d.status !== 'FAILED');
}

// Partner guard for legacy order endpoints: approved vendor, owns an
// item, and the order is not mixed-vendor (one partner must never move
// another store's sale). Returns an error payload or null.
function vendorOrderGuard(req, order) {
  if (req.user.role !== 'VENDOR') return null;
  if (!req.user.vendor || req.user.vendor.status !== 'APPROVED') return [403, 'VENDOR_PENDING'];
  if (!order.items.some((i) => i.product.vendorId === req.user.vendor.id)) return [404, 'NOT_FOUND'];
  if (order.items.some((i) => i.product.vendorId !== req.user.vendor.id)) return [409, 'MIXED_VENDOR_ORDER'];
  return null;
}
const vendorResponse = (req, order) => (req.user.role === 'VENDOR'
  ? parseOrder(scopeOrderToVendor(order, req.user.vendor.id), { deliveryFeeToConfirm: false })
  : parseOrder(order));

router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 100));
    const orders = await prisma.order.findMany({
      where: { userId: req.user.id },
      include: {
        items: { include: { product: true, variant: true } },
        timeline: { orderBy: { at: 'asc' } },
        address: true,
        refunds: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    res.json({ orders: orders.map(parseOrder) });
  } catch (err) { next(err); }
});


// Distinct products from the user's recent non-cancelled/refunded orders,
// surfaced on the home page as a "Buy Again" horizontal row.
router.get('/buy-again', async (req, res, next) => {
  try {
    const orders = await prisma.order.findMany({
      where: {
        userId: req.user.id,
        status: { notIn: ['CANCELLED', 'REFUNDED'] },
      },
      orderBy: { createdAt: 'desc' },
      take: 3,
      include: { items: { include: { product: true } } },
    });

    const seen = new Map();
    for (const order of orders) {
      for (const item of order.items) {
        const p = item.product;
        if (!p || p.status !== 'LIVE') continue;
        if (!seen.has(p.id)) {
          seen.set(p.id, {
            ...parseProductImages(p),
            lastOrderedAt: order.createdAt,
            lastQuantity: item.quantity,
          });
        }
      }
    }

    res.json({ products: Array.from(seen.values()).slice(0, 10) });
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: {
        items: { include: { product: true, variant: true } },
        timeline: { orderBy: { at: 'asc' } },
        user: { select: { id: true, name: true, email: true } },
        address: true,
        delivery: { include: { driver: { select: { name: true, phone: true } } } },
        mobileMoneyTxns: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    if (!order) return res.status(404).json({ error: 'NOT_FOUND' });
    const isOwner = order.userId === req.user.id;
    const isAdmin = req.user.role === 'ADMIN';
    const isVendor =
      req.user.role === 'VENDOR' && req.user.vendor?.status === 'APPROVED' &&
      order.items.some((i) => i.product.vendorId === req.user.vendor?.id);
    if (!isOwner && !isAdmin && !isVendor) return res.status(403).json({ error: 'FORBIDDEN' });
    // A 6-digit code is recovered from its hash in milliseconds; the
    // customer reads their code from /tracking, nobody needs the hash.
    if (order.delivery) { delete order.delivery.deliveryCode; delete order.delivery.deliveryCodeHash; }
    // Vendors only see their own line items, never other stores' products.
    if (!isOwner && !isAdmin) {
      return res.json({ order: parseOrder(scopeOrderToVendor(order, req.user.vendor.id), { deliveryFeeToConfirm: false }) });
    }
    res.json({ order: parseOrder(order) });
  } catch (err) { next(err); }
});

// Courier tracking for one order, shaped for the caller's role — see
// lib/tracking.js for what each audience can see. `tracking` is null when
// the order isn't handled by a Yobou courier.
router.get('/:id/tracking', async (req, res, next) => {
  try {
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      select: { userId: true, items: { select: { product: { select: { vendorId: true } } } } },
    });
    if (!order) return res.status(404).json({ error: 'NOT_FOUND' });
    let audience = null;
    if (req.user.role === 'ADMIN') audience = 'admin';
    else if (order.userId === req.user.id) audience = 'customer';
    else if (req.user.role === 'VENDOR' && req.user.vendor?.status === 'APPROVED' && order.items.some((i) => i.product.vendorId === req.user.vendor?.id)) audience = 'vendor';
    if (!audience) return res.status(403).json({ error: 'FORBIDDEN' });
    res.json({ tracking: await trackingFor(req.params.id, audience) });
  } catch (err) { next(err); }
});

// Customer rates the Yobou courier once the order is delivered.
const courierRating = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional(),
});

router.post('/:id/rate-courier', async (req, res, next) => {
  try {
    const data = courierRating.parse(req.body || {});
    const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: { delivery: true } });
    if (!order || order.userId !== req.user.id) return res.status(404).json({ error: 'NOT_FOUND' });
    if (!order.delivery || order.delivery.status !== 'DELIVERED') return res.status(409).json({ error: 'NOT_DELIVERED' });
    if (order.delivery.rating) return res.status(409).json({ error: 'ALREADY_RATED' });
    const claimed = await prisma.delivery.updateMany({
      where: { id: order.delivery.id, rating: null },
      data: { rating: data.rating, ratingComment: data.comment || null, ratedAt: new Date() },
    });
    if (claimed.count === 0) return res.status(409).json({ error: 'ALREADY_RATED' });
    const delivery = await prisma.delivery.findUnique({ where: { id: order.delivery.id } });
    if (delivery.driverId) {
      await notify(delivery.driverId, {
        kind: 'courier_rated',
        title: `You got ${data.rating}★`,
        body: data.comment ? `“${data.comment.slice(0, 120)}”` : `Order #${order.id.slice(-6).toUpperCase()} was rated.`,
        link: '/courier',
      });
    }
    res.json({ rating: { stars: delivery.rating, comment: delivery.ratingComment, at: delivery.ratedAt } });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const requestedMethod = req.body && req.body.paymentMethod;
    if (KNOWN_PAYMENT_METHODS.includes(requestedMethod) && !ACTIVE_PAYMENT_METHODS.includes(requestedMethod)) {
      return res.status(400).json({
        error: 'PAYMENT_PAUSED',
        paymentMethod: requestedMethod,
        allowedPaymentMethods: ACTIVE_PAYMENT_METHODS,
      });
    }
    const data = orderCreate.parse(req.body);

    // Idempotency (stage-2): flaky-network retries must not duplicate
    // COD orders. Client sends a UUID per checkout attempt in the
    // Idempotency-Key header and reuses it on retry.
    const rawKey = req.get('Idempotency-Key');
    const idempotencyKey =
      typeof rawKey === 'string' && /^[A-Za-z0-9-]{8,128}$/.test(rawKey.trim())
        ? rawKey.trim()
        : null;

    if (idempotencyKey) {
      const existing = await prisma.order.findFirst({
        where: { userId: req.user.id, idempotencyKey },
        include: { items: { include: { product: true, variant: true } }, timeline: true, address: true },
      });
      if (existing) {
        return res.status(200).json({ order: parseOrder(existing), idempotentReplay: true, deliveryFeeToConfirm: existing.shippingCents === 0 });
      }
    }

    if (!(await getRules()).acceptingOrders) {
      return res.status(503).json({ error: 'ORDERS_PAUSED', message: 'Yobou is not taking new orders right now. Please try again later.' });
    }

    // Address must exist and belong to the current user.
    const address = await prisma.address.findFirst({
      where: { id: data.addressId, userId: req.user.id },
    });
    if (!address) return res.status(400).json({ error: 'ADDRESS_INVALID' });
    // P0 COD checkout: no phone/quartier = courier cannot deliver.
    if (!address.phone || !address.quartier) {
      return res.status(400).json({ error: 'ADDRESS_CONTACT_REQUIRED', fields: ['phone', 'quartier'] });
    }

    // Only the rows the shopper explicitly ticked flow into the order.
    // Unselected rows stay in the cart for a future checkout pass —
    // this is the Amazon-style "save these for later" behavior.
    const items = await prisma.cartItem.findMany({
      where: { userId: req.user.id, selectedForCheckout: true },
      include: { product: { include: { variants: { select: { id: true }, take: 1 }, vendor: { select: { status: true } } } }, variant: true },
    });
    if (items.length === 0) {
      // Distinguish "no items at all" from "items in cart but all
      // unchecked" so the SPA can render a targeted hint instead of
      // a generic "your cart is empty" — both are user-fixable.
      const totalCount = await prisma.cartItem.count({ where: { userId: req.user.id } });
      return res.status(400).json({
        error: totalCount > 0 ? 'NO_SELECTION' : 'CART_EMPTY',
        totalCount,
      });
    }

    // Stock validation. For variant products, prefer the variant's
    // own stock — the variant is the actual SKU we are holding back
    // for this order. Falls back to Product.stock for legacy non-
    // variant products. Without this guard a guest could select a
    // color/size that's out of stock but whose sibling variants
    // summed make the parent Product.stock look healthy, and the
    // payment + stock-decrement transaction would either wrongly
    // succeed or wrongly charge.
    for (const item of items) {
      if (item.product.status !== 'LIVE'
        || (item.product.vendorId && item.product.vendor?.status !== 'APPROVED')) {
        return res.status(400).json({ error: 'PRODUCT_NOT_AVAILABLE', productId: item.product.id });
      }
      // Partners cannot buy their own products (self-dealing / fake COD earnings).
      if (req.user.vendor && item.product.vendorId === req.user.vendor.id) {
        return res.status(403).json({ error: 'SELF_PURCHASE_FORBIDDEN', productId: item.product.id });
      }
      // P0 zero-price guard: legacy 0-FCFA LIVE rows are not orderable.
      if ((item.variant?.priceCents ?? item.product.priceCents) <= 0) {
        return res.status(400).json({ error: 'PRODUCT_PRICE_NOT_SET', productId: item.product.id });
      }
      // A variant product ordered without a variant would decrement the
      // parent stock but no variant row — overselling every variant.
      if (!item.variantId && item.product.variants && item.product.variants.length > 0) {
        return res.status(400).json({ error: 'VARIANT_REQUIRED', productId: item.product.id });
      }
      if (item.variant && item.variant.active === false) {
        return res.status(400).json({
          error: 'VARIANT_NOT_AVAILABLE', productId: item.product.id, variantId: item.variantId,
        });
      }
      const variantStock = item.variant && typeof item.variant.stock === 'number' ? item.variant.stock : null;
      const stockForCheck = variantStock != null ? variantStock : item.product.stock;
      if (stockForCheck < item.quantity) {
        return res.status(400).json({
          error: 'INSUFFICIENT_STOCK',
          productId: item.product.id,
          // Echo the variant id when relevant so the UI can render
          // "Size M is out of stock" instead of a generic error.
          variantId: item.variantId || undefined,
          available: stockForCheck,
          requested: item.quantity,
        });
      }
    }

    const subtotalCents = items.reduce(
      (s, i) => s + (i.variant?.priceCents ?? i.product.priceCents) * i.quantity, 0);
    const shippingCents = SHIPPING_CENTS; // à confirmer — excluded from total
    // Promo code: validated before charging so a bad code never takes money.
    let promo = null;
    if (data.couponCode) {
      try {
        promo = await evaluateCoupon(prisma, { code: data.couponCode, userId: req.user.id, subtotalCents });
      } catch (e) {
        if (e instanceof CouponError) return res.status(400).json({ error: e.code, ...e.extra });
        throw e;
      }
    }
    const discountCents = promo ? promo.discountCents : 0;
    const totalCents = subtotalCents - discountCents + shippingCents;

    const result = await pay({
      method: data.paymentMethod,
      amountCents: totalCents,
      card: data.card,
      mobileMoney: data.mobileMoney ? { ...data.mobileMoney, orderId: 'pending' } : undefined,
    });

    if (!result.ok) {
      return res.status(402).json({ error: 'PAYMENT_FAILED', payment: result });
    }

    const initialStatus = 'PLACED'; // COD only while other payments are paused

    let order;
    try {
      order = await prisma.$transaction(async (tx) => {
      // Oversell-proof decrement (stage-2): conditional update inside
      // the transaction. Two buyers racing for the last unit cannot
      // both succeed; the loser rolls back with INSUFFICIENT_STOCK.
      // Aggregated per product/variant: the same product can appear on
      // several cart rows via different variants.
      const byProduct = new Map();
      const byVariant = new Map();
      for (const item of items) {
        byProduct.set(item.productId, (byProduct.get(item.productId) || 0) + item.quantity);
        if (item.variantId) {
          byVariant.set(item.variantId, (byVariant.get(item.variantId) || 0) + item.quantity);
        }
      }
      for (const [productId, qty] of byProduct) {
        const { count } = await tx.product.updateMany({
          where: { id: productId, stock: { gte: qty } },
          data: { stock: { decrement: qty } },
        });
        if (count !== 1) {
          const e = new Error('INSUFFICIENT_STOCK');
          e.code = 'INSUFFICIENT_STOCK';
          e.productId = productId;
          throw e;
        }
      }
      for (const [variantId, qty] of byVariant) {
        const { count } = await tx.productVariant.updateMany({
          // active:true makes the decrement race-proof against a variant
          // being deactivated between the pre-check and this transaction.
          where: { id: variantId, active: true, stock: { gte: qty } },
          data: { stock: { decrement: qty } },
        });
        if (count !== 1) {
          const e = new Error('INSUFFICIENT_STOCK');
          e.code = 'INSUFFICIENT_STOCK';
          e.variantId = variantId;
          throw e;
        }
      }

      const created = await tx.order.create({
        data: {
          userId: req.user.id,
          addressId: data.addressId,
          subtotalCents,
          shippingCents,
          discountCents,
          couponCode: promo ? promo.coupon.code : null,
          totalCents,
          paymentMethod: data.paymentMethod,
          paymentTxnId: result.txnId,
          idempotencyKey,
          status: initialStatus,
          snapshotName: address.recipientName || req.user.name,
          snapshotPhone: address.phone,
          snapshotQuartier: address.quartier,
          snapshotLandmark: address.landmark || null,
          snapshotLine1: address.line1,
          snapshotCity: address.city,
          snapshotState: address.state,
          snapshotPostal: address.postal,
          items: {
            create: items.map((i) => ({
              productId: i.productId,
              variantId: i.variantId || null,
              quantity: i.quantity,
              // Snapshot: variant price when set, else product price.
              priceCents: i.variant?.priceCents ?? i.product.priceCents,
              variantLabel: variantLabel(i.variant),
            })),
          },
          timeline: {
            create: [
              { status: 'PLACED', actorRole: 'SYSTEM' },
              ...(initialStatus !== 'PLACED' ? [{ status: initialStatus, actorRole: 'SYSTEM' }] : []),
            ],
          },
        },
        include: {
          items: { include: { product: true, variant: true } },
          timeline: true,
          address: true,
        },
      });

      // Wipe only the rows that became order items. Rows the shopper
      // deliberately left unselected stay in the cart for a future
      // checkout pass.
      await tx.cartItem.deleteMany({
        where: { userId: req.user.id, selectedForCheckout: true },
      });

      if (promo) {
        await redeemCoupon(tx, { coupon: promo.coupon, userId: req.user.id, orderId: created.id, discountCents });
      }


      return created;
      });
    } catch (err) {
      // Concurrent same-key race: both requests passed the pre-check;
      // the unique constraint failed one transaction. Return the
      // winner's order instead of an error.
      if (idempotencyKey && err && err.code === 'P2002') {
        const existing = await prisma.order.findFirst({
          where: { userId: req.user.id, idempotencyKey },
          include: { items: { include: { product: true, variant: true } }, timeline: true, address: true },
        });
        if (existing) {
          return res.status(200).json({ order: parseOrder(existing), idempotentReplay: true, deliveryFeeToConfirm: existing.shippingCents === 0 });
        }
      }
      throw err;
    }

    pushAvailability(order.items, 'sold').catch(() => {});

    // Email receipt (guest accounts are skipped by the mailer).
    sendMail({
      to: req.user.email,
      ...orderConfirmationEmail({
        name: req.user.name,
        language: req.user.language,
        order,
        url: appUrl('shopper', `orders/${order.id}/track`),
      }),
    }).catch(() => {});

    // Notify vendors of the new order (customer notification is in-app;
    // we send a 'order_placed' notification to each vendor for the new
    // order they need to fulfill).
    notifyOrderAudience(order, {
      kind: 'order_placed',
      title: 'New order received',
      body: `Order #${order.id.slice(-6).toUpperCase()} placed (${formatFCFA(order.totalCents)} total).`,
      link: `/orders/${order.id}/track`,
      meta: { orderId: order.id, status: order.status, totalCents: order.totalCents },
    }).catch((err) => console.error('[notifyOrderAudience]', err));

    res.status(201).json({ order: parseOrder(order), payment: result, deliveryFeeToConfirm: true });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    // Last use of a code claimed by someone else between preview and commit.
    if (err instanceof CouponError) return res.status(400).json({ error: err.code });
    if (err && err.code === 'INSUFFICIENT_STOCK') {
      return res.status(409).json({
        error: 'INSUFFICIENT_STOCK',
        productId: err.productId,
        variantId: err.variantId,
      });
    }
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Status transitions
// ---------------------------------------------------------------------------

/**
 * Admin or vendor advances the order along the lifecycle state machine.
 * PATCH /api/orders/:id/status
 *
 * Body: { status, note? }
 *
 * Vendor restrictions: cannot set DELIVERED or CANCELLED. Cannot act on
 * PLACED orders unless payment is COD. Cannot transition backwards.
 *
 * Admin: can set any forward status, plus CANCELLED (handled by the
 * dedicated /api/admin/orders/:id/cancel endpoint to capture a reason).
 * Admin can set REFUNDED only via the refund-approval flow.
 */
router.patch('/:id/status', requireRole('ADMIN', 'VENDOR'), async (req, res, next) => {
  try {
    const data = orderStatus.parse(req.body);
    if (data.status === 'REFUNDED') {
      return res.status(400).json({ error: 'USE_REFUND_FLOW' });
    }
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: { items: { include: { product: true } } },
    });
    if (!order) return res.status(404).json({ error: 'NOT_FOUND' });
    const guard = vendorOrderGuard(req, order);
    if (guard) return res.status(guard[0]).json({ error: guard[1] });
    if (req.user.role === 'VENDOR' && ['PAID', 'SHIPPED', 'DELIVERED'].includes(data.status)) {
      // Partners never mark payment received; ship/deliver go through
      // the dedicated vendor endpoints (tracking + COD ledger rules).
      return res.status(403).json({ error: 'FORBIDDEN' });
    }

    if (TERMINAL_STATUSES.includes(order.status)) {
      return res.status(409).json({ error: 'ORDER_ALREADY_FINAL' });
    }

    // State machine: forward only. CANCELLED is no longer routed here —
    // use POST /api/admin/orders/:id/cancel for the admin cancel flow
    // with a mandatory reason.
    if (data.status === 'CANCELLED') {
      return res.status(400).json({ error: 'USE_CANCEL_ENDPOINT' });
    }

    if (order.status === data.status) {
      return res.json({ order: vendorResponse(req, order), unchanged: true });
    }
    const currentIdx = statusIndex(order.status);
    const nextIdx = statusIndex(data.status);
    if (order.status !== data.status && (nextIdx < currentIdx || nextIdx === -1)) {
      return res.status(400).json({ error: 'INVALID_STATUS_TRANSITION' });
    }

    // P0: nobody (admin included) jumps a courier-managed COD order to
    // DELIVERED/SHIPPED — that bypasses hand-over code + cash collection.
    if (['SHIPPED', 'DELIVERED'].includes(data.status) && (await courierManaged(order.id))) {
      return res.status(409).json({ error: 'COURIER_MANAGED' });
    }
    const note = req.body?.note ? String(req.body.note).slice(0, 500) : null;

    const updated = await prisma.$transaction(async (tx) => {
      await claimOrder(tx, order, data.status);
      const result = await tx.order.update({
        where: { id: req.params.id },
        data: {
          status: data.status,
          timeline: {
            create: {
              status: data.status,
              actorId: req.user.id,
              actorRole: req.user.role,
              note,
            },
          },
        },
        include: { items: { include: { product: { include: { vendor: true } } } }, timeline: { orderBy: { at: 'asc' } } },
      });
      // For SHIPPED transitions via the bare status endpoint, we don't
      // have a tracking number — fall back to "no carrier". Use the
      // dedicated ship endpoint to attach tracking.
      if (data.status === 'SHIPPED' && !result.shippedAt) {
        await tx.order.update({
          where: { id: result.id },
          data: { shippedAt: new Date() },
        });
      }
      if (data.status === 'DELIVERED') await recordEarnings(tx, result.id, req.user.role === 'VENDOR' && result.paymentMethod === 'COD' ? { codCollectedByVendorId: req.user.vendor.id } : {});
      await notifyOrderAudience(result, {
        kind: 'order_status',
        title: statusTitle(data.status),
        body: statusBody(data.status, result.id),
        link: `/orders/${result.id}/track`,
        meta: { orderId: result.id, status: data.status, note },
      }, tx);
      return result;
    });

    if (req.user.role === 'ADMIN') {
      await audit(req.user.id, {
        action: 'order.status',
        entityType: 'order',
        entityId: updated.id,
        meta: { status: data.status, note },
      });
    }

    res.json({ order: vendorResponse(req, updated) });
  } catch (err) {
    if (err.code === 'ORDER_CHANGED') return sendOrderChanged(res);
    if (err instanceof PartnerLimitError) return sendLimit(res, err);
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Cancel — admin (any non-terminal order, reason required) or the
// customer who owns the order (until it ships / is courier-managed).
// Restores stock by default and releases the coupon.
// ---------------------------------------------------------------------------
router.post('/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: { items: true },
    });
    if (!order) return res.status(404).json({ error: 'NOT_FOUND' });
    if (TERMINAL_STATUSES.includes(order.status)) {
      return res.status(409).json({ error: 'ORDER_ALREADY_FINAL' });
    }

    const isAdmin = req.user.role === 'ADMIN';
    const isOwner = order.userId === req.user.id;
    if (!isAdmin && !isOwner) return res.status(403).json({ error: 'FORBIDDEN' });

    // Customers may cancel their own order until it ships / is picked
    // up by a courier. After that, refusal-at-door and admin handling
    // are the paths (COD returns flow is a separate, later item).
    if (!isAdmin) {
      const cancellable = ['PLACED', 'PAID', 'PROCESSING'];
      if (!cancellable.includes(order.status) || (await courierManaged(order.id))) {
        return res.status(409).json({ error: 'ORDER_NOT_CANCELLABLE', currentStatus: order.status });
      }
    }

    // Admin keeps the validated body (reason required). For customers,
    // reason is optional and stock is always restored.
    const data = isAdmin
      ? orderCancel.parse(req.body)
      : {
          reason: typeof req.body?.reason === 'string' && req.body.reason.trim()
            ? req.body.reason.trim().slice(0, 500)
            : 'CUSTOMER_CANCELLED',
          restoreStock: true,
        };

    const updated = await prisma.$transaction(async (tx) => {
      // Claim the transition first: concurrent cancels must not both
      // restore stock / release the coupon.
      const claimed = await tx.order.updateMany({
        where: { id: order.id, status: { notIn: TERMINAL_STATUSES } },
        data: { status: 'CANCELLED' },
      });
      if (claimed.count === 0) {
        const err = new Error('ORDER_ALREADY_FINAL');
        err.code = 'ORDER_ALREADY_FINAL';
        throw err;
      }
      // Withdraw any live courier job so the driver is not sent for a
      // cancelled order.
      await tx.delivery.updateMany({
        where: { orderId: order.id, status: { in: ['ASSIGNED', 'PICKED_UP'] } },
        data: { status: 'FAILED', failReason: 'ORDER_CANCELLED' },
      });
      if (data.restoreStock) {
        for (const item of order.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stock: { increment: item.quantity } },
          });
          if (item.variantId) {
            await tx.productVariant.update({
              where: { id: item.variantId },
              data: { stock: { increment: item.quantity } },
            }).catch(() => {}); // variant may have been deleted since
          }
        }
      }
      await releaseCoupon(tx, order.id);
      const orderUpdate = await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'CANCELLED',
          cancelReason: data.reason,
          cancelledBy: req.user.id,
          timeline: {
            create: {
              status: 'CANCELLED',
              actorId: req.user.id,
              actorRole: isAdmin ? 'ADMIN' : 'CUSTOMER',
              note: data.reason,
            },
          },
        },
        include: { items: { include: { product: { include: { vendor: true } } } }, timeline: { orderBy: { at: 'asc' } } },
      });
      // Fan out notifications on the SAME connection so we don't hit the
      // pool-snapshot race. Notify is fire-and-forget for SSE push, but the
      // notification rows are written here in-tx.
      await notifyOrderAudience(orderUpdate, {
        kind: 'order_cancelled',
        title: 'Order cancelled',
        body: `Order #${orderUpdate.id.slice(-6).toUpperCase()} was cancelled. Reason: ${data.reason}`,
        link: `/orders/${orderUpdate.id}/track`,
        meta: { orderId: orderUpdate.id, reason: data.reason },
      }, tx);
      return orderUpdate;
    });
    if (data.restoreStock) pushAvailability(order.items, 'returned').catch(() => {});

    if (isAdmin) {
      await audit(req.user.id, {
        action: 'order.cancel',
        entityType: 'order',
        entityId: updated.id,
        meta: { reason: data.reason, restoreStock: data.restoreStock },
      });
    }

    res.json({ order: vendorResponse(req, updated) });
  } catch (err) {
    if (err.code === 'ORDER_CHANGED') return sendOrderChanged(res);
    if (err instanceof PartnerLimitError) return sendLimit(res, err);
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    if (err.code === 'ORDER_ALREADY_FINAL') return res.status(409).json({ error: 'ORDER_ALREADY_FINAL' });
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Ship — transition PROCESSING → SHIPPED with tracking details. Vendor or admin.
// ---------------------------------------------------------------------------
router.post('/:id/ship', requireRole('ADMIN', 'VENDOR'), async (req, res, next) => {
  try {
    const data = orderShip.parse(req.body);
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: { items: { include: { product: true } } },
    });
    if (!order) return res.status(404).json({ error: 'NOT_FOUND' });
    if (TERMINAL_STATUSES.includes(order.status)) {
      return res.status(409).json({ error: 'ORDER_ALREADY_FINAL' });
    }
    if (order.status !== 'PROCESSING' && order.status !== 'PAID') {
      return res.status(400).json({ error: 'NOT_READY_TO_SHIP', currentStatus: order.status });
    }

    const guard = vendorOrderGuard(req, order);
    if (guard) return res.status(guard[0]).json({ error: guard[1] });
    // Same rule as PATCH /:id/status: with a courier on the job, only the
    // hand-over code and the cash count may complete it — admins included.
    if (await courierManaged(order.id)) {
      return res.status(409).json({ error: 'COURIER_MANAGED' });
    }

    if (req.user.role === 'VENDOR') await assertCanSelfDeliver(req.user.vendor.id);
    const estimatedDelivery = data.estimatedDelivery ? new Date(data.estimatedDelivery) : null;

    const updated = await prisma.$transaction(async (tx) => {
      await claimOrder(tx, order, 'SHIPPED');
      const result = await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'SHIPPED',
          trackingNumber: data.trackingNumber,
          carrier: data.carrier,
          shippedAt: new Date(),
          estimatedDelivery,
          timeline: {
            create: {
              status: 'SHIPPED',
              actorId: req.user.id,
              actorRole: req.user.role,
              note: data.note || `Shipped via ${data.carrier}: ${data.trackingNumber}`,
            },
          },
        },
        include: { items: { include: { product: { include: { vendor: true } } } }, timeline: { orderBy: { at: 'asc' } } },
      });
      await notifyOrderAudience(result, {
        kind: 'tracking_updated',
        title: 'Your order is on its way',
        body: `Tracking via ${data.carrier}: ${data.trackingNumber}`,
        link: `/orders/${result.id}/track`,
        meta: { orderId: result.id, carrier: data.carrier, trackingNumber: data.trackingNumber, estimatedDelivery },
      }, tx);
      return result;
    });

    if (req.user.role === 'ADMIN') {
      await audit(req.user.id, {
        action: 'order.ship',
        entityType: 'order',
        entityId: updated.id,
        meta: { carrier: data.carrier, trackingNumber: data.trackingNumber },
      });
    }

    res.json({ order: vendorResponse(req, updated) });
  } catch (err) {
    if (err.code === 'ORDER_CHANGED') return sendOrderChanged(res);
    if (err instanceof PartnerLimitError) return sendLimit(res, err);
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Mark DELIVERED — admin or vendor of the order. No state machine needed
// because DELIVERED is terminal and not from the state-array. Use this
// instead of PATCH /:id/status with status=DELIVERED so vendors can
// complete their own orders.
// ---------------------------------------------------------------------------
router.post('/:id/deliver', requireRole('ADMIN', 'VENDOR'), async (req, res, next) => {
  try {
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: { items: { include: { product: true } } },
    });
    if (!order) return res.status(404).json({ error: 'NOT_FOUND' });
    if (TERMINAL_STATUSES.includes(order.status)) {
      return res.status(409).json({ error: 'ORDER_ALREADY_FINAL' });
    }
    if (order.status !== 'SHIPPED') {
      return res.status(400).json({ error: 'NOT_SHIPPED', currentStatus: order.status });
    }
    const guard = vendorOrderGuard(req, order);
    if (guard) return res.status(guard[0]).json({ error: guard[1] });
    // Same rule as PATCH /:id/status: with a courier on the job, only the
    // hand-over code and the cash count may complete it — admins included.
    if (await courierManaged(order.id)) {
      return res.status(409).json({ error: 'COURIER_MANAGED' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      await claimOrder(tx, order, 'DELIVERED');
      const result = await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'DELIVERED',
          timeline: {
            create: {
              status: 'DELIVERED',
              actorId: req.user.id,
              actorRole: req.user.role,
            },
          },
        },
        include: { items: { include: { product: { include: { vendor: true } } } }, timeline: { orderBy: { at: 'asc' } } },
      });
      await recordEarnings(tx, result.id, req.user.role === 'VENDOR' && result.paymentMethod === 'COD' ? { codCollectedByVendorId: req.user.vendor.id } : {});
      await notifyOrderAudience(result, {
        kind: 'order_status',
        title: 'Order delivered',
        body: `Order #${result.id.slice(-6).toUpperCase()} has been delivered.`,
        link: `/orders/${result.id}/track`,
        meta: { orderId: result.id, status: 'DELIVERED' },
      }, tx);
      return result;
    });

    if (req.user.role === 'ADMIN') {
      await audit(req.user.id, {
        action: 'order.status',
        entityType: 'order',
        entityId: updated.id,
        meta: { status: 'DELIVERED' },
      });
    }

    res.json({ order: vendorResponse(req, updated) });
  } catch (err) {
    if (err.code === 'ORDER_CHANGED') return sendOrderChanged(res);
    if (err instanceof PartnerLimitError) return sendLimit(res, err);
    next(err);
  }
});

// ---------------------------------------------------------------------------
// helpers for notification text
// ---------------------------------------------------------------------------
function statusTitle(status) {
  return {
    PAID: 'Payment confirmed',
    PROCESSING: 'Order being prepared',
    SHIPPED: 'Order shipped',
    DELIVERED: 'Order delivered',
    CANCELLED: 'Order cancelled',
  }[status] || `Order status: ${status}`;
}

function statusBody(status, orderId) {
  const short = `#${orderId.slice(-6).toUpperCase()}`;
  return {
    PAID: `Order ${short} payment confirmed.`,
    PROCESSING: `Order ${short} is being prepared.`,
    SHIPPED: `Order ${short} has shipped.`,
    DELIVERED: `Order ${short} has been delivered.`,
    CANCELLED: `Order ${short} was cancelled.`,
  }[status] || `Order ${short} status: ${status}`;
}

module.exports = router;