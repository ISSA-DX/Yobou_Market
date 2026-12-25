/**
 * Vendor operations visibility — read-only, scoped to the partner's store.
 * Mounted at /api/vendor (shared with analytics/finance/merch routers).
 *
 *   GET /api/vendor/refunds     refunds on orders containing own items
 *   GET /api/vendor/deliveries  courier deliveries for orders with own items
 *
 * Partner-safe mirrors of the admin Refunds / Deliveries pages:
 *  - No approve/reject, no dispatch/assign, no settle-cash: admin keeps
 *    every decision. Partners only see what affects their store.
 *  - Refund amount shown is the partner's own share of the order,
 *    pro-rated on mixed-vendor orders — never another store's money.
 *  - No customer email, no delivery code, no GPS/route. Courier phone
 *    is exposed only while ASSIGNED (heading to the store), matching
 *    the tracking privacy rule in lib/tracking.js.
 */
const express = require('express');
const { prisma } = require('../prisma');
const { requireAuth, requireApprovedVendor } = require('../auth/middleware');

const router = express.Router();
router.use(requireAuth, requireApprovedVendor);

const REFUND_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'PROCESSED'];
const DELIVERY_STATUSES = ['ASSIGNED', 'PICKED_UP', 'DELIVERED', 'FAILED'];

function ownShareCents(order, vendorId) {
  return (order.items || [])
    .filter((i) => i.product && i.product.vendorId === vendorId)
    .reduce((s, i) => s + (i.priceCents || 0) * (i.quantity || 0), 0);
}

router.get('/refunds', async (req, res, next) => {
  try {
    const vendorId = req.user.vendor.id;
    const where = { order: { items: { some: { product: { vendorId } } } } };
    if (req.query.status) {
      if (!REFUND_STATUSES.includes(String(req.query.status))) {
        return res.status(400).json({ error: 'INVALID_FILTER', field: 'status', allowed: REFUND_STATUSES });
      }
      where.status = String(req.query.status);
    }
    const refunds = await prisma.refund.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        order: {
          select: {
            id: true, status: true, totalCents: true, createdAt: true,
            user: { select: { name: true } },
            items: {
              select: {
                quantity: true, priceCents: true,
                product: { select: { id: true, name: true, vendorId: true } },
              },
            },
          },
        },
      },
    });
    res.json({
      refunds: refunds.map((r) => {
        const share = ownShareCents(r.order, vendorId);
        const total = r.order.totalCents || 0;
        // Pro-rate the refund to this store's share of the order.
        const ownAmountCents = total > 0
          ? Math.min(share, Math.round((r.amountCents * share) / total))
          : 0;
        return {
          id: r.id,
          status: r.status,
          reason: r.reason,
          adminNote: r.adminNote,
          createdAt: r.createdAt,
          reviewedAt: r.reviewedAt,
          ownAmountCents,
          order: {
            id: r.order.id,
            status: r.order.status,
            createdAt: r.order.createdAt,
            customerName: r.order.user?.name || null,
            items: r.order.items
              .filter((i) => i.product.vendorId === vendorId)
              .map((i) => ({ name: i.product.name, quantity: i.quantity, priceCents: i.priceCents })),
          },
        };
      }),
    });
  } catch (err) { next(err); }
});

router.get('/deliveries', async (req, res, next) => {
  try {
    const vendorId = req.user.vendor.id;
    const where = { order: { items: { some: { product: { vendorId } } } } };
    if (req.query.status) {
      if (!DELIVERY_STATUSES.includes(String(req.query.status))) {
        return res.status(400).json({ error: 'INVALID_FILTER', field: 'status', allowed: DELIVERY_STATUSES });
      }
      where.status = String(req.query.status);
    }
    const deliveries = await prisma.delivery.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: 100,
      select: {
        id: true, status: true, attempts: true, failReason: true,
        assignedAt: true, pickedUpAt: true, deliveredAt: true, updatedAt: true,
        driver: { select: { name: true, phone: true } },
        order: {
          select: {
            id: true, status: true, paymentMethod: true, createdAt: true,
            snapshotCity: true,
            user: { select: { name: true } },
            items: {
              select: {
                quantity: true, priceCents: true,
                product: { select: { id: true, name: true, vendorId: true } },
              },
            },
          },
        },
      },
    });
    res.json({
      deliveries: deliveries.map((d) => ({
        id: d.id,
        status: d.status,
        attempts: d.attempts,
        failReason: d.failReason,
        assignedAt: d.assignedAt,
        pickedUpAt: d.pickedUpAt,
        deliveredAt: d.deliveredAt,
        updatedAt: d.updatedAt,
        // Courier contact only while heading to the store for pickup.
        courier: d.driver
          ? { name: d.driver.name, phone: d.status === 'ASSIGNED' ? d.driver.phone : null }
          : null,
        order: {
          id: d.order.id,
          status: d.order.status,
          paymentMethod: d.order.paymentMethod,
          createdAt: d.order.createdAt,
          city: d.order.snapshotCity || null,
          customerName: d.order.user?.name || null,
          ownTotalCents: ownShareCents(d.order, vendorId),
          items: d.order.items
            .filter((i) => i.product.vendorId === vendorId)
            .map((i) => ({ name: i.product.name, quantity: i.quantity })),
        },
      })),
    });
  } catch (err) { next(err); }
});

module.exports = router;
