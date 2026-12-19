const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { getApp, resetTestDb } = require('./helper');
const { prisma } = require('../src/prisma');

let app;

describe('Mobile Money API', () => {
  before(async () => {
    app = getApp();
    await resetTestDb();
  });

  let buyerCount = 0;

  async function seedCustomerWithCartAndAddress() {
    buyerCount += 1;
    const email = `mm-buyer-${buyerCount}@test.com`;
    const bcrypt = require('bcrypt');
    const user = await prisma.user.create({
      data: {
        email,
        name: 'Buyer',
        passwordHash: await bcrypt.hash('Password123!', 12),
        role: 'CUSTOMER',
        addresses: {
          create: {
            phone: '70000000', quartier: 'Test', line1: '123 Test St',
            city: 'Testville',
            state: 'TS',
            postal: '12345',
            isDefault: true,
          },
        },
      },
      include: { addresses: true },
    });
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'Password123!' });

    const token = login.body.accessToken;
    const product = await prisma.product.create({
      data: {
        name: 'Orderable Product',
        description: 'A test product',
        priceCents: 1500,
        category: 'Home',
        stock: 10,
        status: 'LIVE',
        imageUrls: JSON.stringify(['/seed-images/home.svg']),
      },
    });

    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: product.id, quantity: 2 })
      .expect(201);

    return { token, userId: user.id, addressId: user.addresses[0].id, productId: product.id };
  }

  it('saves a mobile-money payment method with masked phone', async () => {
    const { token } = await seedCustomerWithCartAndAddress();
    const res = await request(app)
      .post('/api/payments/mobile-money/methods')
      .set('Authorization', `Bearer ${token}`)
      .send({ provider: 'MPESA', phone: '254712345678', country: 'KE' })
      .expect(201);

    assert.equal(res.body.method.type, 'MOBILE_MONEY');
    assert.equal(res.body.method.mobileProvider, 'MPESA');
    assert.equal(res.body.method.mobileNumber, '********5678');
    assert.equal(res.body.method.mobileCountry, 'KE');
  });

  it('rejects mobile-money checkout while payments are paused (COD only)', async () => {
    const { token, addressId } = await seedCustomerWithCartAndAddress();
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        addressId,
        paymentMethod: 'MOBILE_MONEY',
        mobileMoney: { provider: 'MPESA', phone: '254712345678', country: 'KE' },
      })
      .expect(400);
    assert.equal(res.body.error, 'PAYMENT_PAUSED');
    assert.deepEqual(res.body.allowedPaymentMethods, ['COD']);
    assert.equal(await prisma.order.count(), 0);
    assert.equal(await prisma.mobileMoneyTxn.count(), 0);
  });

  it('accepts Mali mobile-money providers like MobiCash and Orange Money', async () => {
    const providers = ['MOBICASH', 'ORANGE_MONEY'];
    for (const provider of providers) {
      const payload = {
        addressId: 'address_123',
        paymentMethod: 'MOBILE_MONEY',
        mobileMoney: {
          provider,
          phone: '66700000',
          country: 'ML',
        },
      };

      const parsed = await (async () => {
        const { orderCreate } = require('../src/lib/validators');
        return orderCreate.parse(payload);
      })();

      assert.equal(parsed.mobileMoney.provider, provider);
      assert.equal(parsed.mobileMoney.country, 'ML');
    }
  });

  it('rejects mobile-money order without details as PAYMENT_PAUSED', async () => {
    const { token, addressId } = await seedCustomerWithCartAndAddress();
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ addressId, paymentMethod: 'MOBILE_MONEY' })
      .expect(400);
    assert.equal(res.body.error, 'PAYMENT_PAUSED');
  });

  async function seedHistoricalMobileMoneyOrder() {
    const { userId, addressId } = await seedCustomerWithCartAndAddress();
    const providerTxnId = `mm_hist_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const order = await prisma.order.create({
      data: {
        userId, addressId, subtotalCents: 3000, shippingCents: 0, totalCents: 3000,
        paymentMethod: 'MOBILE_MONEY', status: 'PLACED',
      },
    });
    await prisma.mobileMoneyTxn.create({
      data: {
        orderId: order.id, userId, provider: 'MTN', country: 'GH',
        amountCents: 3000, currency: 'XOF', status: 'PENDING',
        providerTxnId, maskedPhone: '********4567',
      },
    });
    return { order, providerTxnId };
  }

  it('simulated provider callback updates historical order to PAID', async () => {
    const { order: seededOrder, providerTxnId } = await seedHistoricalMobileMoneyOrder();
    const orderRes = { body: { order: seededOrder } };

    await request(app)
      .post('/api/payments/mobile-money/callback')
      .set('X-Provider-Signature', 'dev')
      .send({ providerTxnId, status: 'SUCCESS' })
      .expect(200);

    const order = await prisma.order.findUnique({ where: { id: orderRes.body.order.id } });
    assert.equal(order.status, 'PAID');

    const txn = await prisma.mobileMoneyTxn.findFirst({ where: { providerTxnId } });
    assert.equal(txn.status, 'SUCCESS');
  });

  it('rejects callback with invalid signature', async () => {
    const { providerTxnId } = await seedHistoricalMobileMoneyOrder();
    await request(app)
      .post('/api/payments/mobile-money/callback')
      .set('X-Provider-Signature', 'bad-signature')
      .send({ providerTxnId, status: 'SUCCESS' })
      .expect(403);
  });
});
