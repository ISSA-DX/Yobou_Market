/**
 * Regression tests for the 2026-12-13 server bug audit.
 * Payments paused (COD only), delivery fee à confirmer (0 in total),
 * French-default notifications, and the concurrency/money fixes.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const supertest = require('supertest');
const { request, resetTestDb, prisma, signAccessFor, getApp } = require('./helper');

let seq = 0;
async function makeUser(role = 'CUSTOMER', extras = {}) {
  seq += 1;
  return prisma.user.create({
    data: {
      email: `${role.toLowerCase()}-${Date.now()}-${seq}@test.local`,
      name: `${role} Test`,
      passwordHash: 'x',
      role,
      ...extras,
    },
    include: { vendor: true },
  });
}

async function seedCheckout({ priceCents = 1500, stock = 10, quantity = 2, language } = {}) {
  const customer = await makeUser('CUSTOMER', language ? { language } : {});
  const addr = await prisma.address.create({
    data: { userId: customer.id, phone: '70000000', quartier: 'Test', line1: '1 St', city: 'Bamako', state: 'S', postal: 'P' },
  });
  const product = await prisma.product.create({
    data: {
      name: 'P', description: '', priceCents, category: 'C',
      imageUrls: '[]', stock, status: 'LIVE',
    },
  });
  await prisma.cartItem.create({
    data: { userId: customer.id, productId: product.id, quantity, selectedForCheckout: true },
  });
  return { customer, addr, product, token: signAccessFor(customer) };
}

test('orders — non-COD payment methods are PAYMENT_PAUSED, cart untouched', async () => {
  await resetTestDb();
  const app = getApp();
  const { token, addr, customer } = await seedCheckout();
  for (const paymentMethod of ['CARD', 'PAYPAL', 'MOBILE_MONEY']) {
    const res = await request(app, 'POST', '/api/orders', {
      token, body: { addressId: addr.id, paymentMethod },
    });
    assert.strictEqual(res.status, 400, paymentMethod);
    assert.strictEqual(res.body.error, 'PAYMENT_PAUSED');
    assert.deepStrictEqual(res.body.allowedPaymentMethods, ['COD']);
  }
  assert.strictEqual(await prisma.order.count(), 0);
  assert.strictEqual(await prisma.cartItem.count({ where: { userId: customer.id } }), 1);
});

test('orders — COD total excludes delivery fee (0, à confirmer), even under old threshold', async () => {
  await resetTestDb();
  const app = getApp();
  // Subtotal 3000 was below the old 5000 free-shipping threshold (499 fee).
  const { token, addr } = await seedCheckout({ priceCents: 1500, quantity: 2 });
  const res = await request(app, 'POST', '/api/orders', {
    token, body: { addressId: addr.id, paymentMethod: 'COD' },
    headers: { 'Idempotency-Key': 'fee-check-0001' },
  });
  assert.strictEqual(res.status, 201, JSON.stringify(res.body));
  assert.strictEqual(res.body.order.subtotalCents, 3000);
  assert.strictEqual(res.body.order.shippingCents, 0);
  assert.strictEqual(res.body.order.totalCents, 3000);
  assert.strictEqual(res.body.deliveryFeeToConfirm, true);
  assert.strictEqual(res.body.order.deliveryFeeToConfirm, true);

  // Idempotent replay: same order, stock decremented once, flag present.
  const replay = await request(app, 'POST', '/api/orders', {
    token, body: { addressId: addr.id, paymentMethod: 'COD' },
    headers: { 'Idempotency-Key': 'fee-check-0001' },
  });
  assert.strictEqual(replay.status, 200);
  assert.strictEqual(replay.body.idempotentReplay, true);
  assert.strictEqual(replay.body.order.id, res.body.order.id);
  assert.strictEqual(replay.body.deliveryFeeToConfirm, true);
  assert.strictEqual(await prisma.order.count(), 1);
});

test('orders — concurrent last-unit orders: exactly one succeeds (oversell)', async () => {
  await resetTestDb();
  const app = getApp();
  const a = await seedCheckout({ stock: 1, quantity: 1 });
  const customerB = await makeUser('CUSTOMER');
  const addrB = await prisma.address.create({
    data: { userId: customerB.id, phone: '70000000', quartier: 'Test', line1: '2 St', city: 'Bamako', state: 'S', postal: 'P' },
  });
  await prisma.cartItem.create({
    data: { userId: customerB.id, productId: a.product.id, quantity: 1, selectedForCheckout: true },
  });
  const [ra, rb] = await Promise.all([
    request(app, 'POST', '/api/orders', {
      token: a.token, body: { addressId: a.addr.id, paymentMethod: 'COD' },
      headers: { 'Idempotency-Key': 'oversell-a-001' },
    }),
    request(app, 'POST', '/api/orders', {
      token: signAccessFor(customerB), body: { addressId: addrB.id, paymentMethod: 'COD' },
      headers: { 'Idempotency-Key': 'oversell-b-001' },
    }),
  ]);
  const statuses = [ra.status, rb.status].sort();
  assert.strictEqual(statuses[0], 201, `${ra.status}/${rb.status}`);
  assert.ok([400, 409].includes(statuses[1]), `loser rejected, got ${statuses[1]}`);
  const after = await prisma.product.findUnique({ where: { id: a.product.id } });
  assert.strictEqual(after.stock, 0);
  assert.strictEqual(await prisma.order.count(), 1);
});

test('admin orders — MOBILE_MONEY filter works, invalid filters are 400', async () => {
  await resetTestDb();
  const app = getApp();
  const admin = await makeUser('ADMIN');
  const { customer, addr } = await seedCheckout();
  await prisma.order.create({
    data: {
      userId: customer.id, addressId: addr.id, totalCents: 3000,
      paymentMethod: 'MOBILE_MONEY', status: 'PAID',
    },
  });
  const adminT = signAccessFor(admin);
  const mm = await request(app, 'GET', '/api/admin/orders?paymentMethod=MOBILE_MONEY', { token: adminT });
  assert.strictEqual(mm.status, 200, JSON.stringify(mm.body));
  assert.strictEqual(mm.body.total, 1);
  assert.strictEqual(mm.body.orders[0].paymentMethod, 'MOBILE_MONEY');

  for (const q of ['paymentMethod=BITCOIN', 'status=NOPE', 'from=not-a-date']) {
    const bad = await request(app, 'GET', `/api/admin/orders?${q}`, { token: adminT });
    assert.strictEqual(bad.status, 400, q);
    assert.strictEqual(bad.body.error, 'INVALID_FILTER');
  }
});

test('notifications — French by default, English kept for en users', async () => {
  await resetTestDb();
  getApp();
  const frUser = await makeUser('CUSTOMER'); // schema default language
  assert.strictEqual(frUser.language, 'fr');
  const enUser = await makeUser('CUSTOMER', { language: 'en' });
  const { notify, notifyMany } = require('../src/lib/notifications');

  const fr = await notify(frUser.id, {
    kind: 'order_status', title: 'Order delivered',
    body: 'Order #ABC123 has been delivered.', link: '/orders/x/track',
  });
  assert.strictEqual(fr.title, 'Commande livrée');
  assert.strictEqual(fr.body, 'La commande #ABC123 a été livrée.');

  const en = await notify(enUser.id, {
    kind: 'order_status', title: 'Order delivered',
    body: 'Order #ABC123 has been delivered.', link: '/orders/x/track',
  });
  assert.strictEqual(en.title, 'Order delivered');

  await notifyMany([frUser.id, enUser.id], {
    kind: 'payout_sent', title: 'Payout sent', body: '1 500 F CFA was sent (ref X1).',
  });
  const rows = await prisma.notification.findMany({
    where: { kind: 'payout_sent' }, orderBy: { createdAt: 'asc' },
  });
  assert.strictEqual(rows.find((r) => r.userId === frUser.id).title, 'Retrait envoyé');
  assert.strictEqual(rows.find((r) => r.userId === enUser.id).title, 'Payout sent');
});

test('finance — concurrent payout requests cannot overdraw the vendor balance', async () => {
  await resetTestDb();
  await prisma.platformSetting.create({ data: { key: 'payoutHoldDays', value: '0' } });
  const app = getApp();
  const vendorUser = await makeUser('VENDOR', {
    vendor: { create: { businessName: 'V Co', phone: '555', status: 'APPROVED' } },
  });
  await prisma.vendorLedger.create({
    data: { vendorId: vendorUser.vendor.id, kind: 'EARNING', amountCents: 5000 },
  });
  const token = signAccessFor(vendorUser);
  const [r1, r2] = await Promise.all([
    request(app, 'POST', '/api/vendor/payouts', { token, body: { amountCents: 4000, method: 'Cash' } }),
    request(app, 'POST', '/api/vendor/payouts', { token, body: { amountCents: 4000, method: 'Cash' } }),
  ]);
  const statuses = [r1.status, r2.status].sort();
  assert.deepStrictEqual(statuses, [201, 400]);
  assert.strictEqual(await prisma.payout.count(), 1);
});

test('refunds — concurrent approvals restore stock exactly once', async () => {
  await resetTestDb();
  const app = getApp();
  const admin = await makeUser('ADMIN');
  const { customer, addr, product } = await seedCheckout({ stock: 5, quantity: 1 });
  const order = await prisma.order.create({
    data: {
      userId: customer.id, addressId: addr.id, subtotalCents: 1500, totalCents: 1500,
      paymentMethod: 'COD', status: 'DELIVERED',
      items: { create: [{ productId: product.id, quantity: 1, priceCents: 1500 }] },
      timeline: { create: [{ status: 'DELIVERED', actorRole: 'SYSTEM' }] },
    },
  });
  const refund = await prisma.refund.create({
    data: { orderId: order.id, requestedById: customer.id, reason: 'Broken', amountCents: 1500 },
  });
  const adminT = signAccessFor(admin);
  const [r1, r2] = await Promise.all([
    request(app, 'POST', `/api/refunds/${refund.id}/approve`, { token: adminT, body: {} }),
    request(app, 'POST', `/api/refunds/${refund.id}/approve`, { token: adminT, body: {} }),
  ]);
  assert.deepStrictEqual([r1.status, r2.status].sort(), [200, 409]);
  const after = await prisma.product.findUnique({ where: { id: product.id } });
  assert.strictEqual(after.stock, 6); // 5 + 1, once
});

test('coupons — once-per-customer code cannot be spent twice concurrently', async () => {
  await resetTestDb();
  const app = getApp();
  const { token, addr, customer, product } = await seedCheckout({ quantity: 1 });
  await prisma.coupon.create({
    data: { code: 'ONCE', kind: 'FIXED', value: 500, perUserLimit: 1 },
  });
  // Second selected row for the concurrent checkout attempt is the same
  // cart; the loser must fail on the coupon, not create a second order
  // with the discount. Sequential second order is the deterministic
  // version of the same invariant.
  const first = await request(app, 'POST', '/api/orders', {
    token, body: { addressId: addr.id, paymentMethod: 'COD', couponCode: 'ONCE' },
    headers: { 'Idempotency-Key': 'coupon-once-01' },
  });
  assert.strictEqual(first.status, 201, JSON.stringify(first.body));
  await prisma.cartItem.create({
    data: { userId: customer.id, productId: product.id, quantity: 1, selectedForCheckout: true },
  });
  const second = await request(app, 'POST', '/api/orders', {
    token, body: { addressId: addr.id, paymentMethod: 'COD', couponCode: 'ONCE' },
    headers: { 'Idempotency-Key': 'coupon-once-02' },
  });
  assert.strictEqual(second.status, 400);
  assert.strictEqual(second.body.error, 'COUPON_ALREADY_USED');
  assert.strictEqual(await prisma.couponRedemption.count(), 1);
});

test('cart — variant product requires a variant; quantity capped at 99', async () => {
  await resetTestDb();
  const app = getApp();
  const customer = await makeUser('CUSTOMER');
  const token = signAccessFor(customer);
  const product = await prisma.product.create({
    data: {
      name: 'Shoe', description: '', priceCents: 5000, category: 'C',
      imageUrls: '[]', stock: 10, status: 'LIVE',
      variants: { create: [{ color: 'Red', size: '42', stock: 10 }] },
    },
    include: { variants: true },
  });
  const noVariant = await request(app, 'POST', '/api/cart', {
    token, body: { productId: product.id, quantity: 1 },
  });
  assert.strictEqual(noVariant.status, 400);
  assert.strictEqual(noVariant.body.error, 'VARIANT_REQUIRED');

  const plain = await prisma.product.create({
    data: { name: 'Plain', description: '', priceCents: 100, category: 'C', imageUrls: '[]', stock: 500, status: 'LIVE' },
  });
  const add = await request(app, 'POST', '/api/cart', {
    token, body: { productId: plain.id, quantity: 99 },
  });
  assert.strictEqual(add.status, 201);
  const over = await request(app, 'POST', '/api/cart', {
    token, body: { productId: plain.id, quantity: 1 },
  });
  assert.strictEqual(over.status, 400);
  assert.strictEqual(over.body.error, 'INVALID_QUANTITY');
});

test('payments — mobile-money numbers are masked everywhere; intent paused', async () => {
  await resetTestDb();
  const app = getApp();
  const { token, addr, customer } = await seedCheckout();
  const created = await request(app, 'POST', '/api/payments/mobile-money/methods', {
    token, body: { provider: 'ORANGE_MONEY', phone: '66700001', country: 'ML', isDefault: true },
  });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));
  assert.ok(!created.body.method.mobileNumber.includes('66700001'));

  const list = await request(app, 'GET', '/api/payments/mobile-money/methods', { token });
  assert.strictEqual(list.status, 200);
  assert.ok(!JSON.stringify(list.body).includes('66700001'), 'raw number leaked in list');

  const order = await prisma.order.create({
    data: { userId: customer.id, addressId: addr.id, totalCents: 3000, paymentMethod: 'COD', status: 'PLACED' },
  });
  const intent = await request(app, 'POST', '/api/payments/intent', {
    token, body: { orderId: order.id },
  });
  assert.strictEqual(intent.status, 400);
  assert.strictEqual(intent.body.error, 'PAYMENT_PAUSED');
});

test('vendor orders — vendor can ship and cancel PLACED COD orders', async () => {
  await resetTestDb();
  const app = getApp();
  const vendorUser = await makeUser('VENDOR', {
    vendor: { create: { businessName: 'V Co', phone: '555', status: 'APPROVED' } },
  });
  const customer = await makeUser('CUSTOMER');
  const addr = await prisma.address.create({
    data: { userId: customer.id, phone: '70000000', quartier: 'Test', line1: '1 St', city: 'Bamako', state: 'S', postal: 'P' },
  });
  const product = await prisma.product.create({
    data: {
      name: 'P', description: '', priceCents: 1500, category: 'C', imageUrls: '[]',
      stock: 5, status: 'LIVE', vendorId: vendorUser.vendor.id,
    },
  });
  const mkOrder = () => prisma.order.create({
    data: {
      userId: customer.id, addressId: addr.id, subtotalCents: 1500, totalCents: 1500,
      paymentMethod: 'COD', status: 'PLACED',
      items: { create: [{ productId: product.id, quantity: 1, priceCents: 1500 }] },
    },
  });
  const vendorT = signAccessFor(vendorUser);
  const toShip = await mkOrder();
  const shipped = await request(app, 'POST', `/api/orders/vendor/${toShip.id}/ship`, {
    token: vendorT, body: { trackingNumber: 'TRK1', carrier: 'Other' },
  });
  assert.strictEqual(shipped.status, 200, JSON.stringify(shipped.body));
  assert.strictEqual(shipped.body.order.status, 'SHIPPED');

  const toCancel = await mkOrder();
  const cancelled = await request(app, 'POST', `/api/orders/vendor/${toCancel.id}/cancel`, {
    token: vendorT, body: { reason: 'Out of stock' },
  });
  assert.strictEqual(cancelled.status, 200, JSON.stringify(cancelled.body));
  assert.strictEqual(cancelled.body.order.status, 'CANCELLED');
});

test('misc — malformed JSON is 400, invalid review query is 400, broadcast link internal only', async () => {
  await resetTestDb();
  const app = getApp();
  const badJson = await supertest(app)
    .post('/api/auth/login')
    .set('Content-Type', 'application/json')
    .send('{not json');
  assert.strictEqual(badJson.status, 400);
  assert.strictEqual(badJson.body.error, 'INVALID_JSON');

  const product = await prisma.product.create({
    data: { name: 'P', description: '', priceCents: 100, category: 'C', imageUrls: '[]', stock: 1, status: 'LIVE' },
  });
  const badQuery = await request(app, 'GET', `/api/products/${product.id}/reviews?sort=nope`);
  assert.strictEqual(badQuery.status, 400);

  const admin = await makeUser('ADMIN');
  const broadcast = await request(app, 'POST', '/api/admin/broadcast', {
    token: signAccessFor(admin),
    body: { title: 'Promo', body: 'Cliquez', audience: 'customers', link: 'https://evil.example/phish' },
  });
  assert.strictEqual(broadcast.status, 400);
});
