const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const { getApp, resetTestDb, prisma, request, signAccessFor } = require('./helper');
let outbox;

let app;
before(async () => {
  process.env.MAIN_ADMIN_EMAIL = 'main@example.com';
  app = getApp();
  outbox = require('../src/lib/mailer').outbox;
  await resetTestDb();
});
after(() => { delete process.env.MAIN_ADMIN_EMAIL; });

async function makeUser(email, role = 'CUSTOMER', extra = {}) {
  return prisma.user.create({
    data: {
      email, name: email.split('@')[0], role,
      passwordHash: await bcrypt.hash('Password123!', 4), ...extra,
    },
  });
}
const tokenFromMail = (to) => {
  const mail = [...outbox].reverse().find((m) => m.to === to);
  const m = mail && mail.text.match(/token=([A-Za-z0-9_-]+)/);
  return m && decodeURIComponent(m[1]);
};

test('P0 main claim: unverified main email is NOT promoted; verified is, once', async () => {
  await resetTestDb(); outbox.length = 0;
  const reg = await request(app, 'POST', '/api/auth/register', {
    body: { name: 'Main', email: 'main@example.com', password: 'Password123!' },
  });
  assert.equal(reg.status, 201);
  assert.equal(reg.body.user.role, 'CUSTOMER');
  assert.equal(reg.body.user.emailVerified, false);
  const login1 = await request(app, 'POST', '/api/auth/login', {
    body: { email: 'main@example.com', password: 'Password123!' },
  });
  assert.equal(login1.body.user.role, 'CUSTOMER'); // no verification, no admin
  const token = tokenFromMail('main@example.com');
  assert.ok(token, 'verification email captured');
  const verify = await request(app, 'POST', '/api/auth/verify-email', { body: { token } });
  assert.equal(verify.status, 200);
  assert.equal(verify.body.role, 'ADMIN');
  const grant = await prisma.adminGrant.findFirst({ where: { tier: 'MAIN' } });
  assert.equal(grant.status, 'ACTIVE');
  // Token single-use.
  const again = await request(app, 'POST', '/api/auth/verify-email', { body: { token } });
  assert.equal(again.status, 400);
});

test('P0 public admin registration closed with generic error', async () => {
  const res = await request(app, 'POST', '/api/auth/admin/register', {
    body: { name: 'X', email: 'main@example.com', password: 'Password123!' },
  });
  assert.equal(res.status, 403);
  assert.equal(res.body.error, 'ADMIN_INVITE_REQUIRED');
});

test('P0 invite: MAIN creates, delegate activates after verification, revoke kills access', async () => {
  const main = await prisma.user.findUnique({ where: { email: 'main@example.com' } });
  const mainT = signAccessFor(main);
  // Non-main admin cannot invite.
  const rogue = await makeUser('rogue@example.com', 'ADMIN');
  const denied = await request(app, 'POST', '/api/admin/invites', {
    token: signAccessFor(rogue), body: { email: 'helper@example.com', permissions: [] },
  });
  assert.equal(denied.status, 403);
  // Rogue cannot promote self/others or read audit.
  const promote = await request(app, 'PATCH', `/api/admin/users/${rogue.id}`, {
    token: signAccessFor(rogue), body: { role: 'CUSTOMER' },
  });
  assert.equal(promote.status, 403);

  const created = await request(app, 'POST', '/api/admin/invites', {
    token: mainT, body: { email: 'helper@example.com', permissions: ['products.write'] },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.match(created.body.key, /^yobou_inv_/);
  const stored = await prisma.adminInvite.findUnique({ where: { id: created.body.invite.id } });
  assert.notEqual(stored.keyHash, created.body.key);

  // Wrong email binding fails generically.
  const wrong = await request(app, 'POST', '/api/auth/admin-invite/accept', {
    body: { email: 'other@example.com', key: created.body.key, password: 'LongPassword123!' },
  });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.body.error, 'INVITE_INVALID');

  outbox.length = 0;
  const accept = await request(app, 'POST', '/api/auth/admin-invite/accept', {
    body: { email: 'helper@example.com', key: created.body.key, name: 'Helper', password: 'LongPassword123!' },
  });
  assert.equal(accept.status, 201, JSON.stringify(accept.body));
  assert.equal(accept.body.adminGrant, 'PENDING_EMAIL_VERIFICATION');
  assert.equal(accept.body.user.role, 'CUSTOMER'); // not admin until verified
  // Key single-use.
  const replay = await request(app, 'POST', '/api/auth/admin-invite/accept', {
    body: { email: 'helper@example.com', key: created.body.key, password: 'LongPassword123!' },
  });
  assert.equal(replay.status, 400);

  const vToken = tokenFromMail('helper@example.com');
  const verify = await request(app, 'POST', '/api/auth/verify-email', { body: { token: vToken } });
  assert.equal(verify.body.role, 'ADMIN');

  const helper = await prisma.user.findUnique({ where: { email: 'helper@example.com' } });
  const revoke = await request(app, 'POST', `/api/admin/grants/${helper.id}/revoke`, {
    token: mainT, body: { reason: 'test' },
  });
  assert.equal(revoke.status, 200);
  assert.equal((await prisma.user.findUnique({ where: { id: helper.id } })).role, 'CUSTOMER');
  // MAIN cannot be revoked.
  const revokeMain = await request(app, 'POST', `/api/admin/grants/${main.id}/revoke`, { token: mainT, body: {} });
  assert.equal(revokeMain.status, 400);
});

test('P0 email change requires password and resets verification', async () => {
  const u = await makeUser('changer@example.com', 'CUSTOMER', { emailVerifiedAt: new Date() });
  const t = signAccessFor(u);
  const noPw = await request(app, 'PATCH', '/api/auth/me', {
    token: t, body: { email: 'main2@example.com' },
  });
  assert.equal(noPw.status, 400);
  const ok = await request(app, 'PATCH', '/api/auth/me', {
    token: t, body: { email: 'changer2@example.com', currentPassword: 'Password123!' },
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.user.emailVerified, false);
});

test('P0 checkout requires phone/quartier; zero-price LIVE not orderable', async () => {
  const shopper = await makeUser('shopper@example.com');
  const t = signAccessFor(shopper);
  const badAddr = await request(app, 'POST', '/api/addresses', {
    token: t, body: { line1: 'Rue 1', city: 'Bamako', state: 'BKO', postal: '00000' },
  });
  assert.equal(badAddr.status, 400); // phone/quartier required by validator
  const legacy = await prisma.address.create({
    data: { userId: shopper.id, line1: 'Rue 1', city: 'Bamako', state: 'BKO', postal: '00000' },
  });
  const product = await prisma.product.create({
    data: { name: 'Freebie', description: '', priceCents: 0, category: 'Test', stock: 5, status: 'LIVE' },
  });
  await prisma.cartItem.create({
    data: { userId: shopper.id, productId: product.id, quantity: 1, selectedForCheckout: true },
  });
  const noContact = await request(app, 'POST', '/api/orders', {
    token: t, body: { addressId: legacy.id, paymentMethod: 'COD' },
  });
  assert.equal(noContact.body.error, 'ADDRESS_CONTACT_REQUIRED');
  await prisma.address.update({
    where: { id: legacy.id }, data: { phone: '70000000', quartier: 'Hippodrome' },
  });
  const zero = await request(app, 'POST', '/api/orders', {
    token: t, body: { addressId: legacy.id, paymentMethod: 'COD' },
  });
  assert.equal(zero.body.error, 'PRODUCT_PRICE_NOT_SET');
  // LIVE product creation with 0 price rejected by validator.
  const admin = await prisma.user.findUnique({ where: { email: 'main@example.com' } });
  const create = await request(app, 'POST', '/api/products/admin', {
    token: signAccessFor(admin),
    body: { name: 'Zero', description: '', priceCents: 0, category: 'Test', status: 'LIVE' },
  });
  assert.equal(create.status, 400);
});

test('P0 admin tracking PATCH accepts null + date-only; cancel/ship routes exist', async () => {
  const admin = await prisma.user.findUnique({ where: { email: 'main@example.com' } });
  const t = signAccessFor(admin);
  const shopper = await prisma.user.findUnique({ where: { email: 'shopper@example.com' } });
  const addr = await prisma.address.findFirst({ where: { userId: shopper.id } });
  const order = await prisma.order.create({
    data: {
      userId: shopper.id, addressId: addr.id, totalCents: 5000,
      paymentMethod: 'COD', status: 'PROCESSING',
    },
  });
  const patch = await request(app, 'PATCH', `/api/admin/orders/${order.id}`, {
    token: t,
    body: { carrier: null, trackingNumber: null, estimatedDelivery: '2026-12-20' },
  });
  assert.equal(patch.status, 200, JSON.stringify(patch.body));
  const ship = await request(app, 'POST', `/api/orders/${order.id}/ship`, {
    token: t,
    body: { carrier: 'YobouDirect', trackingNumber: 'YB-1', estimatedDelivery: '2026-12-20T12:00:00.000Z' },
  });
  assert.equal(ship.status, 200, JSON.stringify(ship.body));
  const cancel = await request(app, 'POST', `/api/orders/${order.id}/cancel`, {
    token: t, body: { reason: 'test cancel', restoreStock: false },
  });
  assert.equal(cancel.status, 200, JSON.stringify(cancel.body));
});

test('P0 delivery code lockout after 5 wrong attempts', async () => {
  const { codeFields, codeFor } = require('../src/lib/deliveryCode');
  const driver = await makeUser('driver@example.com', 'DRIVER');
  const shopper = await prisma.user.findUnique({ where: { email: 'shopper@example.com' } });
  const addr = await prisma.address.findFirst({ where: { userId: shopper.id } });
  const order = await prisma.order.create({
    data: {
      userId: shopper.id, addressId: addr.id, totalCents: 5000,
      paymentMethod: 'COD', status: 'SHIPPED',
    },
  });
  const d = await prisma.delivery.create({
    data: { orderId: order.id, driverId: driver.id, status: 'PICKED_UP', codAmountCents: 5000 },
  });
  await prisma.delivery.update({ where: { id: d.id }, data: codeFields(d.id, 1) });
  const good = codeFor(d.id, 1);
  const wrongCode = good === '000000' ? '111111' : '000000';
  const t = signAccessFor(driver);
  let last;
  for (let i = 0; i < 5; i += 1) {
    last = await request(app, 'POST', `/api/driver/deliveries/${d.id}/deliver`, {
      token: t, body: { code: wrongCode, codCollectedCents: 5000 },
    });
  }
  assert.equal(last.body.error, 'DELIVERY_CODE_LOCKED');
  const locked = await request(app, 'POST', `/api/driver/deliveries/${d.id}/deliver`, {
    token: t, body: { code: good, codCollectedCents: 5000 },
  });
  assert.equal(locked.status, 429);
});
