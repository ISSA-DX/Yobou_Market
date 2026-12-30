/**
 * Courier-facing delivery endpoints. Mounted at /api/driver/*.
 *
 *   GET  /api/driver/deliveries                ?scope=active|done — own jobs only
 *   POST /api/driver/deliveries/:id/pickup     ASSIGNED → PICKED_UP, order → SHIPPED
 *   POST /api/driver/deliveries/:id/deliver    PICKED_UP → DELIVERED, order → DELIVERED
 *   POST /api/driver/deliveries/:id/fail       PICKED_UP → FAILED (admin re-assigns)
 *
 * Auth: role=DRIVER. A courier only ever sees and touches deliveries
 * assigned to them; anything else is a 404 so job IDs don't leak.
 * Jobs are created/assigned by admins — see routes/deliveries.js.
 */
const express = require('express');
const { z } = require('zod');
const { prisma } = require('../prisma');
const { requireAuth, requireRole } = require('../auth/middleware');
const { notify, notifyOrderAudience, notifyMany } = require('../lib/notifications');
const { recordLocation, setDuty } = require('../lib/tracking');
const { recordEarnings } = require('../lib/ledger');
const { codeFor, verifyCode, recordFailedAttempt } = require('../lib/deliveryCode');

const { claimOrder, sendOrderChanged } = require('../lib/orderClaim');

const router = express.Router();
router.use(requireAuth, requireRole('DRIVER'));

const ORDER_INCLUDE = {
  items: { include: { product: { include: { vendor: true } } } },
  timeline: { orderBy: { at: 'asc' } },
};

const shortId = (id) => `#${id.slice(-6).toUpperCase()}`;

// Shape a delivery for the courier: drop-off address + what to carry +
// how much cash to collect. Customer email and payment details stay hidden.
function present(d) {
  const o = d.order;
  return {
    id: d.id,
    status: d.status,
    codAmountCents: d.codAmountCents,
    codCollectedCents: d.codCollectedCents,
    recipientName: d.recipientName,
    proofNote: d.proofNote,
    failReason: d.failReason,
    attempts: d.attempts,
    assignedAt: d.assignedAt,
    pickedUpAt: d.pickedUpAt,
    deliveredAt: d.deliveredAt,
    order: {
      id: o.id,
      status: o.status,
      paymentMethod: o.paymentMethod,
      totalCents: o.totalCents,
      createdAt: o.createdAt,
      customerName: o.snapshotName || o.user?.name || null,
      address: {
        phone: o.snapshotPhone || o.address?.phone || '',
        quartier: o.snapshotQuartier || o.address?.quartier || '',
        landmark: o.snapshotLandmark || o.address?.landmark || '',
        line1: o.snapshotLine1 || o.address?.line1 || '',
        city: o.snapshotCity || o.address?.city || '',
        state: o.snapshotState || o.address?.state || '',
        postal: o.snapshotPostal || o.address?.postal || '',
      },
      items: (o.items || []).map((i) => ({
        id: i.id,
        name: i.product?.name || 'Item',
        quantity: i.quantity,
        pickupFrom: i.product?.vendor?.businessName || 'Yobou Direct',
      })),
    },
  };
}

async function loadOwn(req) {
  const d = await prisma.delivery.findUnique({ where: { id: req.params.id } });
  if (!d || d.driverId !== req.user.id) return null;
  return d;
}

async function reload(id) {
  const d = await prisma.delivery.findUnique({
    where: { id },
    include: {
      order: { include: { items: { include: { product: { include: { vendor: true } } } }, user: { select: { name: true } }, address: true } },
    },
  });
  return present(d);
}

router.get('/deliveries', async (req, res, next) => {
  try {
    if (req.query.scope && !['active', 'done'].includes(String(req.query.scope))) {
      return res.status(400).json({ error: 'INVALID_FILTER', field: 'scope', allowed: ['active', 'done'] });
    }
    const scope = req.query.scope === 'done' ? 'done' : 'active';
    const where = {
      driverId: req.user.id,
      status: scope === 'done' ? { in: ['DELIVERED', 'FAILED'] } : { in: ['ASSIGNED', 'PICKED_UP'] },
      // A job whose order was cancelled meanwhile is no longer actionable.
      ...(scope === 'active' ? { order: { status: { notIn: ['CANCELLED', 'REFUNDED'] } } } : {}),
    };
    const rows = await prisma.delivery.findMany({
      where,
      orderBy: scope === 'done' ? { updatedAt: 'desc' } : { assignedAt: 'asc' },
      take: 100,
      include: {
        order: { include: { items: { include: { product: { include: { vendor: true } } } }, user: { select: { name: true } }, address: true } },
      },
    });
    const [deliveredToday, codHeld, loc, unsettled, rating] = await Promise.all([
      prisma.delivery.count({
        where: { driverId: req.user.id, status: 'DELIVERED', deliveredAt: { gte: startOfToday() } },
      }),
      prisma.delivery.aggregate({
        where: { driverId: req.user.id, status: 'DELIVERED', deliveredAt: { gte: startOfToday() } },
        _sum: { codCollectedCents: true },
      }),
      prisma.driverLocation.findUnique({ where: { driverId: req.user.id } }),
      // Cash collected at the door but not yet handed in to Yobou.
      prisma.delivery.aggregate({
        where: { driverId: req.user.id, status: 'DELIVERED', cashSettledAt: null, codCollectedCents: { gt: 0 } },
        _sum: { codCollectedCents: true },
      }),
      prisma.delivery.aggregate({
        where: { driverId: req.user.id, rating: { not: null } },
        _avg: { rating: true },
        _count: { rating: true },
      }),
    ]);
    res.json({
      deliveries: rows.map(present),
      stats: {
        deliveredToday,
        codCollectedTodayCents: codHeld._sum.codCollectedCents || 0,
        cashToHandInCents: unsettled._sum.codCollectedCents || 0,
        avgRating: rating._avg.rating,
        ratingCount: rating._count.rating,
      },
      onDuty: Boolean(loc?.onDuty),
    });
  } catch (err) { next(err); }
});

// ---------------------------------------------------------------------------
// Live GPS. The courier app posts a fix every few seconds while on duty;
// see lib/tracking.js for who gets to see it.
// ---------------------------------------------------------------------------
const locationBody = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().nonnegative().max(100000).nullable().optional(),
  heading: z.number().min(0).max(360).nullable().optional(),
  speed: z.number().nonnegative().max(100).nullable().optional(),
});

router.post('/location', async (req, res, next) => {
  try {
    const fix = locationBody.parse(req.body || {});
    res.json(await recordLocation(req.user, fix));
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    if (err.code === 'INVALID_DELIVERY_STATE') return res.status(409).json({ error: 'INVALID_DELIVERY_STATE' });
    next(err);
  }
});

router.post('/duty', async (req, res, next) => {
  try {
    const { onDuty } = z.object({ onDuty: z.boolean() }).parse(req.body || {});
    res.json(await setDuty(req.user, onDuty));
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    if (err.code === 'INVALID_DELIVERY_STATE') return res.status(409).json({ error: 'INVALID_DELIVERY_STATE' });
    next(err);
  }
});

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

router.post('/deliveries/:id/pickup', async (req, res, next) => {
  try {
    const d = await loadOwn(req);
    if (!d) return res.status(404).json({ error: 'NOT_FOUND' });
    if (d.status !== 'ASSIGNED') return res.status(409).json({ error: 'INVALID_DELIVERY_STATE', currentStatus: d.status });
    const order = await prisma.order.findUnique({ where: { id: d.orderId } });
    if (['DELIVERED', 'CANCELLED', 'REFUNDED'].includes(order.status)) {
      return res.status(409).json({ error: 'ORDER_ALREADY_FINAL' });
    }

    await prisma.$transaction(async (tx) => {
      const claimed = await tx.delivery.updateMany({
        where: { id: d.id, driverId: req.user.id, status: 'ASSIGNED' },
        data: { status: 'PICKED_UP', pickedUpAt: new Date() },
      });
      if (claimed.count === 0) {
        const err = new Error('INVALID_DELIVERY_STATE');
        err.code = 'INVALID_DELIVERY_STATE';
        throw err;
      }
      await claimOrder(tx, order, 'SHIPPED');
      const updated = await tx.order.update({
        where: { id: d.orderId },
        data: {
          status: 'SHIPPED',
          carrier: 'YobouDirect',
          trackingNumber: order.trackingNumber || `YB-${d.id.slice(-8).toUpperCase()}`,
          shippedAt: order.shippedAt || new Date(),
          timeline: {
            create: {
              status: 'SHIPPED',
              actorId: req.user.id,
              actorRole: 'DRIVER',
              note: `Out for delivery with ${req.user.name}`,
            },
          },
        },
        include: ORDER_INCLUDE,
      });
      await notifyOrderAudience(updated, {
        kind: 'tracking_updated',
        title: 'Out for delivery',
        body: `Order ${shortId(updated.id)} is on its way with courier ${req.user.name}.`,
        link: `/orders/${updated.id}/track`,
        meta: { orderId: updated.id, deliveryId: d.id, status: 'SHIPPED' },
      }, tx);
    });
    // Delivery code goes to the customer only, re-derived (hash at rest).
    {
      const code = d.deliveryCodeHash ? codeFor(d.id, d.deliveryCodeVersion || 1) : d.deliveryCode;
      if (code) await notify(order.userId, {
        kind: 'tracking_updated',
        title: `Your delivery code: ${code}`,
        body: `Give this code to the courier when your order ${shortId(order.id)} arrives.`,
        link: `/orders/${order.id}/track`,
        meta: { orderId: order.id, deliveryId: d.id },
      });
    }
    res.json({ delivery: await reload(d.id) });
  } catch (err) {
    if (err.code === 'ORDER_CHANGED') return sendOrderChanged(res);
    if (err.code === 'INVALID_DELIVERY_STATE') return res.status(409).json({ error: 'INVALID_DELIVERY_STATE' });
    next(err);
  }
});

const deliverBody = z.object({
  recipientName: z.string().trim().min(1).max(120).optional(),
  proofNote: z.string().trim().max(500).optional(),
  codCollectedCents: z.number().int().nonnegative().optional(),
  // Courier's GPS at hand-over — stored as proof of delivery.
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  // The customer's 6-digit delivery code (shown on their Track Order page).
  code: z.string().trim().max(10).optional(),
});

router.post('/deliveries/:id/deliver', async (req, res, next) => {
  try {
    const data = deliverBody.parse(req.body || {});
    const d = await loadOwn(req);
    if (!d) return res.status(404).json({ error: 'NOT_FOUND' });
    if (d.status !== 'PICKED_UP') return res.status(409).json({ error: 'INVALID_DELIVERY_STATE', currentStatus: d.status });
    const codeResult = verifyCode(d, data.code);
    if (codeResult === 'locked') {
      return res.status(429).json({ error: 'DELIVERY_CODE_LOCKED', retryAfterMin: 15 });
    }
    if (codeResult === 'invalid') {
      const locked = await recordFailedAttempt(prisma, d);
      return res.status(400).json({ error: locked ? 'DELIVERY_CODE_LOCKED' : 'INVALID_DELIVERY_CODE' });
    }
    // Cash-on-delivery: the courier must confirm they collected exactly
    // the amount due (over-collection would inflate cash-to-hand-in).
    if (d.codAmountCents > 0 && (data.codCollectedCents ?? 0) < d.codAmountCents) {
      return res.status(400).json({ error: 'COD_AMOUNT_SHORT', codAmountCents: d.codAmountCents });
    }
    if (d.codAmountCents > 0 && (data.codCollectedCents ?? 0) > d.codAmountCents) {
      return res.status(400).json({ error: 'COD_AMOUNT_OVER', codAmountCents: d.codAmountCents });
    }
    const orderBefore = await prisma.order.findUnique({ where: { id: d.orderId }, select: { status: true } });
    if (!orderBefore || ['DELIVERED', 'CANCELLED', 'REFUNDED'].includes(orderBefore.status)) {
      return res.status(409).json({ error: 'ORDER_ALREADY_FINAL' });
    }

    await prisma.$transaction(async (tx) => {
      const claimed = await tx.delivery.updateMany({
        where: { id: d.id, driverId: req.user.id, status: 'PICKED_UP' },
        data: {
          status: 'DELIVERED',
          deliveredAt: new Date(),
          recipientName: data.recipientName || null,
          proofNote: data.proofNote || null,
          codCollectedCents: d.codAmountCents > 0 ? data.codCollectedCents : null,
          deliveryCode: null, deliveryCodeHash: null, deliveryCodeAttempts: 0,
          deliveryCodeLockedUntil: null,
          deliveredLat: data.lat ?? null,
          deliveredLng: data.lng ?? null,
          failReason: null,
        },
      });
      if (claimed.count === 0) {
        const err = new Error('INVALID_DELIVERY_STATE');
        err.code = 'INVALID_DELIVERY_STATE';
        throw err;
      }
      const order = await tx.order.findUnique({ where: { id: d.orderId } });
      const updated = await tx.order.update({
        where: { id: d.orderId },
        data: {
          status: 'DELIVERED',
          // COD orders become paid at the door.
          paymentTxnId: order.paymentMethod === 'COD' && !order.paymentTxnId ? `COD-${d.id.slice(-8).toUpperCase()}` : undefined,
          timeline: {
            create: {
              status: 'DELIVERED',
              actorId: req.user.id,
              actorRole: 'DRIVER',
              note: [
                data.recipientName ? `Received by ${data.recipientName}` : null,
                d.codAmountCents > 0 ? 'Cash collected on delivery' : null,
                data.proofNote || null,
              ].filter(Boolean).join(' · ') || null,
            },
          },
        },
        include: ORDER_INCLUDE,
      });
      await recordEarnings(tx, d.orderId);
      await notifyOrderAudience(updated, {
        kind: 'order_status',
        title: 'Order delivered',
        body: `Order ${shortId(updated.id)} has been delivered.`,
        link: `/orders/${updated.id}/track`,
        meta: { orderId: updated.id, deliveryId: d.id, status: 'DELIVERED' },
      }, tx);
    });
    res.json({ delivery: await reload(d.id) });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    if (err.code === 'INVALID_DELIVERY_STATE') return res.status(409).json({ error: 'INVALID_DELIVERY_STATE' });
    next(err);
  }
});

const failBody = z.object({ reason: z.string().trim().min(3).max(300) });

router.post('/deliveries/:id/fail', async (req, res, next) => {
  try {
    const { reason } = failBody.parse(req.body || {});
    const d = await loadOwn(req);
    if (!d) return res.status(404).json({ error: 'NOT_FOUND' });
    if (d.status !== 'PICKED_UP') return res.status(409).json({ error: 'INVALID_DELIVERY_STATE', currentStatus: d.status });
    const orderBefore = await prisma.order.findUnique({ where: { id: d.orderId }, select: { status: true } });
    if (!orderBefore || ['DELIVERED', 'CANCELLED', 'REFUNDED'].includes(orderBefore.status)) {
      return res.status(409).json({ error: 'ORDER_ALREADY_FINAL' });
    }

    await prisma.$transaction(async (tx) => {
      const claimed = await tx.delivery.updateMany({
        where: { id: d.id, driverId: req.user.id, status: 'PICKED_UP' },
        data: { status: 'FAILED', failReason: reason, attempts: { increment: 1 } },
      });
      if (claimed.count === 0) {
        const err = new Error('INVALID_DELIVERY_STATE');
        err.code = 'INVALID_DELIVERY_STATE';
        throw err;
      }
      // Order stays SHIPPED (goods are with Yobou); the timeline records the attempt.
      await tx.timelineEvent.create({
        data: { orderId: d.orderId, status: 'SHIPPED', actorId: req.user.id, actorRole: 'DRIVER', note: `Delivery attempt failed: ${reason}` },
      });
    });
    const order = await prisma.order.findUnique({ where: { id: d.orderId }, select: { userId: true } });
    const admins = await prisma.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
    await notifyMany([order.userId, ...admins.map((a) => a.id)], {
      kind: 'order_status',
      title: 'Delivery attempt failed',
      body: `Order ${shortId(d.orderId)}: ${reason}. We'll try again soon.`,
      link: `/orders/${d.orderId}/track`,
      meta: { orderId: d.orderId, deliveryId: d.id, reason },
    });
    res.json({ delivery: await reload(d.id) });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    if (err.code === 'INVALID_DELIVERY_STATE') return res.status(409).json({ error: 'INVALID_DELIVERY_STATE' });
    next(err);
  }
});

module.exports = router;
