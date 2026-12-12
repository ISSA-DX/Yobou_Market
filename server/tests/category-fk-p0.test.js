const { test } = require('node:test');
const assert = require('node:assert');
const { request, resetTestDb, prisma, signAccessFor, getApp } = require('./helper');
const { resolveCategoryFks, backfillProductCategoryFks } = require('../src/lib/categoryFk');
const { inCategoryWhere } = require('../src/lib/placement');

test('p0 category FK resolve by slug/name + backfill idempotent', async () => {
  await resetTestDb();
  const cat = await prisma.category.create({ data: { name: 'Téléphones', slug: 'telephones' } });
  const sub = await prisma.subcategory.create({ data: { categoryId: cat.id, name: 'Smartphones', slug: 'smartphones' } });
  assert.deepStrictEqual(await resolveCategoryFks(prisma, 'telephones', 'smartphones'), { categoryId: cat.id, subcategoryId: sub.id });
  assert.deepStrictEqual(await resolveCategoryFks(prisma, 'Inconnu', null), { categoryId: null, subcategoryId: null });
  const p = await prisma.product.create({ data: { name: 'P', description: '', priceCents: 5000, category: 'Téléphones', subcategory: 'Smartphones' } });
  const r1 = await backfillProductCategoryFks(prisma, { log() {} });
  assert.strictEqual(r1.updated, 1);
  const row = await prisma.product.findUnique({ where: { id: p.id } });
  assert.strictEqual(row.categoryId, cat.id); assert.strictEqual(row.subcategoryId, sub.id);
  const r2 = await backfillProductCategoryFks(prisma, { log() {} });
  assert.strictEqual(r2.updated, 0);
  // FK where matches even if text later renamed
  const found = await prisma.product.findMany({ where: inCategoryWhere('Renamed', 'Smartphones', { categoryId: cat.id, subcategoryId: sub.id }) });
  assert.strictEqual(found.length, 1);
});

test('p0 admin product create stores category FKs', async () => {
  await resetTestDb();
  const app = getApp();
  const cat = await prisma.category.create({ data: { name: 'Informatique', slug: 'informatique' } });
  const admin = await prisma.user.create({ data: { email: 'a@test.local', name: 'A', passwordHash: 'x', role: 'ADMIN' } });
  const res = await request(app, 'POST', '/api/products/admin', { token: signAccessFor(admin), body: { name: 'PC', description: 'd', priceCents: 100000, category: 'informatique', stock: 1 } });
  assert.strictEqual(res.status, 201, JSON.stringify(res.body));
  assert.strictEqual(res.body.product.categoryId, cat.id);
});
