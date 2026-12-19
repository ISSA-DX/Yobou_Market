'use strict';
/**
 * Stage-2 hardening tests (12 Dec 2026):
 *  - upload magic-byte validation / SVG rejection / WebP re-encode
 *  - order-creation idempotency (flaky-network replay)
 *  - oversell race (concurrent last-unit orders)
 *  - customer self-cancel with stock restoration
 *
 * Follows the existing suite conventions (tests/helper.js, node:test,
 * supertest via request(), direct prisma seeding).
 */
const { test } = require('node:test');
const assert = require('node:assert');
const supertest = require('supertest');
const { request, resetTestDb, prisma, signAccessFor, getApp } = require('./helper');
const { sniffImageType } = require('../src/lib/imageUpload');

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

// 1x1 transparent PNG (valid: IDAT CRC + zlib Adler check pass; the
// previous fixture's IDAT was corrupt, so sharp rightly rejected it).
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);
const SVG_WITH_SCRIPT = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
  'utf8',
);

test('sniffImageType — magic bytes only, SVG/HTML rejected', () => {
  assert.strictEqual(sniffImageType(PNG_1X1), 'png');
  assert.strictEqual(sniffImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), 'jpeg');
  assert.strictEqual(
    sniffImageType(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')])),
    'webp',
  );
  assert.strictEqual(sniffImageType(SVG_WITH_SCRIPT), null);
  assert.strictEqual(sniffImageType(Buffer.from('<html><script>alert(1)</script></html>')), null);
  assert.strictEqual(sniffImageType(Buffer.alloc(0)), null);
});

test('upload — SVG with script is rejected even with image mimetype', async () => {
  await resetTestDb();
  const app = getApp();
  const admin = await makeUser('ADMIN');
  const res = await supertest(app)
    .post('/api/products/upload')
    .set('Authorization', `Bearer ${signAccessFor(admin)}`)
    .attach('image', SVG_WITH_SCRIPT, { filename: 'evil.svg', contentType: 'image/svg+xml' });
  assert.strictEqual(res.status, 400, JSON.stringify(res.body));
  assert.strictEqual(res.body.error, 'INVALID_IMAGE');
});

test('upload — SVG renamed to .jpg is still rejected (bytes decide)', async () => {
  await resetTestDb();
  const app = getApp();
  const admin = await makeUser('ADMIN');
  const res = await supertest(app)
    .post('/api/products/upload')
    .set('Authorization', `Bearer ${signAccessFor(admin)}`)
    .attach('image', SVG_WITH_SCRIPT, { filename: 'photo.jpg', contentType: 'image/jpeg' });
  assert.strictEqual(res.status, 400, JSON.stringify(res.body));
  assert.strictEqual(res.body.error, 'INVALID_IMAGE');
});

test('upload — real PNG is re-encoded to WebP with thumbnail + safe headers', async () => {
  await resetTestDb();
  const app = getApp();
  const admin = await makeUser('ADMIN');
  const res = await supertest(app)
    .post('/api/products/upload')
    .set('Authorization', `Bearer ${signAccessFor(admin)}`)
    .attach('image', PNG_1X1, { filename: 'photo.png', contentType: 'image/png' });
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  assert.match(res.body.url, /\.webp$/);
  assert.match(res.body.thumbUrl, /-thumb\.webp$/);

  const file = res.body.url.split('/uploads/')[1];
  const served = await supertest(app).get(`/uploads/${file}`);
  assert.strictEqual(served.status, 200);
  assert.strictEqual(served.headers['x-content-type-options'], 'nosniff');
  assert.match(String(served.headers['content-security-policy'] || ''), /sandbox/);
  assert.match(String(served.headers['content-type'] || ''), /image\/webp/);
});

test('upload — oversized file is a clean 413', async () => {
  await resetTestDb();
  const app = getApp();
  const admin = await makeUser('ADMIN');
  const big = Buffer.concat([PNG_1X1, Buffer.alloc(6 * 1024 * 1024)]);
  const res = await supertest(app)
    .post('/api/products/upload')
    .set('Authorization', `Bearer ${signAccessFor(admin)}`)
    .attach('image', big, { filename: 'big.png', contentType: 'image/png' });
  assert.strictEqual(res.status, 413, JSON.stringify(res.body));
  assert.strictEqual(res.body.error, 'FILE_TOO_LARGE');
});

// --- Order integrity -------------------------------------------------------

async function seedCustomerWithCart({ stock = 5, quantity = 1 } = {}) {
  const customer = await makeUser('CUSTOMER');
  const addr = await prisma.address.create({
    data: { userId: customer.id, phone: '70000000', quartier: 'Test', line1: '1 St', city: 'Bamako', state: 'S', postal: 'P' },
  });
  const product = await prisma.product.create({
    data: {
      name: 'P', description: '', priceCents: 1000, category: 'C',
      imageUrls: '[]', stock, status: 'LIVE',
    },
  });
  await prisma.cartItem.create({
    data: { userId: customer.id, productId: product.id, quantity, selectedForCheckout: true },
  });
  return { customer, addr, product };
}

test('orders — idempotent replay returns original order, stock decremented once', async () => {
  await resetTestDb();
  const app = getApp();
  const { customer, addr, product } = await seedCustomerWithCart({ stock: 5, quantity: 2 });
  const token = signAccessFor(customer);
  const headers = { 'Idempotency-Key': 'checkout-attempt-0001' };
  const body = { addressId: addr.id, paymentMethod: 'COD' };

  const first = await request(app, 'POST', '/api/orders', { token, body, headers });
  assert.strictEqual(first.status, 201, JSON.stringify(first.body));

  // Retry after a simulated network timeout: cart is already consumed,
  // but the replay must return the original order, not CART_EMPTY.
  const replay = await request(app, 'POST', '/api/orders', { token, body, headers });
  assert.strictEqual(replay.status, 200, JSON.stringify(replay.body));
  assert.strictEqual(replay.body.idempotentReplay, true);
  assert.strictEqual(replay.body.order.id, first.body.order.id);

  const after = await prisma.product.findUnique({ where: { id: product.id } });
  assert.strictEqual(after.stock, 3, 'stock decremented exactly once (5 - 2)');
  assert.strictEqual(await prisma.order.count(), 1);
});

test('orders — concurrent last-unit orders: exactly one succeeds, stock never negative', async () => {
  await resetTestDb();
  const app = getApp();
  const a = await seedCustomerWithCart({ stock: 1, quantity: 1 });
  // Second customer, same product, own cart + address.
  const customerB = await makeUser('CUSTOMER');
  const addrB = await prisma.address.create({
    data: { userId: customerB.id, phone: '70000000', quartier: 'Test', line1: '2 St', city: 'Bamako', state: 'S', postal: 'P' },
  });
  await prisma.cartItem.create({
    data: { userId: customerB.id, productId: a.product.id, quantity: 1, selectedForCheckout: true },
  });

  const [ra, rb] = await Promise.all([
    request(app, 'POST', '/api/orders', {
      token: signAccessFor(a.customer),
      body: { addressId: a.addr.id, paymentMethod: 'COD' },
      headers: { 'Idempotency-Key': 'race-a-00000001' },
    }),
    request(app, 'POST', '/api/orders', {
      token: signAccessFor(customerB),
      body: { addressId: addrB.id, paymentMethod: 'COD' },
      headers: { 'Idempotency-Key': 'race-b-00000001' },
    }),
  ]);

  const statuses = [ra.status, rb.status].sort();
  assert.strictEqual(statuses[0], 201, `one order must succeed: ${ra.status}/${rb.status}`);
  assert.ok([400, 409].includes(statuses[1]), `loser must be rejected, got ${statuses[1]}`);
  const after = await prisma.product.findUnique({ where: { id: a.product.id } });
  assert.strictEqual(after.stock, 0, 'stock ends at exactly 0');
  assert.strictEqual(await prisma.order.count(), 1);
});

test('orders — customer cancels own PLACED order, stock restored', async () => {
  await resetTestDb();
  const app = getApp();
  const { customer, addr, product } = await seedCustomerWithCart({ stock: 5, quantity: 2 });
  const token = signAccessFor(customer);

  const placed = await request(app, 'POST', '/api/orders', {
    token,
    body: { addressId: addr.id, paymentMethod: 'COD' },
    headers: { 'Idempotency-Key': 'cancel-me-000001' },
  });
  assert.strictEqual(placed.status, 201, JSON.stringify(placed.body));

  const cancelled = await request(app, 'POST', `/api/orders/${placed.body.order.id}/cancel`, {
    token,
    body: { reason: 'Changed my mind' },
  });
  assert.strictEqual(cancelled.status, 200, JSON.stringify(cancelled.body));
  assert.strictEqual(cancelled.body.order.status, 'CANCELLED');

  const after = await prisma.product.findUnique({ where: { id: product.id } });
  assert.strictEqual(after.stock, 5, 'stock fully restored');
});

test('orders — customer cannot cancel SHIPPED or another customer order', async () => {
  await resetTestDb();
  const app = getApp();
  const { customer, addr, product } = await seedCustomerWithCart({ stock: 5, quantity: 1 });
  const stranger = await makeUser('CUSTOMER');

  const shipped = await prisma.order.create({
    data: {
      userId: customer.id, addressId: addr.id, totalCents: 1000,
      paymentMethod: 'COD', status: 'SHIPPED',
      items: { create: [{ productId: product.id, quantity: 1, priceCents: 1000 }] },
      timeline: { create: [{ status: 'PLACED', actorRole: 'SYSTEM' }] },
    },
  });

  const ownShipped = await request(app, 'POST', `/api/orders/${shipped.id}/cancel`, {
    token: signAccessFor(customer), body: {},
  });
  assert.strictEqual(ownShipped.status, 409, JSON.stringify(ownShipped.body));
  assert.strictEqual(ownShipped.body.error, 'ORDER_NOT_CANCELLABLE');

  const others = await request(app, 'POST', `/api/orders/${shipped.id}/cancel`, {
    token: signAccessFor(stranger), body: {},
  });
  assert.strictEqual(others.status, 403, JSON.stringify(others.body));
});
