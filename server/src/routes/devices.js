'use strict';
/**
 * devices.js — push notification device-token registration (stage-3b).
 *
 *   POST   /api/devices        register/refresh this device's FCM token
 *   GET    /api/devices        list my registered devices (no tokens echoed)
 *   DELETE /api/devices        unregister (body: { token }) — logout path
 *
 * Tokens are credentials of a sort: they are never returned by the API,
 * and a token re-registered under a different account moves to that
 * account (shared-phone hand-over), so pushes never reach the previous
 * user's handset.
 */
const express = require('express');
const { z } = require('zod');
const { prisma } = require('../prisma');
const { requireAuth } = require('../auth/middleware');
const { providerStatus } = require('../lib/pushNotifications');

const router = express.Router();
router.use(requireAuth);

const registerBody = z.object({
  token: z.string().trim().min(10).max(512),
  platform: z.enum(['android', 'ios', 'web']),
  app: z.enum(['shopper', 'partner', 'admin']).default('shopper'),
});

router.post('/', async (req, res, next) => {
  try {
    const data = registerBody.parse(req.body || {});
    const row = await prisma.deviceToken.upsert({
      where: { token: data.token },
      create: { userId: req.user.id, token: data.token, platform: data.platform, app: data.app },
      update: { userId: req.user.id, platform: data.platform, app: data.app, lastSeenAt: new Date() },
      select: { id: true, platform: true, app: true, lastSeenAt: true },
    });
    res.status(201).json({ device: row, push: providerStatus() });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const devices = await prisma.deviceToken.findMany({
      where: { userId: req.user.id },
      select: { id: true, platform: true, app: true, lastSeenAt: true, createdAt: true },
      orderBy: { lastSeenAt: 'desc' },
    });
    res.json({ devices, push: providerStatus() });
  } catch (err) {
    next(err);
  }
});

router.delete('/', async (req, res, next) => {
  try {
    const data = z.object({ token: z.string().trim().min(10).max(512) }).parse(req.body || {});
    const { count } = await prisma.deviceToken.deleteMany({
      where: { token: data.token, userId: req.user.id },
    });
    res.json({ removed: count });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

module.exports = router;
