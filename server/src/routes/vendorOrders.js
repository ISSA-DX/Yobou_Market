/**
 * Vendor-facing order endpoints. Mounted at /api/orders/vendor/*.
 *
 *   GET  /api/orders/vendor/mine          — orders containing the vendor's products
 *   POST /api/orders/vendor/:id/ship      — vendor ships their items (with tracking)
 *   POST /api/orders/vendor/:id/deliver   — vendor marks their items DELIVERED
 *   POST /api/orders/vendor/:id/cancel    — vendor cancels PAID/PROCESSING order
 *
 * Auth: requireApprovedVendor.
 *
 * These mirror the admin equivalents in orders.js but enforce that the
 * vendor actually owns at least one product in the order.
 */
const express = require('express');
const { z } = require('zod');
const { prisma } = require('../prisma');
const { requireAuth, requireApprovedVendor } = require('../auth/middleware');
const { orderShip, orderCancel } = require('../lib/validators');
const { notifyOrderAudience, audit, pushAvailability } = require('../lib/notifications');
const { scopeOrderToVendor } = require('../lib/vendorScope');
const { recordEarnings } = require('../lib/ledger');
const { releaseCoupon } = require('../lib/coupons');
const { claimOrder, sendOrderChanged } = require('../lib/orderClaim');
const { PartnerLimitError, sendLimit, assertCanSelfDeliver } = require('../lib/partnerLimits');

const TERMINAL_STATUSES = ['DELIVERED', 'CANCELLED', 'REFUNDED'];
// Vendors may only cancel orders that haven't shipped yet. Once an order
// has been handed to a carrier, the customer must use the refund flow.
const VENDOR_CANCEL_FROM = ['PAID', 'PROCESSING'];
// COD orders sit in PLACED until the door — with card/mobile-money
// paused that is every new order, so vendors must be able to ship and
// cancel PLACED COD orders too.
const vendorCancellable = (order) =>
  VENDOR_CANCEL_FROM.includes(order.status)
  || (order.status === 'PLACED' && order.paymentMethod === 'COD');
const vendorShippable = (order) =>
  ['PROCESSING', 'PAID'].includes(order.status)
  || (order.status === 'PLACED' && order.paymentMethod === 'COD');

const router = express.Router();
router.use(requireAuth, requireApprovedVendor);

function parseImages(p) {
  if (!p || typeof p.imageUrls !== 'string') return p;
  try { return { ...p, imageUrls: JSON.parse(p.imageUrls) }; } catch { return { ...p, imageUrls: [] }; }
}

// A partner may only move a whole order when every item is theirs.
// Mixed-vendor / Yobou Direct orders are progressed by admin/courier,
// never by one partner cancelling or delivering another store's sale.
function isMixedOrder(order, vendorId) {
  return order.items.some((i) => i.product.vendorId !== vendorId);
}

function vendorView(order, vendorId) {
  const scoped = scopeOrderToVendor(order, vendorId);
  return { ...scoped, items: scoped.items.map((i) => ({ ...i, product: parseImages(i.product) })) };
}

// Orders dispatched to a Yobou courier are completed by the courier app,
// not by the vendor.
async function courierManaged(orderId) {
  const d = await prisma.delivery.findUnique({ where: { orderId }, select: { status: true } });
  return Boolean(d && d.status !== 'FAILED');
}

router.get('/mine', async (req, res, next) => {
  try {
    const vendorId = req.user.vendor.id;
    const where = { items: { some: { product: { vendorId } } } };
    if (req.query.status) {
      const allowed = ['PLACED', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUNDED'];
      if (!allowed.includes(String(req.query.status))) {
        return res.status(400).json({ error: 'INVALID_FILTER', field: 'status', allowed });
      }
      where.status = String(req.query.status);
    }

    // Optional date range — createdAt >= from (inclusive) and < to+1day (exclusive end-of-day).
    const fromStr = req.query.from ? String(req.query.from) : null;
    const toStr = req.query.to ? String(req.query.to) : null;
    if (fromStr || toStr) {
      where.createdAt = {};
      if (fromStr) {
        const d = new Date(fromStr);
        if (Number.isNaN(d.getTime())) return res.status(400).json({ error: 'INVALID_FILTER', field: 'from' });
        where.createdAt.gte = d;
      }
      if (toStr) {
        const d = new Date(toStr);
        if (Number.isNaN(d.getTime())) return res.status(400).json({ error: 'INVALID_FILTER', field: 'to' });
        {
          // Treat `to` as inclusive end-of-day: bump to next day midnight.
          d.setUTCHours(23, 59, 59, 999);
          where.createdAt.lte = d;
        }
      }
    }

    const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 50));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const [rows, total] = await Promise.all([
      prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
        include: {
          user: { select: { id: true, name: true, email: true } },
          items: { include: { product: true } },
          timeline: { orderBy: { at: 'asc' } },
          refunds: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, status: true } },
        },
      }),
      prisma.order.count({ where }),
    ]);
    res.json({
      orders: rows.map((o) => vendorView(o, vendorId)),
      total, limit, offset,
    });
  } catch (err) { next(err); }
});

router.post('/:id/ship', async (req, res, next) => {
  try {
    const data = orderShip.parse(req.body);
    const vendorId = req.user.vendor.id;
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: { items: { include: { product: true } } },
    });
    if (!order) return res.status(404).json({ error: 'NOT_FOUND' });
    const ownsAny = order.items.some((i) => i.product.vendorId === vendorId);
    if (!ownsAny) return res.status(404).json({ error: 'NOT_FOUND' });
    if (['DELIVERED', 'CANCELLED', 'REFUNDED'].includes(order.status)) {
      return res.status(409).json({ error: 'ORDER_ALREADY_FINAL' });
    }
    if (!vendorShippable(order)) {
      return res.status(400).json({ error: 'NOT_READY_TO_SHIP', currentStatus: order.status });
    }
    if (await courierManaged(order.id)) {
      return res.status(409).json({ error: 'COURIER_MANAGED' });
    }
    if (isMixedOrder(order, vendorId)) return res.status(409).json({ error: 'MIXED_VENDOR_ORDER' });

    const estimatedDelivery = data.estimatedDelivery ? new Date(data.estimatedDelivery) : null;
    if (estimatedDelivery && Number.isNaN(estimatedDelivery.getTime())) {
      return res.status(400).json({ error: 'INVALID_INPUT', issues: [{ path: ['estimatedDelivery'], message: 'Invalid date' }] });
    }
    await assertCanSelfDeliver(vendorId);
    const updated = await prisma.$transaction(async (tx) => {
      await claimOrder(tx, order, 'SHIPPED');
      return tx.order.update({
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
              actorRole: 'VENDOR',
              note: data.note || `Shipped via ${data.carrier}: ${data.trackingNumber}`,
            },
          },
        },
        include: { items: { include: { product: true } }, timeline: { orderBy: { at: 'asc' } } },
      });
    });

    notifyOrderAudience(updated, {
      kind: 'tracking_updated',
      title: 'Your order is on its way',
      body: `Tracking via ${data.carrier}: ${data.trackingNumber}`,
      link: `/orders/${updated.id}/track`,
      meta: { orderId: updated.id, carrier: data.carrier, trackingNumber: data.trackingNumber },
    }).catch((err) => console.error('[notifyOrderAudience]', err));

    res.json({
      order: vendorView(updated, vendorId),
    });
  } catch (err) {
    if (err.code === 'ORDER_CHANGED') return sendOrderChanged(res);
    if (err instanceof PartnerLimitError) return sendLimit(res, err);
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

router.post('/:id/deliver', async (req, res, next) => {
  try {
    const vendorId = req.user.vendor.id;
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: { items: { include: { product: true } } },
    });
    if (!order) return res.status(404).json({ error: 'NOT_FOUND' });
    const ownsAny = order.items.some((i) => i.product.vendorId === vendorId);
    if (!ownsAny) return res.status(404).json({ error: 'NOT_FOUND' });
    if (['DELIVERED', 'CANCELLED', 'REFUNDED'].includes(order.status)) {
      return res.status(409).json({ error: 'ORDER_ALREADY_FINAL' });
    }
    if (order.status !== 'SHIPPED') {
      return res.status(400).json({ error: 'NOT_SHIPPED', currentStatus: order.status });
    }
    if (await courierManaged(order.id)) {
      return res.status(409).json({ error: 'COURIER_MANAGED' });
    }
    if (isMixedOrder(order, vendorId)) return res.status(409).json({ error: 'MIXED_VENDOR_ORDER' });

    const updated = await prisma.$transaction(async (tx) => {
      await claimOrder(tx, order, 'DELIVERED');
      const result = await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'DELIVERED',
          paymentTxnId: order.paymentMethod === 'COD' && !order.paymentTxnId
            ? `COD-${order.id.slice(-8).toUpperCase()}` : undefined,
          timeline: {
            create: {
              status: 'DELIVERED',
              actorId: req.user.id,
              actorRole: 'VENDOR',
            },
          },
        },
        include: { items: { include: { product: true } }, timeline: { orderBy: { at: 'asc' } } },
      });
      await recordEarnings(tx, order.id, order.paymentMethod === 'COD' ? { codCollectedByVendorId: vendorId } : {});
      return result;
    });

    notifyOrderAudience(updated, {
      kind: 'order_status',
      title: 'Order delivered',
      body: `Order #${updated.id.slice(-6).toUpperCase()} has been delivered.`,
      link: `/orders/${updated.id}/track`,
      meta: { orderId: updated.id, status: 'DELIVERED' },
    }).catch((err) => console.error('[notifyOrderAudience]', err));

    res.json({
      order: vendorView(updated, vendorId),
    });
  } catch (err) {
    if (err.code === 'ORDER_CHANGED') return sendOrderChanged(res);
    if (err instanceof PartnerLimitError) return sendLimit(res, err);
    next(err);
  }
});

// Vendor-initiated cancel: only allowed while the order is still PAID or
// PROCESSING. Once it ships, the customer must use the refund flow. The
// vendor must still own at least one line item. Stock is restored to the
// vendor's products by default (configurable via `restoreStock: false`).
router.post('/:id/cancel', async (req, res, next) => {
  try {
    const data = orderCancel.parse(req.body);
    const vendorId = req.user.vendor.id;
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: { items: { include: { product: true } } },
    });
    if (!order) return res.status(404).json({ error: 'NOT_FOUND' });
    const ownsAny = order.items.some((i) => i.product.vendorId === vendorId);
    if (!ownsAny) return res.status(404).json({ error: 'NOT_FOUND' });
    if (TERMINAL_STATUSES.includes(order.status)) {
      return res.status(409).json({ error: 'ORDER_ALREADY_FINAL' });
    }
    if (!vendorCancellable(order)) {
      return res.status(400).json({
        error: 'NOT_CANCELLABLE_BY_VENDOR',
        currentStatus: order.status,
        hint: 'Vendors may only cancel orders that have not yet shipped',
      });
    }

    if (await courierManaged(order.id)) {
      return res.status(409).json({ error: 'COURIER_MANAGED' });
    }
    if (isMixedOrder(order, vendorId)) return res.status(409).json({ error: 'MIXED_VENDOR_ORDER' });

    const updated = await prisma.$transaction(async (tx) => {
      const claimed = await tx.order.updateMany({
        where: { id: order.id, status: order.status },
        data: { status: 'CANCELLED' },
      });
      if (claimed.count === 0) {
        const err = new Error('ORDER_ALREADY_FINAL');
        err.code = 'ORDER_ALREADY_FINAL';
        throw err;
      }
      if (data.restoreStock) {
        // Only restore stock for the vendor's own products — we shouldn't
        // touch stock belonging to other vendors on the same order.
        for (const item of order.items) {
          if (item.product.vendorId !== vendorId) continue;
          await tx.product.update({
            where: { id: item.productId },
            data: { stock: { increment: item.quantity } },
          });
          if (item.variantId) {
            await tx.productVariant.update({
              where: { id: item.variantId },
              data: { stock: { increment: item.quantity } },
            }).catch(() => {});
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
              actorRole: 'VENDOR',
              note: data.reason,
            },
          },
        },
        include: {
          items: { include: { product: { include: { vendor: true } } } },
          timeline: { orderBy: { at: 'asc' } },
        },
      });
      await notifyOrderAudience(orderUpdate, {
        kind: 'order_cancelled',
        title: 'Order cancelled',
        body: `Order #${orderUpdate.id.slice(-6).toUpperCase()} was cancelled. Reason: ${data.reason}`,
        link: `/orders/${orderUpdate.id}/track`,
        meta: { orderId: orderUpdate.id, reason: data.reason, cancelledBy: 'VENDOR' },
      }, tx);
      return orderUpdate;
    });
    if (data.restoreStock) pushAvailability(order.items, 'returned').catch(() => {});

    await audit(req.user.id, {
      action: 'order.cancel',
      entityType: 'order',
      entityId: updated.id,
      meta: {
        reason: data.reason,
        restoreStock: data.restoreStock,
        actorRole: 'VENDOR',
      },
    });

    res.json({
      order: vendorView(updated, vendorId),
    });
  } catch (err) {
    if (err.code === 'ORDER_CHANGED') return sendOrderChanged(res);
    if (err instanceof PartnerLimitError) return sendLimit(res, err);
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    if (err.code === 'ORDER_ALREADY_FINAL') return res.status(409).json({ error: 'ORDER_ALREADY_FINAL' });
    next(err);
  }
});

module.exports = router;
