'use strict';
/**
 * stage3-dispatch.test.js — courier dispatch + device tokens + push
 * payload (stage-3b). FCM sending is env-gated off in tests: we assert
 * the disabled status + payload shape, never a network call.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const bcrypt = require('bcryptjs');
const { request, resetTestDb, prisma, signAccessFor, getApp } = require('./helper');

let seq = 0;
async function makeUser(role) {
  seq += 1;
  return prisma.user.create({
    data: {
      email: `dispatch-${role.toLowerCase()}-${seq}@example.test`,
      name: `${role} ${seq}`,
      role,
      passwordHash: await bcrypt.hash('password123', 4),
    },
  });
}

async function seedOrder({ paymentMethod = 'COD', totalCents = 5499, status = 'PROCESSING' } = {}) {
  const customer = await makeUser('CUSTOMER');
  const vendorUser = await makeUser('VENDOR');
  const vendor = await prisma.vendor.create({
    data: { userId: vendorUser.id, businessName: 'Boutique Test', phone: '+22370000000', status: 'APPROVED' },
  });
  const product = await prisma.product.create({
    data: {
      vendorId: vendor.id, name: 'P', description: '', priceCents: 5000,
      category: 'C', imageUrls: '[]', stock: 10, status: 'LIVE',
    },
  });
  const address = await prisma.address.create({
    data: {
      userId: customer.id, line1: 'Rue 1', neighborhood: 'Hamdallaye',
      landmark: 'près de la pharmacie', phone: '+22370000000',
      city: 'Bamako', state: 'Bamako',
    },
  });
  const order = await prisma.order.create({
    data: {
      userId: customer.id, addressId: address.id, status,
      subtotalCents: 5000, shippingCents: 499, totalCents, paymentMethod,
      snapshotName: customer.name, snapshotLine1: 'Rue 1',
      snapshotNeighborhood: 'Hamdallaye', snapshotLandmark: 'près de la pharmacie',
      snapshotPhone: '+22370000000', snapshotCity: 'Bamako', snapshotState: 'Bamako',
      items: { create: { productId: product.id, quantity: 1, priceCents: 5000 } },
    },
  });
  return { customer, vendorUser, vendor, product, order };
}

test('devices — register, list without token, move between accounts, delete', async () => {
  await resetTestDb();
  const app = getApp();
  const a = await makeUser('DRIVER');
  const b = await makeUser('DRIVER');
  const tokenA = signAccessFor(a);
  const tokenB = signAccessFor(b);
  const deviceToken = 'fcm-token-0000000001';

  const created = await request(app, 'POST', '/api/devices', {
    token: tokenA, body: { token: deviceToken, platform: 'android', app: 'partner' },
  });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));
  assert.strictEqual(created.body.push.enabled, false, 'push stays disabled without FCM env');

  const list = await request(app, 'GET', '/api/devices', { token: tokenA });
  assert.strictEqual(list.body.devices.length, 1);
  assert.strictEqual(list.body.devices[0].token, undefined, 'token never echoed back');

  // Same phone, new account: token moves, old account gets nothing.
  const moved = await request(app, 'POST', '/api/devices', {
    token: tokenB, body: { token: deviceToken, platform: 'android', app: 'partner' },
  });
  assert.strictEqual(moved.status, 201);
  const listA = await request(app, 'GET', '/api/devices', { token: tokenA });
  assert.strictEqual(listA.body.devices.length, 0);
  assert.strictEqual(await prisma.deviceToken.count(), 1);

  const bad = await request(app, 'POST', '/api/devices', {
    token: tokenB, body: { token: 'short', platform: 'android' },
  });
  assert.strictEqual(bad.status, 400);

  const removed = await request(app, 'DELETE', '/api/devices', {
    token: tokenB, body: { token: deviceToken },
  });
  assert.strictEqual(removed.body.removed, 1);
  assert.strictEqual(await prisma.deviceToken.count(), 0);
});

test('dispatch — vendor requests, admin assigns COD delivery, driver accepts', async () => {
  await resetTestDb();
  const app = getApp();
  const { vendorUser, order } = await seedOrder();
  const admin = await makeUser('ADMIN');
  const driver = await makeUser('DRIVER');

  const reqRes = await request(app, 'POST', `/api/dispatch/orders/${order.id}/request-courier`, {
    token: signAccessFor(vendorUser), body: { note: 'Prêt au comptoir' },
  });
  assert.strictEqual(reqRes.status, 201, JSON.stringify(reqRes.body));
  assert.strictEqual(reqRes.body.request.status, 'PENDING');
  const requestId = reqRes.body.request.id;

  // Duplicate active request rejected; admin was notified in-app.
  const dup = await request(app, 'POST', `/api/dispatch/orders/${order.id}/request-courier`, {
    token: signAccessFor(vendorUser), body: {},
  });
  assert.strictEqual(dup.status, 409);
  assert.strictEqual(dup.body.error, 'REQUEST_ALREADY_ACTIVE');
  const adminNotes = await prisma.notification.count({
    where: { userId: admin.id, kind: 'courier_requested' },
  });
  assert.strictEqual(adminNotes, 1);

  // Board is admin-only.
  const boardDenied = await request(app, 'GET', '/api/dispatch/requests', {
    token: signAccessFor(vendorUser),
  });
  assert.strictEqual(boardDenied.status, 403);
  const board = await request(app, 'GET', '/api/dispatch/requests', { token: signAccessFor(admin) });
  assert.strictEqual(board.body.requests.length, 1);
  assert.strictEqual(board.body.counts.PENDING, 1);

  const assigned = await request(app, 'POST', `/api/dispatch/requests/${requestId}/assign`, {
    token: signAccessFor(admin), body: { driverId: driver.id },
  });
  assert.strictEqual(assigned.status, 200, JSON.stringify(assigned.body));
  assert.strictEqual(assigned.body.request.status, 'ASSIGNED');
  assert.strictEqual(assigned.body.delivery.driverId, driver.id);
  assert.strictEqual(assigned.body.delivery.codAmountCents, order.totalCents, 'COD cash = order total');
  assert.match(assigned.body.delivery.deliveryCode, /^\d{4}$/);

  const driverNotes = await prisma.notification.count({
    where: { userId: driver.id, kind: 'courier_assigned' },
  });
  assert.strictEqual(driverNotes, 1, 'courier notified in-app (push env-gated)');

  const accepted = await request(app, 'POST', `/api/dispatch/requests/${requestId}/accept`, {
    token: signAccessFor(driver), body: {},
  });
  assert.strictEqual(accepted.body.request.status, 'ACCEPTED');
});

test('dispatch — driver decline returns request to board, detaches delivery', async () => {
  await resetTestDb();
  const app = getApp();
  const { vendorUser, order } = await seedOrder();
  const admin = await makeUser('ADMIN');
  const driver = await makeUser('DRIVER');

  const reqRes = await request(app, 'POST', `/api/dispatch/orders/${order.id}/request-courier`, {
    token: signAccessFor(vendorUser), body: {},
  });
  const requestId = reqRes.body.request.id;
  await request(app, 'POST', `/api/dispatch/requests/${requestId}/assign`, {
    token: signAccessFor(admin), body: { driverId: driver.id },
  });

  const declined = await request(app, 'POST', `/api/dispatch/requests/${requestId}/decline`, {
    token: signAccessFor(driver), body: { reason: 'Trop loin' },
  });
  assert.strictEqual(declined.body.request.status, 'PENDING');
  assert.strictEqual(declined.body.request.driverId, null);
  assert.strictEqual(declined.body.request.declineReason, 'Trop loin');

  const delivery = await prisma.delivery.findUnique({ where: { orderId: order.id } });
  assert.strictEqual(delivery.driverId, null, 'customer tracking must not show a courier who refused');

  const board = await request(app, 'GET', '/api/dispatch/requests', { token: signAccessFor(admin) });
  assert.strictEqual(board.body.requests.length, 1, 'back on the board for re-assignment');
});

test('dispatch — ownership and state guards', async () => {
  await resetTestDb();
  const app = getApp();
  const { order } = await seedOrder();
  const otherVendorUser = await makeUser('VENDOR');
  await prisma.vendor.create({
    data: { userId: otherVendorUser.id, businessName: 'Autre', phone: '+22370000001', status: 'APPROVED' },
  });

  // Vendor who owns no item in the order: 404, no existence leak.
  const foreign = await request(app, 'POST', `/api/dispatch/orders/${order.id}/request-courier`, {
    token: signAccessFor(otherVendorUser), body: {},
  });
  assert.strictEqual(foreign.status, 404);

  // Delivered order cannot request a courier.
  const done = await seedOrder({ status: 'DELIVERED' });
  const late = await request(app, 'POST', `/api/dispatch/orders/${done.order.id}/request-courier`, {
    token: signAccessFor(done.vendorUser), body: {},
  });
  assert.strictEqual(late.status, 409);
  assert.strictEqual(late.body.error, 'ORDER_NOT_REQUESTABLE');
});

test('push — disabled without env, payload shape correct', async () => {
  const push = require('../src/lib/pushNotifications');
  assert.strictEqual(push.isEnabled(), false);
  const msg = push.buildFcmMessage({
    token: 'tok', title: 'Nouvelle livraison', body: 'Commande #ABC123',
    data: { kind: 'courier_assigned', orderId: 'o1', count: 3, skip: null },
  });
  assert.strictEqual(msg.message.token, 'tok');
  assert.strictEqual(msg.message.notification.title, 'Nouvelle livraison');
  assert.strictEqual(msg.message.data.count, '3', 'FCM data values must be strings');
  assert.strictEqual(msg.message.data.skip, undefined);
  assert.strictEqual(msg.message.android.priority, 'high');
  const result = await push.sendPushToUser('nobody', { title: 't', body: 'b' });
  assert.strictEqual(result.sent, 0, 'no env = no send, no throw');
});

test('addresses — quartier/landmark/phone accepted, postal optional (stage-3b wiring)', async () => {
  await resetTestDb();
  const app = getApp();
  const customer = await makeUser('CUSTOMER');
  const token = signAccessFor(customer);

  // Malian address: no postal code, quartier + repère + phone + pin.
  const created = await request(app, 'POST', '/api/addresses', {
    token,
    body: {
      recipientName: 'Client Test', line1: 'Rue 1', neighborhood: 'Hamdallaye',
      landmark: 'près de la pharmacie', phone: '+223 70 00 00 00',
      latitude: 12.6392, longitude: -8.0029,
      city: 'Bamako', state: 'Bamako', isDefault: true,
    },
  });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));
  assert.strictEqual(created.body.address.neighborhood, 'Hamdallaye');
  assert.strictEqual(created.body.address.landmark, 'près de la pharmacie');
  assert.strictEqual(created.body.address.phone, '+223 70 00 00 00');
  assert.strictEqual(created.body.address.postal, null);

  // Empty strings from forms normalize away instead of failing/storing blanks.
  const blank = await request(app, 'POST', '/api/addresses', {
    token,
    body: { line1: 'Rue 2', city: 'Bamako', state: 'Bamako', postal: '', neighborhood: '  ', phone: '' },
  });
  assert.strictEqual(blank.status, 201, JSON.stringify(blank.body));
  assert.strictEqual(blank.body.address.postal, null);
  assert.strictEqual(blank.body.address.neighborhood, null);

  // Guards: bad phone and out-of-range pin are rejected.
  const badPhone = await request(app, 'POST', '/api/addresses', {
    token,
    body: { line1: 'Rue 3', city: 'Bamako', state: 'Bamako', phone: 'abc!!' },
  });
  assert.strictEqual(badPhone.status, 400);
  const badPin = await request(app, 'POST', '/api/addresses', {
    token,
    body: { line1: 'Rue 3', city: 'Bamako', state: 'Bamako', latitude: 123 },
  });
  assert.strictEqual(badPin.status, 400);
});
