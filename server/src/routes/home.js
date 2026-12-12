/**
 * Home page API.
 *
 * Public (no auth):
 *   GET    /api/home                          sections + resolved content
 *
 * Admin (ADMIN):
 *   GET/POST          /api/admin/home-sections
 *   POST              /api/admin/home-sections/reorder   { ids }
 *   PATCH/DELETE      /api/admin/home-sections/:id
 *   GET/POST          /api/admin/deals
 *   PATCH/DELETE      /api/admin/deals/:id
 *   PATCH             /api/admin/categories/:id          (imageUrl/sortOrder/icon/featured/isActive)
 *   POST              /api/admin/categories/reorder      { ids }
 *
 * Resolution lives in lib/home.js and reads live product data on every
 * request — admin product edits flow to all sections immediately.
 * Every admin write is audit-logged and pushes `home_updated` so open
 * shopper/admin clients can refresh.
 */
const express = require('express');
const { z } = require('zod');
const { prisma } = require('../prisma');
const { requireAuth, requireRole } = require('../auth/middleware');
const {
  homeSectionCreate, homeSectionUpdate, dealCreate, dealUpdate, reorderIds, adminCategoryUpdate,
} = require('../lib/validators');
const { audit, pushPublic } = require('../lib/notifications');
const { buildHome, serializeHomeSection, serializeDeal, serializeHomeCategory, DEFAULT_SECTIONS } = require('../lib/home');

const publicRouter = express.Router();
const adminRouter = express.Router();
const adminOnly = [requireAuth, requireRole('ADMIN')];

const bad = (res, err) => res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
const refresh = () => pushPublic('home_updated', JSON.stringify({ at: new Date().toISOString() }));
const toDate = (v) => (v ? new Date(v) : null);

publicRouter.get('/home', async (_req, res, next) => {
  try {
    // Live data, never cached: admin edits must show on the next load.
    res.setHeader('Cache-Control', 'no-store');
    res.json(await buildHome());
  } catch (err) { next(err); }
});

// ---------------------------------------------------------------------------
// Admin — home sections

// First admin write materialises the built-in default layout into real
// rows, so editing/toggling/reordering a `default-<type>` section (or
// adding a custom one) never 404s and never makes the defaults vanish.
// Returns a map from default id -> real id (empty if rows already exist).
async function materialiseDefaults() {
  const count = await prisma.homeSection.count();
  if (count > 0) return {};
  const map = {};
  for (const d of DEFAULT_SECTIONS) {
    const row = await prisma.homeSection.create({
      data: { type: d.type, titleFr: d.titleFr, titleEn: d.titleEn, enabled: true, sortOrder: d.sortOrder, config: JSON.stringify(d.config || {}) },
    });
    map[d.id] = row.id;
  }
  return map;
}
const resolveId = (map, id) => map[id] || id;

adminRouter.get('/home-sections', adminOnly, async (_req, res, next) => {
  try {
    const rows = await prisma.homeSection.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    // `isDefault` tells the admin UI the list is the built-in layout
    // (nothing persisted yet); the first write materialises real rows.
    if (rows.length === 0) {
      return res.json({ sections: DEFAULT_SECTIONS.map(serializeHomeSection), isDefault: true });
    }
    res.json({ sections: rows.map(serializeHomeSection), isDefault: false });
  } catch (err) { next(err); }
});

adminRouter.post('/home-sections', adminOnly, async (req, res, next) => {
  try {
    const d = homeSectionCreate.parse(req.body);
    await materialiseDefaults();
    const sortOrder = d.sortOrder ?? (await prisma.homeSection.count());
    const row = await prisma.homeSection.create({
      data: {
        type: d.type,
        titleFr: d.titleFr,
        titleEn: d.titleEn,
        enabled: d.enabled,
        sortOrder,
        config: JSON.stringify(d.config || {}),
      },
    });
    await audit(req.user.id, { action: 'home_section.create', entityType: 'HomeSection', entityId: row.id, meta: { type: row.type } });
    refresh();
    res.status(201).json({ section: serializeHomeSection(row) });
  } catch (err) {
    if (err instanceof z.ZodError) return bad(res, err);
    next(err);
  }
});

// Must precede /home-sections/:id so "reorder" isn't read as an id.
adminRouter.post('/home-sections/reorder', adminOnly, async (req, res, next) => {
  try {
    const parsed = reorderIds.parse(req.body);
    const map = await materialiseDefaults();
    const ids = parsed.ids.map((id) => resolveId(map, id));
    const rows = await prisma.homeSection.findMany({ where: { id: { in: ids } }, select: { id: true } });
    if (rows.length !== ids.length) return res.status(400).json({ error: 'UNKNOWN_SECTION' });
    await prisma.$transaction(ids.map((id, i) => prisma.homeSection.update({ where: { id }, data: { sortOrder: i } })));
    await audit(req.user.id, { action: 'home_section.reorder', entityType: 'HomeSection', entityId: null, meta: { ids } });
    refresh();
    const sections = await prisma.homeSection.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
    res.json({ sections: sections.map(serializeHomeSection) });
  } catch (err) {
    if (err instanceof z.ZodError) return bad(res, err);
    next(err);
  }
});

adminRouter.patch('/home-sections/:id', adminOnly, async (req, res, next) => {
  try {
    const d = homeSectionUpdate.parse(req.body);
    const map = await materialiseDefaults();
    const existing = await prisma.homeSection.findUnique({ where: { id: resolveId(map, req.params.id) } });
    if (!existing) return res.status(404).json({ error: 'HOME_SECTION_NOT_FOUND' });
    const data = { ...d };
    if (d.config !== undefined) data.config = JSON.stringify(d.config || {});
    const row = await prisma.homeSection.update({ where: { id: existing.id }, data });
    await audit(req.user.id, { action: 'home_section.update', entityType: 'HomeSection', entityId: row.id, meta: { changes: Object.keys(d) } });
    refresh();
    res.json({ section: serializeHomeSection(row) });
  } catch (err) {
    if (err instanceof z.ZodError) return bad(res, err);
    next(err);
  }
});

adminRouter.delete('/home-sections/:id', adminOnly, async (req, res, next) => {
  try {
    const map = await materialiseDefaults();
    const existing = await prisma.homeSection.findUnique({ where: { id: resolveId(map, req.params.id) } });
    if (!existing) return res.status(404).json({ error: 'HOME_SECTION_NOT_FOUND' });
    await prisma.homeSection.delete({ where: { id: existing.id } });
    await audit(req.user.id, { action: 'home_section.delete', entityType: 'HomeSection', entityId: existing.id, meta: { type: existing.type } });
    refresh();
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// ---------------------------------------------------------------------------
// Admin — deals

function dealData(d) {
  const data = { ...d };
  if (d.startsAt !== undefined) data.startsAt = toDate(d.startsAt);
  if (d.endsAt !== undefined) data.endsAt = toDate(d.endsAt);
  if (d.productIds !== undefined) data.productIds = JSON.stringify([...new Set(d.productIds)]);
  return data;
}

adminRouter.get('/deals', adminOnly, async (_req, res, next) => {
  try {
    const rows = await prisma.deal.findMany({ orderBy: [{ createdAt: 'desc' }] });
    res.json({ deals: rows.map(serializeDeal) });
  } catch (err) { next(err); }
});

adminRouter.post('/deals', adminOnly, async (req, res, next) => {
  try {
    const d = dealCreate.parse(req.body);
    const row = await prisma.deal.create({ data: dealData(d) });
    await audit(req.user.id, { action: 'deal.create', entityType: 'Deal', entityId: row.id, meta: { titleFr: row.titleFr, source: row.source } });
    refresh();
    res.status(201).json({ deal: serializeDeal(row) });
  } catch (err) {
    if (err instanceof z.ZodError) return bad(res, err);
    next(err);
  }
});

adminRouter.patch('/deals/:id', adminOnly, async (req, res, next) => {
  try {
    const d = dealUpdate.parse(req.body);
    const existing = await prisma.deal.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'DEAL_NOT_FOUND' });
    const startsAt = d.startsAt !== undefined ? d.startsAt : existing.startsAt;
    const endsAt = d.endsAt !== undefined ? d.endsAt : existing.endsAt;
    if (startsAt && endsAt && new Date(endsAt) < new Date(startsAt)) {
      return res.status(400).json({ error: 'INVALID_DATES', message: 'End date is before the start date.' });
    }
    const row = await prisma.deal.update({ where: { id: existing.id }, data: dealData(d) });
    await audit(req.user.id, { action: 'deal.update', entityType: 'Deal', entityId: row.id, meta: { changes: Object.keys(d) } });
    refresh();
    res.json({ deal: serializeDeal(row) });
  } catch (err) {
    if (err instanceof z.ZodError) return bad(res, err);
    next(err);
  }
});

adminRouter.delete('/deals/:id', adminOnly, async (req, res, next) => {
  try {
    const existing = await prisma.deal.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'DEAL_NOT_FOUND' });
    await prisma.deal.delete({ where: { id: existing.id } });
    await audit(req.user.id, { action: 'deal.delete', entityType: 'Deal', entityId: existing.id, meta: { titleFr: existing.titleFr } });
    refresh();
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// ---------------------------------------------------------------------------
// Admin — categories (home rail fields; full CRUD stays in routes/categories.js)

adminRouter.post('/categories/reorder', adminOnly, async (req, res, next) => {
  try {
    const { ids } = reorderIds.parse(req.body);
    const rows = await prisma.category.findMany({ where: { id: { in: ids } }, select: { id: true } });
    if (rows.length !== ids.length) return res.status(400).json({ error: 'UNKNOWN_CATEGORY' });
    await prisma.$transaction(ids.map((id, i) => prisma.category.update({ where: { id }, data: { sortOrder: i } })));
    await audit(req.user.id, { action: 'category.reorder', entityType: 'Category', entityId: null, meta: { ids } });
    refresh();
    const categories = await prisma.category.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { subcategories: true },
    });
    res.json({ categories: categories.map((c) => serializeHomeCategory(c)) });
  } catch (err) {
    if (err instanceof z.ZodError) return bad(res, err);
    next(err);
  }
});

adminRouter.patch('/categories/:id', adminOnly, async (req, res, next) => {
  try {
    const d = adminCategoryUpdate.parse(req.body);
    const existing = await prisma.category.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'CATEGORY_NOT_FOUND' });
    const data = { ...d };
    if (d.imageUrl !== undefined) data.imageUrl = d.imageUrl || null;
    if (d.icon !== undefined) data.icon = d.icon || null;
    const row = await prisma.category.update({
      where: { id: existing.id },
      data,
      include: { subcategories: true },
    });
    await audit(req.user.id, { action: 'category.update', entityType: 'Category', entityId: row.id, meta: { changes: Object.keys(d) } });
    refresh();
    res.json({ category: serializeHomeCategory(row) });
  } catch (err) {
    if (err instanceof z.ZodError) return bad(res, err);
    next(err);
  }
});

module.exports = { publicRouter, adminRouter };
