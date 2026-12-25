const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const bcrypt = require('bcrypt');
const { getApp, resetTestDb } = require('./helper');
const { prisma } = require('../src/prisma');

let app;
let counter = 0;

async function seedVendor() {
  counter += 1;
  const email = `pp-vendor-${counter}@test.com`;
  const user = await prisma.user.create({
    data: {
      email, name: 'Vendor', role: 'VENDOR',
      passwordHash: await bcrypt.hash('Password123!', 12),
      vendor: { create: { businessName: `Co ${counter}`, phone: '+22370000000', status: 'APPROVED', approvedAt: new Date(), commissionBps: 1000 } },
    },
    include: { vendor: true },
  });
  const res = await request(app).post('/api/auth/login').send({ email, password: 'Password123!' });
  return { token: res.body.accessToken, vendorId: user.vendor.id, userId: user.id };
}

// Order with one 10 000 FCFA item per vendor id given.
async function seedOrder(vendorIds, status = 'DELIVERED') {
  counter += 1;
  const customer = await prisma.user.create({
    data: { email: `pp-cust-${counter}@test.com`, name: 'Cust', role: 'CUSTOMER', passwordHash: 'x' },
  });
  const address = await prisma.address.create({
    data: { userId: customer.id, line1: 'Rue 1', city: 'Bamako', state: 'Bamako', postal: '00000', phone: '+22370000001', quartier: 'ACI' },
  });
  const items = [];
  for (const vendorId of vendorIds) {
    const product = await prisma.product.create({
      data: { vendorId, name: `P-${counter}-${vendorId.slice(-4)}`, priceCents: 10000, category: 'Home', description: 'x', stock: 5, status: 'LIVE' },
    });
    items.push({ productId: product.id, quantity: 1, priceCents: 10000 });
  }
  const order = await prisma.order.create({
    data: {
      userId: customer.id, addressId: address.id, status, paymentMethod: 'COD',
      subtotalCents: 10000 * items.length, totalCents: 10000 * items.length,
      items: { create: items },
    },
  });
  return { order, customer };
}

describe('Partner parity 2026-12-26 (deliveries/refunds/withdraw)', { concurrency: 1 }, () => {
  before(async () => { app = getApp(); await resetTestDb(); });

  it('refunds: partner sees own share only, other store sees nothing of theirs', async () => {
    const a = await seedVendor();
    const b = await seedVendor();
    const { order, customer } = await seedOrder([a.vendorId, b.vendorId]);
    await prisma.refund.create({
      data: { orderId: order.id, requestedById: customer.id, reason: 'Damaged', amountCents: 20000, status: 'PENDING' },
    });
    const resA = await request(app).get('/api/vendor/refunds')
      .set('Authorization', `Bearer ${a.token}`).expect(200);
    assert.equal(resA.body.refunds.length, 1);
    assert.equal(resA.body.refunds[0].ownAmountCents, 10000); // half of 20 000
    assert.equal(resA.body.refunds[0].order.items.length, 1);
    assert.equal(JSON.stringify(resA.body).includes('@test.com'), false);

    const c = await seedVendor();
    const resC = await request(app).get('/api/vendor/refunds')
      .set('Authorization', `Bearer ${c.token}`).expect(200);
    assert.equal(resC.body.refunds.length, 0);
    await request(app).get('/api/vendor/refunds?status=NOPE')
      .set('Authorization', `Bearer ${a.token}`).expect(400);
  });

  it('deliveries: courier phone only while ASSIGNED, no code/GPS/email', async () => {
    const a = await seedVendor();
    const { order } = await seedOrder([a.vendorId], 'SHIPPED');
    counter += 1;
    const driver = await prisma.user.create({
      data: { email: `pp-driver-${counter}@test.com`, name: 'Livreur', role: 'DRIVER', phone: '+22370000009', passwordHash: 'x' },
    });
    const delivery = await prisma.delivery.create({
      data: { orderId: order.id, driverId: driver.id, status: 'ASSIGNED', deliveryCodeHash: 'secret-hash' },
    });
    let res = await request(app).get('/api/vendor/deliveries')
      .set('Authorization', `Bearer ${a.token}`).expect(200);
    assert.equal(res.body.deliveries.length, 1);
    assert.equal(res.body.deliveries[0].courier.phone, '+22370000009');
    assert.equal(JSON.stringify(res.body).includes('secret-hash'), false);
    assert.equal(JSON.stringify(res.body).includes('@test.com'), false);

    await prisma.delivery.update({ where: { id: delivery.id }, data: { status: 'PICKED_UP' } });
    res = await request(app).get('/api/vendor/deliveries')
      .set('Authorization', `Bearer ${a.token}`).expect(200);
    assert.equal(res.body.deliveries[0].courier.phone, null);
  });

  it('withdraw: own pending only, history and other partners protected', async () => {
    const a = await seedVendor();
    const b = await seedVendor();
    const pending = await prisma.productChange.create({
      data: { vendorId: a.vendorId, action: 'CREATE', status: 'PENDING', proposedName: 'X', proposedPriceCents: 1000, proposedCategory: 'Home' },
    });
    await request(app).delete(`/api/product-changes/${pending.id}`)
      .set('Authorization', `Bearer ${b.token}`).expect(404);
    await request(app).delete(`/api/product-changes/${pending.id}`)
      .set('Authorization', `Bearer ${a.token}`).expect(200);
    assert.equal(await prisma.productChange.count({ where: { id: pending.id } }), 0);

    const approved = await prisma.productChange.create({
      data: { vendorId: a.vendorId, action: 'CREATE', status: 'APPROVED', proposedName: 'Y', proposedPriceCents: 1000, proposedCategory: 'Home' },
    });
    await request(app).delete(`/api/product-changes/${approved.id}`)
      .set('Authorization', `Bearer ${a.token}`).expect(404);
    assert.equal(await prisma.productChange.count({ where: { id: approved.id } }), 1);
  });
});
