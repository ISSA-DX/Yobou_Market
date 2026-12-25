const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const bcrypt = require('bcrypt');
const { getApp, resetTestDb } = require('./helper');
const { prisma } = require('../src/prisma');

let app;
let counter = 0;

async function seedVendor(status = 'APPROVED') {
  counter += 1;
  const email = `pa-vendor-${counter}@test.com`;
  const user = await prisma.user.create({
    data: {
      email, name: 'Vendor', role: 'VENDOR',
      passwordHash: await bcrypt.hash('Password123!', 12),
      vendor: { create: { businessName: `Co ${counter}`, phone: '+22370000000', status, approvedAt: new Date(), commissionBps: 1000 } },
    },
    include: { vendor: true },
  });
  const res = await request(app).post('/api/auth/login').send({ email, password: 'Password123!' });
  return { token: res.body.accessToken, vendorId: user.vendor.id, userId: user.id };
}

async function seedOrder(vendorIds, status = 'PLACED') {
  counter += 1;
  const customer = await prisma.user.create({
    data: { email: `pa-cust-${counter}@test.com`, name: 'Cust', role: 'CUSTOMER', passwordHash: 'x' },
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
  return prisma.order.create({
    data: {
      userId: customer.id, addressId: address.id, status, paymentMethod: 'COD',
      subtotalCents: 10000 * items.length, totalCents: 10000 * items.length,
      items: { create: items },
    },
    include: { items: true },
  });
}

describe('Partner audit 2026-12-26', { concurrency: 1 }, () => {
  before(async () => { app = getApp(); await resetTestDb(); });

  it('register accepts empty licenseUrl only with terms accepted', async () => {
    counter += 1;
    await request(app).post('/api/vendors/register').send({
      name: 'A', email: `pa-reg-${counter}@test.com`, password: 'Password123!',
      businessName: 'Reg Co', phone: '+22370000000', licenseUrl: '', categories: ['Home'], acceptTerms: true,
    }).expect(201);
    counter += 1;
    await request(app).post('/api/vendors/register').send({
      name: 'A', email: `pa-reg-${counter}@test.com`, password: 'Password123!',
      businessName: 'Reg Co', phone: '+22370000000', categories: ['Home'],
    }).expect(400);
  });

  it('legacy status same-status does not leak another partner order', async () => {
    const a = await seedVendor();
    const b = await seedVendor();
    const order = await seedOrder([b.vendorId]);
    await request(app).patch(`/api/orders/${order.id}/status`)
      .set('Authorization', `Bearer ${a.token}`).send({ status: 'PLACED' }).expect(404);
    // Partner cannot mark PAID on own order either.
    const own = await seedOrder([a.vendorId]);
    await request(app).patch(`/api/orders/${own.id}/status`)
      .set('Authorization', `Bearer ${a.token}`).send({ status: 'PAID' }).expect(403);
  });

  it('mixed-vendor order cannot be shipped/cancelled by one partner', async () => {
    const a = await seedVendor();
    const b = await seedVendor();
    const order = await seedOrder([a.vendorId, b.vendorId]);
    const ship = await request(app).post(`/api/orders/vendor/${order.id}/ship`)
      .set('Authorization', `Bearer ${a.token}`)
      .send({ carrier: 'Other', trackingNumber: 'T1' }).expect(409);
    assert.equal(ship.body.error, 'MIXED_VENDOR_ORDER');
    await request(app).post(`/api/orders/vendor/${order.id}/cancel`)
      .set('Authorization', `Bearer ${a.token}`).send({ reason: 'out of stock' }).expect(409);
  });

  it('partner COD self-delivery debits commission only (no double pay)', async () => {
    const a = await seedVendor();
    const order = await seedOrder([a.vendorId]);
    await request(app).post(`/api/orders/vendor/${order.id}/ship`)
      .set('Authorization', `Bearer ${a.token}`)
      .send({ carrier: 'Other', trackingNumber: 'T2', estimatedDelivery: '2026-12-30' }).expect(200);
    await request(app).post(`/api/orders/vendor/${order.id}/deliver`)
      .set('Authorization', `Bearer ${a.token}`).send({}).expect(200);
    const ledger = await prisma.vendorLedger.findMany({ where: { vendorId: a.vendorId, orderId: order.id } });
    assert.equal(ledger.length, 1);
    assert.equal(ledger[0].amountCents, -1000); // 10% commission on 10000, cash already held by partner
  });

  it('product change with price 0 is rejected; CREATE ignores foreign productId', async () => {
    const a = await seedVendor();
    const b = await seedVendor();
    const foreign = await prisma.product.create({
      data: { vendorId: b.vendorId, name: 'Foreign', priceCents: 5000, category: 'Home', description: 'x', stock: 1, status: 'LIVE' },
    });
    await request(app).post('/api/product-changes')
      .set('Authorization', `Bearer ${a.token}`)
      .send({ action: 'CREATE', name: 'Free', category: 'Home', priceCents: 0, status: 'LIVE' }).expect(400);
    const res = await request(app).post('/api/product-changes')
      .set('Authorization', `Bearer ${a.token}`)
      .send({ action: 'CREATE', productId: foreign.id, name: 'Mine', category: 'Home', priceCents: 5000 }).expect(201);
    assert.equal(res.body.change.productId, null);
  });

  it('partner cannot swap business name live; empty profile URLs save fine', async () => {
    const a = await seedVendor();
    await request(app).patch('/api/vendors/me')
      .set('Authorization', `Bearer ${a.token}`)
      .send({ businessName: 'Impersonated Co' }).expect(403);
    await request(app).patch('/api/vendors/me')
      .set('Authorization', `Bearer ${a.token}`)
      .send({ licenseUrl: '', logoUrl: '', bannerUrl: '', description: 'Hello' }).expect(200);
  });

  it('suspended partner products are not publicly listed', async () => {
    const s = await seedVendor('SUSPENDED');
    await prisma.product.create({
      data: { vendorId: s.vendorId, name: 'Suspended Item XYZ', priceCents: 5000, category: 'Home', description: 'x', stock: 1, status: 'LIVE' },
    });
    const list = await request(app).get('/api/products').expect(200);
    assert.ok(!list.body.products.some((p) => p.name === 'Suspended Item XYZ'));
  });

  it('notifications inbox path used by partner page exists', async () => {
    const a = await seedVendor();
    const res = await request(app).get('/api/notifications?limit=50')
      .set('Authorization', `Bearer ${a.token}`).expect(200);
    assert.ok(Array.isArray(res.body.notifications));
  });
});
