const { test } = require('node:test');
const assert = require('node:assert');
const { request, resetTestDb, prisma, signAccessFor, getApp } = require('./helper');

async function makeUser(role, extras = {}) {
  const bcrypt = require('bcrypt');
  return prisma.user.create({
    data: {
      email: `${role.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.local`,
      name: `${role} Test`,
      passwordHash: await bcrypt.hash('Password123!', 4),
      role,
      ...extras,
    },
    include: { vendor: true },
  });
}

const base = { description: '', category: 'Home', imageUrls: [], stock: 5 };
const section = (body, type) => body.sections.find((s) => s.type === type);
const names = (s) => s.products.map((p) => p.name);
const iso = (msFromNow) => new Date(Date.now() + msFromNow).toISOString();
const HOUR = 3600_000;

async function adminProduct(app, token, body) {
  const r = await request(app, 'POST', '/api/products/admin', { token, body: { ...base, ...body } });
  assert.strictEqual(r.status, 201, JSON.stringify(r.body));
  return r.body.product;
}

test('home — empty catalogue: default sections in order, no fake products', async () => {
  await resetTestDb();
  const app = getApp();
  const r = await request(app, 'GET', '/api/home');
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.deepStrictEqual(
    r.body.sections.map((s) => s.type),
    ['hero', 'category_rail', 'deals', 'best_sellers', 'new_arrivals', 'trusted_stores', 'trust']
  );
  for (const s of r.body.sections) {
    assert.strictEqual(s.enabled, true);
    assert.ok(s.titleFr && s.titleEn, `${s.type} has FR/EN titles`);
    assert.deepStrictEqual(s.products, []);
    assert.strictEqual(s.endsAt, null);
  }
  assert.deepStrictEqual(r.body.categories, []);
  assert.ok(r.body.generatedAt);
});

test('home — deals: window, compareAt, flag and pinned campaign order', async () => {
  await resetTestDb();
  const app = getApp();
  const t = signAccessFor(await makeUser('ADMIN'));
  const live = await adminProduct(app, t, { name: 'Live Deal', priceCents: 1000, compareAtPriceCents: 2000, dealEndsAt: iso(5 * HOUR) });
  await adminProduct(app, t, { name: 'Expired Deal', priceCents: 1000, compareAtPriceCents: 2000, dealEndsAt: iso(-HOUR) });
  await adminProduct(app, t, { name: 'Future Deal', priceCents: 1000, compareAtPriceCents: 2000, dealStartsAt: iso(HOUR) });
  await adminProduct(app, t, { name: 'No Discount', priceCents: 1000 });
  await adminProduct(app, t, { name: 'Flag Off', priceCents: 1000, compareAtPriceCents: 3000, showOnDeals: false });
  const pinned = await adminProduct(app, t, { name: 'Pinned Deal', priceCents: 1900, compareAtPriceCents: 2000 });

  // Without a campaign: biggest discount first, countdown = earliest end.
  let home = (await request(app, 'GET', '/api/home')).body;
  assert.deepStrictEqual(names(section(home, 'deals')), ['Live Deal', 'Pinned Deal']);
  assert.ok(section(home, 'deals').endsAt, 'countdown end from product window');
  assert.strictEqual(section(home, 'deals').products[0].discountPercent, 50);
  assert.strictEqual(section(home, 'deals').products[0].id, live.id);

  // Active campaign: pinned product leads, campaign end drives countdown.
  const endsAt = iso(2 * HOUR);
  const deal = await request(app, 'POST', '/api/admin/deals', {
    token: t,
    body: { titleFr: 'Offres du jour', titleEn: "Today's deals", endsAt, productIds: [pinned.id] },
  });
  assert.strictEqual(deal.status, 201, JSON.stringify(deal.body));
  home = (await request(app, 'GET', '/api/home')).body;
  assert.deepStrictEqual(names(section(home, 'deals')), ['Pinned Deal', 'Live Deal']);
  assert.strictEqual(new Date(section(home, 'deals').endsAt).toISOString(), endsAt);

  // Expired campaign no longer pins or drives the countdown.
  await request(app, 'PATCH', `/api/admin/deals/${deal.body.deal.id}`, { token: t, body: { endsAt: iso(-HOUR) } });
  home = (await request(app, 'GET', '/api/home')).body;
  assert.deepStrictEqual(names(section(home, 'deals')), ['Live Deal', 'Pinned Deal']);
});

test('home — best sellers: units sold desc, then newest, pins first, flag respected', async () => {
  await resetTestDb();
  const app = getApp();
  const admin = await makeUser('ADMIN');
  const t = signAccessFor(admin);
  const customer = await makeUser('CUSTOMER');
  const older = await adminProduct(app, t, { name: 'Older Seller', priceCents: 500 });
  const newer = await adminProduct(app, t, { name: 'Newer Seller', priceCents: 500 });
  const unsold = await adminProduct(app, t, { name: 'Unsold', priceCents: 500 });
  await adminProduct(app, t, { name: 'Hidden From Best', priceCents: 500, showOnBestSellers: false });
  const pinned = await adminProduct(app, t, { name: 'Pinned Unsold', priceCents: 500, homePinOrder: 0 });

  const address = await prisma.address.create({
    data: { userId: customer.id, phone: '70000000', quartier: 'Test', line1: '1 rue', city: 'Bamako', state: 'BKO', postal: '00000' },
  });
  const order = await prisma.order.create({
    data: { userId: customer.id, addressId: address.id, totalCents: 0, paymentMethod: 'COD' },
  });
  await prisma.orderItem.createMany({
    data: [
      { orderId: order.id, productId: older.id, quantity: 2, priceCents: 500 },
      { orderId: order.id, productId: newer.id, quantity: 7, priceCents: 500 },
    ],
  });

  const home = (await request(app, 'GET', '/api/home')).body;
  assert.deepStrictEqual(
    names(section(home, 'best_sellers')),
    ['Pinned Unsold', 'Newer Seller', 'Older Seller', 'Unsold']
  );
  assert.ok(section(home, 'best_sellers').products.every((p) => p.showOnBestSellers === true));
  assert.strictEqual(section(home, 'best_sellers').products[0].id, pinned.id);
  assert.strictEqual(unsold.showOnBestSellers, true);
});

test('home — admin product update flows to every section immediately', async () => {
  await resetTestDb();
  const app = getApp();
  const t = signAccessFor(await makeUser('ADMIN'));
  const p = await adminProduct(app, t, { name: 'Plain', priceCents: 1000 });

  let home = (await request(app, 'GET', '/api/home')).body;
  assert.deepStrictEqual(names(section(home, 'deals')), []);
  assert.deepStrictEqual(names(section(home, 'new_arrivals')), ['Plain']);

  // Price cut + deal window + pin: deals/best/new all see it at once.
  const upd = await request(app, 'PATCH', `/api/products/${p.id}`, {
    token: t,
    body: { priceCents: 800, compareAtPriceCents: 1000, dealEndsAt: iso(3 * HOUR), homePinOrder: 1, stock: 9 },
  });
  assert.strictEqual(upd.status, 200, JSON.stringify(upd.body));
  assert.strictEqual(upd.body.product.discountPercent, 20);
  assert.strictEqual(upd.body.product.homePinOrder, 1);
  assert.ok(upd.body.product.dealEndsAt);

  home = (await request(app, 'GET', '/api/home')).body;
  assert.deepStrictEqual(names(section(home, 'deals')), ['Plain']);
  assert.strictEqual(section(home, 'deals').products[0].priceCents, 800);
  assert.strictEqual(section(home, 'deals').products[0].stock, 9);
  assert.deepStrictEqual(names(section(home, 'best_sellers')), ['Plain']);
  assert.deepStrictEqual(names(section(home, 'new_arrivals')), ['Plain']);

  // Turning the flag off removes it from that section only.
  await request(app, 'PATCH', `/api/products/${p.id}`, { token: t, body: { showOnNewArrivals: false } });
  home = (await request(app, 'GET', '/api/home')).body;
  assert.deepStrictEqual(names(section(home, 'new_arrivals')), []);
  assert.deepStrictEqual(names(section(home, 'deals')), ['Plain']);
});

test('home admin — sections/deals/categories CRUD, reorder, auth, validation', async () => {
  await resetTestDb();
  const app = getApp();
  const admin = await makeUser('ADMIN');
  const t = signAccessFor(admin);
  const customerToken = signAccessFor(await makeUser('CUSTOMER'));

  // Auth: anonymous + non-admin are refused.
  assert.strictEqual((await request(app, 'GET', '/api/admin/home-sections')).status, 401);
  assert.strictEqual((await request(app, 'GET', '/api/admin/home-sections', { token: customerToken })).status, 403);
  assert.strictEqual((await request(app, 'POST', '/api/admin/deals', { token: customerToken, body: {} })).status, 403);

  // Defaults are reported before anything is persisted.
  const defaults = await request(app, 'GET', '/api/admin/home-sections', { token: t });
  assert.strictEqual(defaults.body.isDefault, true);
  assert.strictEqual(defaults.body.sections.length, 7);

  // Validation: bad type / missing FR title / bad dates / duplicate ids.
  assert.strictEqual((await request(app, 'POST', '/api/admin/home-sections', { token: t, body: { type: 'nope', titleFr: 'x', titleEn: 'y' } })).status, 400);
  assert.strictEqual((await request(app, 'POST', '/api/admin/home-sections', { token: t, body: { type: 'deals', titleEn: 'y' } })).status, 400);
  assert.strictEqual((await request(app, 'POST', '/api/admin/deals', {
    token: t, body: { titleFr: 'a', titleEn: 'b', startsAt: iso(HOUR), endsAt: iso(-HOUR) },
  })).status, 400);

  const s1 = (await request(app, 'POST', '/api/admin/home-sections', {
    token: t, body: { type: 'deals', titleFr: 'Promos', titleEn: 'Deals', sortOrder: 1, config: { maxItems: 4 } },
  })).body.section;
  const s2 = (await request(app, 'POST', '/api/admin/home-sections', {
    token: t, body: { type: 'new_arrivals', titleFr: 'Nouveautés', titleEn: 'New', sortOrder: 0 },
  })).body.section;
  assert.strictEqual(s1.config.maxItems, 4);

  // First admin write materialises the default layout (it must not
  // vanish when a custom section is added); disabled are omitted.
  await request(app, 'PATCH', `/api/admin/home-sections/${s2.id}`, { token: t, body: { enabled: false } });
  let home = (await request(app, 'GET', '/api/home')).body;
  assert.deepStrictEqual(home.sections.map((s) => s.type),
    ['hero', 'category_rail', 'deals', 'deals', 'best_sellers', 'new_arrivals', 'trusted_stores', 'trust']);
  assert.strictEqual(home.sections.find((s) => s.id === s1.id).titleFr, 'Promos');
  // Toggling a default section by its default-<type> id works pre-materialisation
  // (covered implicitly above: defaults are real rows now).

  const reordered = await request(app, 'POST', '/api/admin/home-sections/reorder', { token: t, body: { ids: [s1.id, s2.id] } });
  assert.strictEqual(reordered.status, 200, JSON.stringify(reordered.body));
  assert.ok(reordered.body.sections.findIndex((s) => s.id === s1.id) < reordered.body.sections.findIndex((s) => s.id === s2.id));
  assert.strictEqual((await request(app, 'POST', '/api/admin/home-sections/reorder', { token: t, body: { ids: [s1.id, s1.id] } })).status, 400);
  assert.strictEqual((await request(app, 'POST', '/api/admin/home-sections/reorder', { token: t, body: { ids: ['missing'] } })).status, 400);

  assert.strictEqual((await request(app, 'DELETE', `/api/admin/home-sections/${s1.id}`, { token: t })).status, 200);
  assert.strictEqual((await request(app, 'DELETE', `/api/admin/home-sections/${s1.id}`, { token: t })).status, 404);
  assert.strictEqual((await request(app, 'PATCH', '/api/admin/deals/missing', { token: t, body: { enabled: false } })).status, 404);

  // Categories: imageUrl/sortOrder patch + reorder feed the rail.
  const catA = await prisma.category.create({ data: { name: 'Téléphones', slug: 'telephones', sortOrder: 5, icon: 'phone' } });
  const catB = await prisma.category.create({ data: { name: 'Mode', slug: 'mode', sortOrder: 9 } });
  const patched = await request(app, 'PATCH', `/api/admin/categories/${catB.id}`, {
    token: t, body: { imageUrl: 'https://example.com/mode.jpg', featured: true },
  });
  assert.strictEqual(patched.status, 200, JSON.stringify(patched.body));
  assert.strictEqual(patched.body.category.imageUrl, 'https://example.com/mode.jpg');
  assert.strictEqual((await request(app, 'PATCH', `/api/admin/categories/${catB.id}`, { token: t, body: { imageUrl: 'javascript:alert(1)' } })).status, 400);

  const catReorder = await request(app, 'POST', '/api/admin/categories/reorder', { token: t, body: { ids: [catB.id, catA.id] } });
  assert.strictEqual(catReorder.status, 200, JSON.stringify(catReorder.body));
  home = (await request(app, 'GET', '/api/home')).body;
  assert.deepStrictEqual(home.categories.map((c) => c.name), ['Mode', 'Téléphones']);
  assert.strictEqual(home.categories[0].imageUrl, 'https://example.com/mode.jpg');
  assert.strictEqual(home.categories[1].icon, 'phone');

  // Audit trail recorded the writes.
  const auditCount = await prisma.adminAuditLog.count({ where: { actorId: admin.id } });
  assert.ok(auditCount >= 5, `audit entries: ${auditCount}`);
});

test('home — category rail + trusted stores resolve real rows only', async () => {
  await resetTestDb();
  const app = getApp();
  const t = signAccessFor(await makeUser('ADMIN'));
  await prisma.category.create({ data: { name: 'Épicerie', slug: 'epicerie', sortOrder: 1, imageUrl: '/img/epicerie.jpg' } });
  await prisma.category.create({ data: { name: 'Cachée', slug: 'cachee', sortOrder: 0, isActive: false } });
  const vendorUser = await makeUser('VENDOR', {
    vendor: { create: { businessName: 'Boutique Test', phone: '1', status: 'APPROVED', logoUrl: '/logo.png' } },
  });
  await prisma.product.create({
    data: { name: 'Riz', description: '', priceCents: 100, category: 'Épicerie', vendorId: vendorUser.vendor.id, status: 'LIVE' },
  });
  await adminProduct(app, t, { name: 'Direct', priceCents: 100, category: 'Épicerie' });

  const home = (await request(app, 'GET', '/api/home')).body;
  assert.deepStrictEqual(section(home, 'category_rail').categories.map((c) => c.name), ['Épicerie']);
  assert.strictEqual(section(home, 'category_rail').categories[0].productCount, 2);
  const stores = section(home, 'trusted_stores').stores;
  assert.strictEqual(stores.length, 1);
  assert.strictEqual(stores[0].businessName, 'Boutique Test');
  assert.strictEqual(stores[0].productCount, 1);
});
