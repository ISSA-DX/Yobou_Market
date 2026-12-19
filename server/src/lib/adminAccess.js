'use strict';
// Main-admin model (P0): exactly one MAIN grant (Issa). Delegates exist
// only via a MAIN-created, email-bound, single-use invite key, activated
// after email verification. BOOTSTRAP_ADMIN_EMAILS no longer promotes on
// register/login by itself: it only names the main-admin email, and the
// one-time MAIN claim requires a VERIFIED email + no existing MAIN grant.
const crypto = require('crypto');
const { prisma } = require('../prisma');

const PERMISSIONS = [
  'products.write', 'orders.write', 'delivery.dispatch', 'delivery.settle_cash',
  'refunds.approve', 'payouts.pay', 'vendors.approve', 'support.read',
];
const hashKey = (k) => crypto.createHash('sha256').update(String(k)).digest('hex');

function mainAdminEmail(env = process.env) {
  const explicit = String(env.MAIN_ADMIN_EMAIL || '').trim().toLowerCase();
  if (explicit) return explicit;
  const first = String(env.BOOTSTRAP_ADMIN_EMAILS || '').split(',')[0].trim().toLowerCase();
  return first || null;
}
const isMainAdminEmail = (email, env) =>
  Boolean(email && mainAdminEmail(env) === String(email).trim().toLowerCase());

async function activeMainGrant(client = prisma) {
  return client.adminGrant.findFirst({ where: { tier: 'MAIN', status: 'ACTIVE' } });
}

// One-time MAIN claim. Conditions: configured main email AND (verified
// email, or pre-existing legacy ADMIN from before this model — Issa's
// live account; inventory admins before merge, see docs) AND no MAIN yet.
async function claimMainAdminIfEligible(user, source) {
  if (!user || !isMainAdminEmail(user.email)) return user;
  if (!user.emailVerifiedAt && user.role !== 'ADMIN') return user;
  const existing = await prisma.adminGrant.findUnique({ where: { userId: user.id } });
  if (existing) {
    if (existing.tier === 'MAIN' && existing.status !== 'ACTIVE') return user;
    return user.role === 'ADMIN' ? user
      : prisma.user.update({ where: { id: user.id }, data: { role: 'ADMIN' }, include: { vendor: true } });
  }
  if (await activeMainGrant()) return user;
  try {
    const [, updated] = await prisma.$transaction([
      prisma.adminGrant.create({
        data: { userId: user.id, tier: 'MAIN', permissions: JSON.stringify(PERMISSIONS), status: 'ACTIVE' },
      }),
      prisma.user.update({ where: { id: user.id }, data: { role: 'ADMIN' }, include: { vendor: true } }),
    ]);
    await prisma.adminAuditLog.create({
      data: {
        actorId: user.id, action: 'admin.bootstrap.main', entityType: 'user', entityId: user.id,
        meta: JSON.stringify({ email: user.email, source: source || 'unknown', verified: Boolean(user.emailVerifiedAt) }),
      },
    }).catch(() => {});
    return updated;
  } catch { return user; } // concurrent claim lost the race
}

async function grantFor(userId) {
  return prisma.adminGrant.findUnique({ where: { userId } });
}
async function isMainAdmin(user) {
  if (!user) return false;
  const g = await grantFor(user.id);
  return Boolean(g && g.tier === 'MAIN' && g.status === 'ACTIVE');
}
// Transitional: legacy ADMIN with main email and no MAIN grant yet may
// claim MAIN (creates the grant) — prevents locking Issa out on merge.
async function ensureMainAdmin(req, res, next) {
  try {
    await claimMainAdminIfEligible(req.user, 'main-gate');
    if (await isMainAdmin(req.user)) return next();
    return res.status(403).json({ error: 'MAIN_ADMIN_ONLY' });
  } catch (err) { return next(err); }
}
function requirePermission(permission) {
  return async (req, res, next) => {
    try {
      const g = await grantFor(req.user.id);
      if (!g) return next(); // legacy admin pre-grants; MAIN-only routes still gated
      if (g.status !== 'ACTIVE') return res.status(403).json({ error: 'ADMIN_GRANT_INACTIVE' });
      if (g.tier === 'MAIN') return next();
      let perms = [];
      try { perms = JSON.parse(g.permissions || '[]'); } catch { perms = []; }
      if (!perms.includes(permission)) {
        return res.status(403).json({ error: 'PERMISSION_DENIED', permission });
      }
      return next();
    } catch (err) { return next(err); }
  };
}

function newInviteKey() {
  const prefix = crypto.randomBytes(4).toString('hex');
  const secret = crypto.randomBytes(32).toString('base64url');
  return { key: `yobou_inv_${prefix}_${secret}`, prefix };
}

module.exports = {
  PERMISSIONS, hashKey, mainAdminEmail, isMainAdminEmail,
  claimMainAdminIfEligible, grantFor, isMainAdmin, ensureMainAdmin,
  requirePermission, newInviteKey,
};
