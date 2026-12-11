'use strict';
/**
 * dispatch.js — courier dispatch foundation (stage-3b).
 *
 * Before: assignment was manual, admin-only, and the courier was only
 * notified in-app (closed app = never learns). This adds:
 *   1. Vendor "request courier" for a ready order.
 *   2. Admin dispatch board (pending requests) + assign.
 *   3. Driver accept / decline (decline returns the request to the board).
 *   4. Push wake-up (lib/pushNotifications, env-gated) alongside the
 *      existing in-app Notification + SSE channel — never instead of it.
 *
 * Assigning creates/updates the order's Delivery row, so the existing
 * driver pickup/deliver/COD-code flow is unchanged. Payments untouched:
 * COD cash amount is copied from the order total, as admin assign does.
 *
 * Routes (mounted at /api/dispatch):
 *   POST /orders/:id/request-courier   vendor (approved, owns an item)
 *   GET  /requests/mine                vendor: my requests
 *   GET  /requests                     admin: board (?status=PENDING)
 *   POST /requests/:id/assign          admin: { driverId }
 *   POST /requests/:id/cancel          vendor owner or admin
 *   GET  /requests/driver/mine         driver: assigned to me
 *   POST /requests/:id/accept          driver
 *   POST /requests/:id/decline         driver { reason? }
 */
const express = require('express');
const { z } = require('zod');
const { prisma } = require('../prisma');
const { requireAuth, requireRole, requireApprovedVendor } = require('../auth/middleware');
const { notify } = require('../lib/notifications');
const { sendPushToUser, sendPushToUsers } = require('../lib/pushNotifications');

const router = express.Router();
router.use(requireAuth);

const ACTIVE_STATUSES = ['PENDING', 'ASSIGNED', 'ACCEPTED'];
const REQUESTABLE_ORDER_STATUSES = ['PLACED', 'PAID', 'PROCESSING'];

function shortId(id) {
  return `#${String(id).slice(-6).toUpperCase()}`;
}

async function notifyAdmins(payload) {
  const admins = await prisma.user.findMany({
    where: { role: 'ADMIN', disabledAt: null },
    select: { id: true },
  });
  await Promise.allSettled(admins.map((a) => notify(a.id, payload)));
  sendPushToUsers(admins.map((a) => a.id), {
    title: payload.title,
    body: payload.body,
    data: { kind: payload.kind, ...(payload.meta || {}) },
  }).catch(() => {});
  return admins.length;
}

async function notifyUser(userId, payload) {
  await notify(userId, payload).catch((err) => console.error('[dispatch notify]', err));
  sendPushToUser(userId, {
    title: payload.title,
    body: payload.body,
    data: { kind: payload.kind, ...(payload.meta || {}) },
  }).catch(() => {});
}

const requestInclude = {
  order: {
    select: {
      id: true, status: true, paymentMethod: true, totalCents: true,
      snapshotName: true, snapshotLine1: true, snapshotNeighborhood: true,
      snapshotLandmark: true, snapshotPhone: true, snapshotCity: true,
      createdAt: true,
    },
  },
  vendorUser: { select: { id: true, name: true, vendor: { select: { businessName: true } } } },
  driver: { select: { id: true, name: true, phone: true } },
};

// Vendor: "this order is ready, send a courier".
router.post('/orders/:id/request-courier', requireApprovedVendor, async (req, res, next) => {
  try {
    const data = z.object({ note: z.string().trim().max(500).optional() }).parse(req.body || {});
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: { items: { select: { product: { select: { vendorId: true } } } }, delivery: true },
    });
    if (!order || !order.items.some((i) => i.product.vendorId === req.user.vendor.id)) {
      return res.status(404).json({ error: 'NOT_FOUND' });
    }
    if (!REQUESTABLE_ORDER_STATUSES.includes(order.status)) {
      return res.status(409).json({ error: 'ORDER_NOT_REQUESTABLE', status: order.status });
    }
    if (order.delivery && order.delivery.status !== 'FAILED') {
      return res.status(409).json({ error: 'ALREADY_DISPATCHED' });
    }
    const active = await prisma.courierRequest.findFirst({
      where: { orderId: order.id, vendorUserId: req.user.id, status: { in: ACTIVE_STATUSES } },
    });
    if (active) return res.status(409).json({ error: 'REQUEST_ALREADY_ACTIVE', requestId: active.id });

    const request = await prisma.courierRequest.create({
      data: { orderId: order.id, vendorUserId: req.user.id, note: data.note || null },
      include: requestInclude,
    });
    await notifyAdmins({
      kind: 'courier_requested',
      title: 'Livreur demandé / Courier requested',
      body: `${req.user.vendor.businessName || req.user.name} — commande ${shortId(order.id)} prête.`,
      link: '/deliveries',
      meta: { orderId: order.id, requestId: request.id },
    });
    res.status(201).json({ request });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

router.get('/requests/mine', requireRole('VENDOR'), async (req, res, next) => {
  try {
    const requests = await prisma.courierRequest.findMany({
      where: { vendorUserId: req.user.id },
      include: requestInclude,
      orderBy: { requestedAt: 'desc' },
      take: 100,
    });
    res.json({ requests });
  } catch (err) {
    next(err);
  }
});

// Admin dispatch board: oldest pending first (fair queue).
router.get('/requests', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : 'PENDING';
    const where = status === 'ALL' ? {} : { status };
    const requests = await prisma.courierRequest.findMany({
      where,
      include: requestInclude,
      orderBy: { requestedAt: 'asc' },
      take: 200,
    });
    const counts = await prisma.courierRequest.groupBy({ by: ['status'], _count: { _all: true } });
    res.json({ requests, counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) });
  } catch (err) {
    next(err);
  }
});

router.post('/requests/:id/assign', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const data = z.object({ driverId: z.string().min(1) }).parse(req.body || {});
    const request = await prisma.courierRequest.findUnique({
      where: { id: req.params.id },
      include: { order: true },
    });
    if (!request) return res.status(404).json({ error: 'NOT_FOUND' });
    if (!['PENDING', 'ASSIGNED'].includes(request.status)) {
      return res.status(409).json({ error: 'REQUEST_NOT_ASSIGNABLE', status: request.status });
    }
    const driver = await prisma.user.findFirst({
      where: { id: data.driverId, role: 'DRIVER', disabledAt: null },
      select: { id: true, name: true },
    });
    if (!driver) return res.status(400).json({ error: 'DRIVER_INVALID' });

    const order = request.order;
    const delivery = await prisma.$transaction(async (tx) => {
      const existing = await tx.delivery.findUnique({ where: { orderId: order.id } });
      const codAmountCents = order.paymentMethod === 'COD' ? order.totalCents : 0;
      const d = existing
        ? await tx.delivery.update({
            where: { orderId: order.id },
            data: {
              driverId: driver.id,
              status: 'ASSIGNED',
              codAmountCents,
              assignedAt: new Date(),
              attempts: { increment: 1 },
              failReason: null,
            },
          })
        : await tx.delivery.create({
            data: {
              orderId: order.id,
              driverId: driver.id,
              status: 'ASSIGNED',
              codAmountCents,
              recipientName: order.snapshotName,
              // Same hand-over proof as the existing flow: 4-digit code
              // shown to the customer, entered by the courier.
              deliveryCode: String(Math.floor(1000 + Math.random() * 9000)),
            },
          });
      await tx.courierRequest.update({
        where: { id: request.id },
        data: { driverId: driver.id, status: 'ASSIGNED', assignedAt: new Date(), declineReason: null },
      });
      return d;
    });

    await notifyUser(driver.id, {
      kind: 'courier_assigned',
      title: 'Nouvelle livraison / New delivery',
      body: `Commande ${shortId(order.id)} — ${order.snapshotNeighborhood || order.snapshotCity || ''}`.trim(),
      link: '/courier',
      meta: { orderId: order.id, requestId: request.id },
    });
    await notifyUser(request.vendorUserId, {
      kind: 'courier_assigned',
      title: 'Livreur assigné / Courier assigned',
      body: `${driver.name} — commande ${shortId(order.id)}.`,
      link: `/orders/${order.id}`,
      meta: { orderId: order.id, requestId: request.id },
    });
    const updated = await prisma.courierRequest.findUnique({
      where: { id: request.id },
      include: requestInclude,
    });
    res.json({ request: updated, delivery });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

router.post('/requests/:id/cancel', async (req, res, next) => {
  try {
    const request = await prisma.courierRequest.findUnique({ where: { id: req.params.id } });
    if (!request) return res.status(404).json({ error: 'NOT_FOUND' });
    const isOwner = request.vendorUserId === req.user.id;
    if (!isOwner && req.user.role !== 'ADMIN') return res.status(404).json({ error: 'NOT_FOUND' });
    if (!ACTIVE_STATUSES.includes(request.status)) {
      return res.status(409).json({ error: 'REQUEST_NOT_CANCELLABLE', status: request.status });
    }
    const updated = await prisma.courierRequest.update({
      where: { id: request.id },
      data: { status: 'CANCELLED', respondedAt: new Date() },
      include: requestInclude,
    });
    if (request.driverId) {
      await notifyUser(request.driverId, {
        kind: 'courier_request_cancelled',
        title: 'Livraison annulée / Delivery cancelled',
        body: `Commande ${shortId(request.orderId)}.`,
        link: '/courier',
        meta: { orderId: request.orderId, requestId: request.id },
      });
    }
    res.json({ request: updated });
  } catch (err) {
    next(err);
  }
});

router.get('/requests/driver/mine', requireRole('DRIVER'), async (req, res, next) => {
  try {
    const requests = await prisma.courierRequest.findMany({
      where: { driverId: req.user.id, status: { in: ['ASSIGNED', 'ACCEPTED'] } },
      include: requestInclude,
      orderBy: { assignedAt: 'asc' },
      take: 100,
    });
    res.json({ requests });
  } catch (err) {
    next(err);
  }
});

router.post('/requests/:id/accept', requireRole('DRIVER'), async (req, res, next) => {
  try {
    const request = await prisma.courierRequest.findUnique({ where: { id: req.params.id } });
    if (!request || request.driverId !== req.user.id) return res.status(404).json({ error: 'NOT_FOUND' });
    if (request.status !== 'ASSIGNED') {
      return res.status(409).json({ error: 'REQUEST_NOT_ACCEPTABLE', status: request.status });
    }
    const updated = await prisma.courierRequest.update({
      where: { id: request.id },
      data: { status: 'ACCEPTED', respondedAt: new Date() },
      include: requestInclude,
    });
    await notifyUser(request.vendorUserId, {
      kind: 'courier_accepted',
      title: 'Livreur en route / Courier accepted',
      body: `Commande ${shortId(request.orderId)}.`,
      link: `/orders/${request.orderId}`,
      meta: { orderId: request.orderId, requestId: request.id },
    });
    res.json({ request: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/requests/:id/decline', requireRole('DRIVER'), async (req, res, next) => {
  try {
    const data = z.object({ reason: z.string().trim().max(300).optional() }).parse(req.body || {});
    const request = await prisma.courierRequest.findUnique({ where: { id: req.params.id } });
    if (!request || request.driverId !== req.user.id) return res.status(404).json({ error: 'NOT_FOUND' });
    if (request.status !== 'ASSIGNED') {
      return res.status(409).json({ error: 'REQUEST_NOT_DECLINABLE', status: request.status });
    }
    // Back to the board for re-assignment; detach the driver from the
    // Delivery row too so the customer tracking never shows a courier
    // who refused the job.
    const updated = await prisma.$transaction(async (tx) => {
      await tx.delivery.updateMany({
        where: { orderId: request.orderId, driverId: req.user.id, status: 'ASSIGNED' },
        data: { driverId: null },
      });
      return tx.courierRequest.update({
        where: { id: request.id },
        data: {
          status: 'PENDING',
          driverId: null,
          assignedAt: null,
          declineReason: data.reason || null,
          respondedAt: new Date(),
        },
        include: requestInclude,
      });
    });
    await notifyAdmins({
      kind: 'courier_declined',
      title: 'Livreur a refusé / Courier declined',
      body: `Commande ${shortId(request.orderId)} — à réassigner.${data.reason ? ` Motif : ${data.reason}` : ''}`,
      link: '/deliveries',
      meta: { orderId: request.orderId, requestId: request.id },
    });
    res.json({ request: updated });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

module.exports = router;
