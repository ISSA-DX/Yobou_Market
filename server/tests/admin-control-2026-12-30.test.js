// Admin control & partner limits (2026-12-30). Each test describes a hole
// that existed before: delegate permissions that were never checked, a
// suspended store still selling, sales undone by a late approval, …
const test = require('node:test');
const assert = require('node:assert/strict');
const { getApp, resetTestDb, prisma, request, signAccessFor } = require('./helper');

let app;
let n = 0;
const uid = () => `${Date.now().toString(36)}${n++}`;

async function mkUser(role, extra = {}) {
  const u = await prisma.user.create({
    data: { email: `${role.toLowerCase()}-${uid()}@t.test`, name: role, passwordHash: 'x', role, ...extra },
    include: { vendor: true },
  });
  return { ...u, token: signAccessFor(u) };
}
const mkVendor = (extra = {}) => mkUser('VENDOR', {
  vendor: { create: { businessName: `Store ${uid()}`, phone: '+22370000000', status: 'APPROVED', ...extra } },
});
async function mkDelegate(permissions, grant = {}) {
  const u = await mkUser('ADMIN');
  await prisma.adminGrant.create({
    data: { userId: u.id, tier: 'DELEGATE', status: 'ACTIVE', permissions: JSON.stringify(permissions), ...grant },
  });
  return u;
}
const mkProduct = (vendorId, extra = {}) => prisma.product.create({
  data: { name: `Bazin ${uid()}`, description: 'd', priceCents: 10000, category: 'Fashion', stock: 10, status: 'LIVE', imageUrls: '[]', vendorId, ...extra },
});
async function mkOrder(customer, product, extra = {}, qty = 1) {
  const address = await prisma.address.create({
    data: { userId: customer.id, line1: 'Rue 1', city: 'Bamako', state: 'Bamako', postal: '0', phone: '70000000', quartier: 'Hippodrome' },
  });
  return prisma.order.create({
    data: {
      userId: customer.id, addressId: address.id, totalCents: product.priceCents * qty, subtotalCents: product.priceCents * qty,
      paymentMethod: 'COD', status: 'PLACED', items: { create: [{ productId: product.id, quantity: qty, priceCents: product.priceCents }] }, ...extra,
    },
  });
}
const setRules = (admin, body) => request(app, 'PATCH', '/api/admin/platform-rules', { token: admin.token, body });

test.beforeEach(async () => { await resetTestDb(); app = getApp(); });

test('permissions — a delegate can only do what their grant lists', async () => {
  const vendor = await mkVendor();
  const customer = await mkUser('CUSTOMER');
  const none = await mkDelegate([]);
  const payout = await prisma.payout.create({ data: { vendorId: vendor.vendor.id, amountCents: 5000, method: 'Wave' } });
  const product = await mkProduct(vendor.vendor.id);
  const blocked = [
    ['POST', `/api/admin/payouts/${payout.id}/pay`, { reference: 'TX123' }],
    ['PATCH', `/api/admin/vendors/${vendor.vendor.id}/commission`, { commissionBps: 0 }],
    ['PATCH', `/api/vendors/${vendor.vendor.id}/status`, { status: 'SUSPENDED' }],
    ['PATCH', `/api/admin/users/${customer.id}`, { disabled: true }],
    ['PATCH', `/api/products/${product.id}`, { priceCents: 1 }],
    ['DELETE', `/api/products/${product.id}`],
    ['POST', '/api/admin/products/bulk', { action: 'delete', ids: [product.id] }],
    ['POST', '/api/coupons', { code: 'FREE100', kind: 'PERCENT', value: 100 }],
    ['POST', '/api/admin/broadcast', { title: 'x', body: 'y', audience: 'all' }],
    ['PATCH', '/api/admin/platform-rules', { payoutHoldDays: 0 }],
    ['GET', '/api/admin/users'],
    ['GET', '/api/admin/finance'],
  ];
  for (const [method, path, body] of blocked) {
    const r = await request(app, method, path, { token: none.token, body });
    assert.equal(r.status, 403, `${method} ${path}`);
    assert.equal(r.body.error, 'PERMISSION_DENIED', `${method} ${path}`);
  }
  assert.equal((await request(app, 'GET', '/api/admin/kpis', { token: none.token })).status, 200);

  const cashier = await mkDelegate(['payouts.pay']);
  assert.equal((await request(app, 'POST', `/api/admin/payouts/${payout.id}/pay`, { token: cashier.token, body: { reference: 'TX123' } })).status, 200);
  assert.equal((await request(app, 'PATCH', `/api/products/${product.id}`, { token: cashier.token, body: { priceCents: 1 } })).status, 403);
  const me = await request(app, 'GET', '/api/admin/me', { token: cashier.token });
  assert.deepEqual([me.body.tier, me.body.permissions], ['DELEGATE', ['payouts.pay']]);
});

test('permissions — path tricks do not skip the check; unknown admin writes are refused', async () => {
  const none = await mkDelegate([]);
  const p = await mkProduct(null);
  for (const path of [`/api/products/${p.id}/`, `/api/products/${p.id}?x=/api/auth/me`, `/API/products/${p.id}`]) {
    const r = await request(app, 'PATCH', path, { token: none.token, body: { priceCents: 1 } });
    assert.equal(r.status, 403, path);
  }
  assert.equal((await prisma.product.findUnique({ where: { id: p.id } })).priceCents, 10000);
});

test('permissions — an expired or pending grant loses all admin access at once', async () => {
  const expired = await mkDelegate(['products.write'], { expiresAt: new Date(Date.now() - 1000) });
  const pending = await mkDelegate(['products.write'], { status: 'PENDING' });
  for (const a of [expired, pending]) {
    const r = await request(app, 'GET', '/api/admin/kpis', { token: a.token });
    assert.deepEqual([r.status, r.body.error], [403, 'ADMIN_GRANT_INACTIVE']);
  }
});

test('team — promoting by role creates a revocable grant; demoting removes it; MAIN edits permissions', async () => {
  const main = await mkUser('ADMIN');
  await prisma.adminGrant.create({ data: { userId: main.id, tier: 'MAIN', status: 'ACTIVE', permissions: '[]' } });
  const user = await mkUser('CUSTOMER');
  assert.equal((await request(app, 'PATCH', `/api/admin/users/${user.id}`, { token: main.token, body: { role: 'ADMIN' } })).status, 200);
  assert.equal((await prisma.adminGrant.findUnique({ where: { userId: user.id } })).tier, 'DELEGATE');
  const edit = await request(app, 'PATCH', `/api/admin/grants/${user.id}`, { token: main.token, body: { permissions: ['orders.write'] } });
  assert.equal(edit.status, 200);
  assert.equal((await request(app, 'POST', '/api/admin/broadcast', { token: user.token, body: { title: 'x', body: 'y', audience: 'all' } })).status, 403);
  assert.equal((await request(app, 'PATCH', `/api/admin/users/${user.id}`, { token: main.token, body: { role: 'CUSTOMER' } })).status, 200);
  assert.equal((await prisma.adminGrant.findUnique({ where: { userId: user.id } })).status, 'REVOKED');
  assert.equal((await request(app, 'PATCH', `/api/admin/users/${user.id}`, { token: main.token, body: { role: 'VENDOR' } })).body.error, 'NO_VENDOR_RECORD');
});

test('suspended store — its products leave product page, related, home, collections and cart', async () => {
  const admin = await mkUser('ADMIN');
  const vendor = await mkVendor();
  const customer = await mkUser('CUSTOMER');
  const p = await mkProduct(vendor.vendor.id, { compareAtPriceCents: 20000 });
  const other = await mkProduct(null);
  await prisma.category.create({ data: { name: 'Fashion', slug: 'fashion' } });
  await prisma.collection.create({ data: { name: 'C', slug: 'c', category: 'Fashion', mode: 'RULE', rule: '{}' } });
  await prisma.collection.create({ data: { name: 'M', slug: 'm', category: 'Fashion', mode: 'MANUAL', productIds: JSON.stringify([p.id]) } });
  const everywhere = async () => {
    const [pdp, related, home, c, m] = await Promise.all([
      request(app, 'GET', `/api/products/${p.id}`), request(app, 'GET', `/api/products/${other.id}/related`),
      request(app, 'GET', '/api/home'), request(app, 'GET', '/api/collections/c'), request(app, 'GET', '/api/collections/m'),
    ]);
    return [pdp.status === 200, ...[related, home, c].map((r) => JSON.stringify(r.body).includes(p.id)),
      (m.body.collection.products || []).some((x) => x.id === p.id)];
  };
  assert.deepEqual(await everywhere(), [true, true, true, true, true]);
  await request(app, 'PATCH', `/api/vendors/${vendor.vendor.id}/status`, { token: admin.token, body: { status: 'SUSPENDED', reason: 'Fake goods' } });
  assert.deepEqual(await everywhere(), [false, false, false, false, false]);
  const add = await request(app, 'POST', '/api/cart', { token: customer.token, body: { productId: p.id, quantity: 1 } });
  assert.equal(add.body.error, 'PRODUCT_NOT_AVAILABLE');
});

test('approval — sales made while a request waits are not undone; admin edits survive', async () => {
  const admin = await mkUser('ADMIN');
  const vendor = await mkVendor();
  const p = await mkProduct(vendor.vendor.id, { stock: 10 });
  // The partner form posts the whole product; only the description changed.
  const r = await request(app, 'PATCH', `/api/products/${p.id}`, {
    token: vendor.token,
    body: { name: p.name, description: 'better', priceCents: 10000, stock: 10, category: 'Fashion', status: 'LIVE', variants: [], imageUrls: [] },
  });
  assert.equal(r.status, 202);
  assert.deepEqual([r.body.change.proposedStock, r.body.change.proposedPriceCents, r.body.change.proposedDescription], [null, null, 'better']);
  const restock = await request(app, 'PATCH', `/api/products/vendor/${p.id}/stock`, { token: vendor.token, body: { stock: 15 } });
  await prisma.product.update({ where: { id: p.id }, data: { stock: 4, priceCents: 9000 } }); // 6 sold, admin cut the price
  for (const id of [r.body.change.id, restock.body.change.id]) {
    assert.equal((await request(app, 'POST', `/api/product-changes/${id}/approve`, { token: admin.token, body: {} })).status, 200);
  }
  const live = await prisma.product.findUnique({ where: { id: p.id } });
  assert.deepEqual([live.stock, live.priceCents, live.description], [9, 9000, 'better']); // 4 + 5 restocked
});

test('approval — variant stock is applied as a difference too', async () => {
  const admin = await mkUser('ADMIN');
  const vendor = await mkVendor();
  const p = await mkProduct(vendor.vendor.id, { stock: 10 });
  const v = await prisma.productVariant.create({ data: { productId: p.id, color: 'Blue', size: 'M', stock: 10 } });
  const r = await request(app, 'PATCH', `/api/products/${p.id}`, {
    token: vendor.token, body: { variants: [{ id: v.id, color: 'Blue', size: 'M', stock: 12, priceCents: 11000 }] },
  });
  await prisma.productVariant.update({ where: { id: v.id }, data: { stock: 3 } });
  await request(app, 'POST', `/api/product-changes/${r.body.change.id}/approve`, { token: admin.token, body: {} });
  const row = await prisma.productVariant.findUnique({ where: { id: v.id } });
  assert.deepEqual([row.stock, row.priceCents, (await prisma.product.findUnique({ where: { id: p.id } })).stock], [5, 11000, 5]);
});

test('deals — a partner can end a deal; a price above the old price ends it too', async () => {
  const admin = await mkUser('ADMIN');
  const vendor = await mkVendor();
  const p = await mkProduct(vendor.vendor.id, { compareAtPriceCents: 15000 });
  const r = await request(app, 'PATCH', `/api/products/${p.id}`, { token: vendor.token, body: { compareAtPriceCents: null } });
  assert.deepEqual(r.body.change.proposedClears, '["compareAtPriceCents"]');
  const list = await request(app, 'GET', '/api/product-changes', { token: admin.token });
  assert.equal(list.body.changes[0].product.priceCents, 10000); // reviewer sees current values
  await request(app, 'POST', `/api/product-changes/${r.body.change.id}/approve`, { token: admin.token, body: {} });
  assert.equal((await prisma.product.findUnique({ where: { id: p.id } })).compareAtPriceCents, null);

  const q = await mkProduct(null, { compareAtPriceCents: 15000 });
  await request(app, 'PATCH', `/api/products/${q.id}`, { token: admin.token, body: { priceCents: 16000 } });
  assert.equal((await prisma.product.findUnique({ where: { id: q.id } })).compareAtPriceCents, null);
});

test('platform rules — validation, audit, and partner catalogue limits on every route', async () => {
  const admin = await mkUser('ADMIN');
  const vendor = await mkVendor();
  assert.equal((await setRules(admin, { payoutHoldDays: -1 })).status, 400);
  assert.equal((await setRules(admin, { nope: 1 })).status, 400);
  assert.equal((await setRules(vendor, { payoutHoldDays: 0 })).status, 403);
  const ok = await setRules(admin, { partnerMaxProducts: 1, partnerMaxDiscountPercent: 50 });
  assert.equal(ok.body.rules.partnerMaxProducts, 1);
  assert.equal(await prisma.adminAuditLog.count({ where: { action: 'platform.rules' } }), 1);

  const p = await mkProduct(vendor.vendor.id);
  const body = { name: 'New', category: 'Fashion', priceCents: 5000 };
  assert.equal((await request(app, 'POST', '/api/products', { token: vendor.token, body })).body.error, 'PRODUCT_LIMIT_REACHED');
  assert.equal((await request(app, 'POST', '/api/product-changes', { token: vendor.token, body: { action: 'CREATE', ...body } })).body.error, 'PRODUCT_LIMIT_REACHED');
  assert.equal((await request(app, 'PATCH', `/api/products/${p.id}`, { token: vendor.token, body: { compareAtPriceCents: 90000 } })).body.error, 'DISCOUNT_TOO_HIGH');
  await setRules(admin, { partnerMaxPendingChanges: 1 });
  assert.equal((await request(app, 'PATCH', `/api/products/${p.id}`, { token: vendor.token, body: { description: 'a' } })).status, 202);
  assert.equal((await request(app, 'PATCH', `/api/products/vendor/${p.id}/stock`, { token: vendor.token, body: { stock: 3 } })).status, 429);
});

test('platform rules — partners can manage stock without approval when allowed', async () => {
  const admin = await mkUser('ADMIN');
  const vendor = await mkVendor();
  const p = await mkProduct(vendor.vendor.id, { stock: 8 });
  await setRules(admin, { partnerStockAutoApply: true });
  // Saw 10, wants 12; two were sold meanwhile.
  const r = await request(app, 'PATCH', `/api/products/vendor/${p.id}/stock`, { token: vendor.token, body: { stock: 12, fromStock: 10 } });
  assert.deepEqual([r.status, r.body.applied, r.body.product.stock], [200, true, 10]);
  const other = await mkVendor();
  assert.equal((await request(app, 'PATCH', `/api/products/vendor/${p.id}/stock`, { token: other.token, body: { stock: 0 } })).status, 403);
});

test('platform rules — master switches pause orders and partner applications', async () => {
  const admin = await mkUser('ADMIN');
  const customer = await mkUser('CUSTOMER');
  await setRules(admin, { acceptingOrders: false, acceptingPartnerApplications: false });
  const o = await request(app, 'POST', '/api/orders', { token: customer.token, body: { addressId: 'x', paymentMethod: 'COD' } });
  assert.deepEqual([o.status, o.body.error], [503, 'ORDERS_PAUSED']);
  const a = await request(app, 'POST', '/api/vendors/register', {
    body: { name: 'A', email: 'a@t.test', password: 'password1', businessName: 'B', phone: '70000000', acceptTerms: true },
  });
  assert.deepEqual([a.status, a.body.error], [403, 'APPLICATIONS_CLOSED']);
});

test('payouts — earnings are on hold for the configured days', async () => {
  const admin = await mkUser('ADMIN');
  const vendor = await mkVendor();
  const customer = await mkUser('CUSTOMER');
  const p = await mkProduct(vendor.vendor.id);
  const [oldOrder, newOrder] = [await mkOrder(customer, p), await mkOrder(customer, p)];
  const earn = (orderId, days) => prisma.vendorLedger.create({
    data: { vendorId: vendor.vendor.id, orderId, kind: 'EARNING', grossCents: 10000, commissionCents: 1000, amountCents: 9000, createdAt: new Date(Date.now() - days * 864e5) },
  });
  await earn(oldOrder.id, 10);
  await earn(newOrder.id, 1);
  const f = (await request(app, 'GET', '/api/vendor/finance', { token: vendor.token })).body;
  assert.deepEqual([f.balanceCents, f.availableCents, f.heldCents], [18000, 9000, 9000]);
  const ask = (amountCents) => request(app, 'POST', '/api/vendor/payouts', { token: vendor.token, body: { amountCents, method: 'Wave' } });
  assert.equal((await ask(12000)).body.error, 'FUNDS_ON_HOLD');
  assert.equal((await ask(9000)).status, 201);
  assert.equal((await ask(1000)).body.error, 'FUNDS_ON_HOLD'); // the held part cannot be drawn either
  await setRules(admin, { payoutHoldDays: 0 });
  assert.equal((await ask(9000)).status, 201);
});

test('partner self-delivery — blocked by the switch and by unpaid commission', async () => {
  const admin = await mkUser('ADMIN');
  const vendor = await mkVendor();
  const customer = await mkUser('CUSTOMER');
  const p = await mkProduct(vendor.vendor.id);
  const o = await mkOrder(customer, p);
  const ship = () => request(app, 'POST', `/api/orders/vendor/${o.id}/ship`, { token: vendor.token, body: { carrier: 'Other', trackingNumber: 'T1' } });
  await setRules(admin, { partnerSelfDelivery: false });
  assert.equal((await ship()).body.error, 'SELF_DELIVERY_DISABLED');
  await setRules(admin, { partnerSelfDelivery: true, partnerMaxDebtFcfa: 500 });
  await prisma.vendorLedger.create({ data: { vendorId: vendor.vendor.id, kind: 'ADJUSTMENT', amountCents: -900 } });
  assert.equal((await ship()).body.error, 'COMMISSION_DEBT_LIMIT');
  await setRules(admin, { partnerMaxDebtFcfa: 1000 });
  assert.equal((await ship()).status, 200);
});

test('orders — a cancel and a shipment at the same moment cannot both win', async () => {
  const vendor = await mkVendor();
  const customer = await mkUser('CUSTOMER');
  for (let i = 0; i < 8; i++) {
    const p = await mkProduct(vendor.vendor.id, { stock: 9 });
    const o = await mkOrder(customer, p, { status: 'PROCESSING' });
    const [ship, cancel] = await Promise.all([
      request(app, 'POST', `/api/orders/vendor/${o.id}/ship`, { token: vendor.token, body: { carrier: 'Other', trackingNumber: 'T' } }),
      request(app, 'POST', `/api/orders/${o.id}/cancel`, { token: customer.token, body: {} }),
    ]);
    const after = await prisma.order.findUnique({ where: { id: o.id } });
    const { stock } = await prisma.product.findUnique({ where: { id: p.id } });
    if (cancel.status === 200) assert.deepEqual([after.status, stock], ['CANCELLED', 10], `run ${i}: ship ${ship.status}`);
    else assert.deepEqual([after.status, stock], ['SHIPPED', 9], `run ${i}`);
  }
});

test('courier — admin cannot bypass the hand-over code; the code hash is never sent out', async () => {
  const admin = await mkUser('ADMIN');
  const driver = await mkUser('DRIVER', { phone: '70' });
  const customer = await mkUser('CUSTOMER');
  const o = await mkOrder(customer, await mkProduct(null));
  await request(app, 'POST', `/api/admin/orders/${o.id}/assign-driver`, { token: admin.token, body: { driverId: driver.id } });
  const d = await prisma.delivery.findUnique({ where: { orderId: o.id } });
  await request(app, 'POST', `/api/driver/deliveries/${d.id}/pickup`, { token: driver.token });
  assert.equal((await request(app, 'POST', `/api/orders/${o.id}/deliver`, { token: admin.token })).body.error, 'COURIER_MANAGED');
  for (const who of [admin, customer]) {
    const r = await request(app, 'GET', `/api/orders/${o.id}`, { token: who.token });
    assert.equal(r.status, 200);
    assert.ok(!('deliveryCodeHash' in r.body.order.delivery));
  }
});

test('courier — cash limit counts cash held and cash still to collect', async () => {
  const admin = await mkUser('ADMIN');
  const driver = await mkUser('DRIVER', { phone: '70' });
  const customer = await mkUser('CUSTOMER');
  await setRules(admin, { courierCashLimitFcfa: 15000 });
  const p = await mkProduct(null);
  const [a, b] = [await mkOrder(customer, p), await mkOrder(customer, p)];
  const assign = (o) => request(app, 'POST', `/api/admin/orders/${o.id}/assign-driver`, { token: admin.token, body: { driverId: driver.id } });
  assert.equal((await assign(a)).status, 200);
  assert.equal((await assign(a)).status, 200); // re-assigning the same job is not counted twice
  const r = await assign(b);
  assert.deepEqual([r.status, r.body.error, r.body.carryingCents], [409, 'COURIER_CASH_LIMIT', 10000]);
});

test('moving a product with orders to another store is refused (orders and money would follow)', async () => {
  const admin = await mkUser('ADMIN');
  const [v1, v2] = [await mkVendor(), await mkVendor()];
  const customer = await mkUser('CUSTOMER');
  const [sold, fresh] = [await mkProduct(v1.vendor.id), await mkProduct(v1.vendor.id)];
  await mkOrder(customer, sold);
  const r = await request(app, 'POST', '/api/admin/products/bulk', {
    token: admin.token, body: { action: 'assignVendor', ids: [sold.id, fresh.id], value: v2.vendor.id },
  });
  assert.equal(r.body.updated, 1);
  assert.deepEqual(r.body.skipped, [{ id: sold.id, reason: 'HAS_ORDERS' }]);
  assert.equal((await prisma.product.findUnique({ where: { id: sold.id } })).vendorId, v1.vendor.id);
});

test('admins are told about new partner applications and refund requests', async () => {
  const admin = await mkUser('ADMIN');
  const customer = await mkUser('CUSTOMER');
  await request(app, 'POST', '/api/vendors/register', {
    body: { name: 'A', email: 'a@t.test', password: 'password1', businessName: 'Chez Awa', phone: '70000000', acceptTerms: true },
  });
  const o = await mkOrder(customer, await mkProduct(null), { status: 'DELIVERED' });
  await request(app, 'POST', '/api/refunds', { token: customer.token, body: { orderId: o.id, reason: 'broken' } });
  const kinds = (await prisma.notification.findMany({ where: { userId: admin.id } })).map((x) => x.kind).sort();
  assert.deepEqual(kinds, ['refund_requested', 'vendor_applied']);
});

test('rate limits — reading and refreshing are never limited in production; sign-in still is', async () => {
  process.env.NODE_ENV = 'production';
  try {
    app = getApp();
    const customer = await mkUser('CUSTOMER');
    for (let i = 0; i < 40; i++) {
      assert.equal((await request(app, 'GET', '/api/auth/me', { token: customer.token })).status, 200, `me ${i}`);
      assert.equal((await request(app, 'GET', '/api/orders', { token: customer.token })).status, 200, `orders ${i}`);
    }
    let limited = false;
    for (let i = 0; i < 105 && !limited; i++) {
      limited = (await request(app, 'POST', '/api/auth/login', { body: { email: `x${i}@t.test`, password: 'password1' } })).status === 429;
    }
    assert.ok(limited);
  } finally { process.env.NODE_ENV = 'test'; }
});

test('search — PostgreSQL searches ignore upper/lower case', () => {
  const { containsText } = require('../src/prisma');
  const before = process.env.DATABASE_URL;
  assert.deepEqual(containsText('bazin'), { contains: 'bazin' });
  process.env.DATABASE_URL = 'postgres://x/y';
  try { assert.deepEqual(containsText('bazin'), { contains: 'bazin', mode: 'insensitive' }); } finally { process.env.DATABASE_URL = before; }
});

test('partner delete request — approving works for a never-sold product and refreshes open apps', async () => {
  const admin = await mkUser('ADMIN');
  const vendor = await mkVendor();
  const p = await mkProduct(vendor.vendor.id);
  const edit = await request(app, 'PATCH', `/api/products/${p.id}`, { token: vendor.token, body: { description: 'late edit' } });
  const del = await request(app, 'DELETE', `/api/products/${p.id}`, { token: vendor.token });
  const frames = [];
  const { registerCatalog, unregisterCatalog } = require('../src/lib/notifications');
  const fake = { write: (x) => frames.push(x) };
  registerCatalog('t', fake);
  const r = await request(app, 'POST', `/api/product-changes/${del.body.change.id}/approve`, { token: admin.token, body: {} });
  unregisterCatalog('t', fake);
  assert.equal(r.status, 200);
  assert.equal(await prisma.product.count({ where: { id: p.id } }), 0);
  assert.ok(frames.some((x) => x.includes('product_deleted') && x.includes(p.id)));
  const late = await request(app, 'POST', `/api/product-changes/${edit.body.change.id}/approve`, { token: admin.token, body: {} });
  assert.deepEqual([late.status, late.body.error], [404, 'PRODUCT_GONE']);
});

test('live updates — visitors without an account get catalogue changes, never draft details', async () => {
  const http = require('http');
  const { pushProductFrame } = require('../src/lib/notifications');
  const server = app.listen(0);
  try {
    const text = await new Promise((resolve, reject) => {
      const req = http.get({ port: server.address().port, path: '/api/events/public' }, (res) => {
        let buf = '';
        res.on('data', (d) => {
          buf += d;
          if (buf.includes('hello') && !buf.includes('product_updated')) {
            pushProductFrame('product_updated', { id: 'p1', name: 'SecretLaunch', priceCents: 777, category: 'C', status: 'DRAFT' });
            pushProductFrame('product_updated', { id: 'p2', name: 'Visible', priceCents: 5, category: 'C', status: 'LIVE' });
          }
          if (buf.includes('Visible')) { req.destroy(); resolve(buf); }
        });
      });
      req.on('error', (e) => { if (e.code !== 'ECONNRESET') reject(e); });
    });
    assert.ok(text.includes('p1'));
    assert.ok(!text.includes('SecretLaunch') && !text.includes('777'));
  } finally { server.close(); server.closeAllConnections?.(); }
});
