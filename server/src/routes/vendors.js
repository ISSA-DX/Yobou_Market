const express = require('express');
const { z } = require('zod');
const bcrypt = require('bcrypt');
const { prisma } = require('../prisma');
const { vendorRegister, adminVendorCreate, vendorSelfUpdate } = require('../lib/validators');
const { requireAuth, requireRole, requireApprovedVendor } = require('../auth/middleware');
const { notify, notifyMany, audit, pushPublic } = require('../lib/notifications');
const { getRules } = require('../lib/platformRules');
const { rateLimit } = require('../lib/rateLimit');

const router = express.Router();

function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

function parseVendor(vendor) {
  if (!vendor || typeof vendor.categories !== 'string') return vendor;
  try {
    return { ...vendor, categories: JSON.parse(vendor.categories) };
  } catch {
    return { ...vendor, categories: [] };
  }
}

const registerLimiter = rateLimit({ name: 'vendor-register', windowMs: 60 * 60 * 1000, max: 10 });

// Public — anyone can apply to become a vendor.
router.post('/register', registerLimiter, async (req, res, next) => {
  try {
    const raw = vendorRegister.parse(req.body);
    if (!(await getRules()).acceptingPartnerApplications) {
      return res.status(403).json({ error: 'APPLICATIONS_CLOSED', message: 'Partner applications are closed for now.' });
    }
    const data = { ...raw, email: normalizeEmail(raw.email) };
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) return res.status(409).json({ error: 'EMAIL_TAKEN' });
    const passwordHash = await bcrypt.hash(data.password, 12);
    const user = await prisma.user.create({
      data: {
        email: data.email,
        name: data.name,
        passwordHash,
        role: 'VENDOR',
        // Seller terms consent (the partner app makes the checkbox mandatory).
        ...(req.body?.acceptTerms === true ? { acceptedTermsAt: new Date(), termsVersion: '2026-10' } : {}),
        vendor: {
          create: {
            businessName: data.businessName,
            phone: data.phone,
            licenseUrl: data.licenseUrl || null,
            categories: JSON.stringify(data.categories || []),
            status: 'PENDING',
          },
        },
      },
      include: { vendor: true },
    });
    // Without this the application waits until an admin happens to look.
    const admins = await prisma.user.findMany({ where: { role: 'ADMIN', disabledAt: null }, select: { id: true } });
    await notifyMany(admins.map((a) => a.id), {
      kind: 'vendor_applied',
      title: 'New partner application',
      body: `${user.vendor.businessName} applied to sell on Yobou.`,
      link: '/vendors',
      meta: { vendorId: user.vendor.id },
    }).catch(() => {});
    res.status(201).json({
      vendor: parseVendor({
        id: user.vendor.id,
        businessName: user.vendor.businessName,
        status: user.vendor.status,
        categories: user.vendor.categories,
      }),
    });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    if (err.code === 'P2002') return res.status(409).json({ error: 'EMAIL_TAKEN' });
    next(err);
  }
});

// Admin views the full vendor list.
router.get('/', requireAuth, requireRole('ADMIN'), async (_req, res, next) => {
  try {
    const vendors = await prisma.vendor.findMany({
      include: { user: { select: { id: true, name: true, email: true, createdAt: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ vendors: vendors.map(parseVendor) });
  } catch (err) { next(err); }
});

// Vendor self-service: view own Vendor record.
// IMPORTANT: must be mounted before /:id/status so the literal `me`
// segment isn't captured as an id parameter.
router.get('/me', requireAuth, requireApprovedVendor, async (req, res, next) => {
  try {
    const vendor = await prisma.vendor.findUnique({
      where: { id: req.user.vendor.id },
      include: { user: { select: { id: true, name: true, email: true, role: true } } },
    });
    if (!vendor) return res.status(404).json({ error: 'NOT_FOUND' });
    res.json({ vendor: parseVendor(vendor) });
  } catch (err) { next(err); }
});

// Vendor self-service: update own Vendor record (businessName, phone,
// licenseUrl, categories). Every change is audit-logged with from/to.
router.patch('/me', requireAuth, requireApprovedVendor, async (req, res, next) => {
  try {
    const data = vendorSelfUpdate.parse(req.body);
    if (Object.keys(data).length === 0) return res.status(400).json({ error: 'NO_OP' });
    const before = await prisma.vendor.findUnique({ where: { id: req.user.vendor.id } });
    if (!before) return res.status(404).json({ error: 'NOT_FOUND' });
    // Identity fields were verified at approval; partners cannot swap
    // them live (impersonation). Admin changes them after review.
    if ((data.businessName !== undefined && data.businessName !== before.businessName)
      || (data.licenseUrl !== undefined && (data.licenseUrl || null) !== (before.licenseUrl || null))) {
      return res.status(403).json({ error: 'REQUIRES_ADMIN_APPROVAL', fields: ['businessName', 'licenseUrl'] });
    }

    const updated = await prisma.vendor.update({
      where: { id: req.user.vendor.id },
      data: {
        ...(data.businessName !== undefined && { businessName: data.businessName }),
        ...(data.phone !== undefined && { phone: data.phone }),
        ...(data.licenseUrl !== undefined && { licenseUrl: data.licenseUrl || null }),
        ...(data.categories !== undefined && { categories: JSON.stringify(data.categories) }),
        ...(data.logoUrl !== undefined && { logoUrl: data.logoUrl || null }),
        ...(data.bannerUrl !== undefined && { bannerUrl: data.bannerUrl || null }),
        ...(data.description !== undefined && { description: data.description?.trim() || null }),
      },
    });

    await audit(req.user.id, {
      action: 'vendor.profile_update',
      entityType: 'vendor',
      entityId: updated.id,
      meta: {
        from: {
          businessName: before.businessName,
          phone: before.phone,
          licenseUrl: before.licenseUrl,
          categories: before.categories,
          logoUrl: before.logoUrl,
          bannerUrl: before.bannerUrl,
        },
        to: {
          businessName: updated.businessName,
          phone: updated.phone,
          licenseUrl: updated.licenseUrl,
          categories: updated.categories,
          logoUrl: updated.logoUrl,
          bannerUrl: updated.bannerUrl,
        },
      },
    });

    res.json({ vendor: parseVendor(updated) });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

// Admin onboards a vendor directly (already APPROVED) with an initial password.
router.post('/', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const raw = adminVendorCreate.parse(req.body);
    const data = { ...raw, email: normalizeEmail(raw.email) };
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) return res.status(409).json({ error: 'EMAIL_TAKEN' });
    const passwordHash = await bcrypt.hash(data.password, 12);
    const user = await prisma.user.create({
      data: {
        email: data.email,
        name: data.name,
        passwordHash,
        role: 'VENDOR',
        vendor: {
          create: {
            businessName: data.businessName,
            phone: data.phone,
            licenseUrl: data.licenseUrl || null,
            categories: JSON.stringify(data.categories || []),
            status: 'APPROVED',
            approvedAt: new Date(),
          },
        },
      },
      include: { vendor: true },
    });
    await audit(req.user.id, {
      action: 'vendor.create',
      entityType: 'vendor',
      entityId: user.vendor.id,
      meta: { businessName: user.vendor.businessName, email: user.email },
    });
    res.status(201).json({
      vendor: parseVendor({
        ...user.vendor,
        user: { id: user.id, name: user.name, email: user.email },
      }),
    });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    if (err.code === 'P2002') return res.status(409).json({ error: 'EMAIL_TAKEN' });
    next(err);
  }
});

router.patch('/:id/status', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const status = String(req.body?.status);
    if (!['APPROVED', 'REJECTED', 'PENDING', 'SUSPENDED'].includes(status)) {
      return res.status(400).json({ error: 'INVALID_STATUS' });
    }
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';
    const before = await prisma.vendor.findUnique({ where: { id: req.params.id } });
    if (!before) return res.status(404).json({ error: 'NOT_FOUND' });

    const vendor = await prisma.vendor.update({
      where: { id: req.params.id },
      data: {
        status,
        // Keep the original approval date through a suspension; only a
        // fresh approval stamps it, rejection/pending clears it.
        approvedAt: status === 'APPROVED'
          ? (before.status === 'APPROVED' ? before.approvedAt : new Date())
          : status === 'SUSPENDED' ? before.approvedAt : null,
      },
    });

    // Notify the vendor user so the in-app inbox + SSE push surfaces the change.
    const vendorUser = await prisma.user.findUnique({
      where: { id: vendor.userId },
      select: { id: true },
    });
    if (vendorUser) {
      const kind = status === 'APPROVED' ? 'vendor_approved'
                 : status === 'REJECTED' ? 'vendor_rejected'
                 : status === 'SUSPENDED' ? 'vendor_status'
                 : 'vendor_status';
      await notify(vendorUser.id, {
        kind,
        title: status === 'APPROVED' ? 'Your vendor account is approved' :
               status === 'REJECTED' ? 'Your vendor application was rejected' :
               status === 'SUSPENDED' ? 'Your vendor account is suspended' :
               'Your vendor account status changed',
        body: reason ? `Reason: ${reason}` : `Your account status is now ${status}.`,
        link: '/vendor/dashboard',
        meta: { vendorId: vendor.id, status },
      });
    }

    await audit(req.user.id, {
      action: status === 'APPROVED' ? 'vendor.approve' :
              status === 'REJECTED' ? 'vendor.reject' :
              status === 'SUSPENDED' ? 'vendor.suspend' : 'vendor.status',
      entityType: 'vendor',
      entityId: vendor.id,
      meta: { from: before.status, to: status, ...(reason ? { reason } : {}) },
    });
    // Opening or closing a store changes what shoppers can see: refresh
    // every open page.
    if ((before.status === 'APPROVED') !== (status === 'APPROVED')) {
      pushPublic('catalog', { event: 'product_updated', vendorId: vendor.id, reason: 'store_status' });
    }

    res.json({ vendor: parseVendor(vendor) });
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'NOT_FOUND' });
    next(err);
  }
});

module.exports = router;