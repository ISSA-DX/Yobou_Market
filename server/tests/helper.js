const { execSync } = require('child_process');
const path = require('path');
const supertest = require('supertest');

const TEST_DB = path.resolve(__dirname, '../prisma/test.db');
const SRC_DIR = path.resolve(__dirname, '../src');

function setupTestDb() {
  // Use a separate SQLite file for tests so we don't pollute dev data.
  process.env.DATABASE_URL = `file:${TEST_DB}`;
  process.env.JWT_ACCESS_SECRET = 'test-access-secret-must-be-at-least-32-characters-long';
  process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-must-be-at-least-32-characters-long';
  process.env.NODE_ENV = 'test';
  process.env.MOBILE_MONEY_SIM_FAILURE_RATE = '0';
  // Same for the card simulator's random decline (default 5%), which made
  // order-placing tests fail at random.
  process.env.PAYMENT_DECLINE_RATE = '0';

  // Push the schema to the test database.
  execSync('npx prisma db push --skip-generate', {
    cwd: path.resolve(__dirname, '..'),
    stdio: 'ignore',
    env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL },
  });
}

// Configure the test database as soon as this module is required so that any
// subsequent PrismaClient singleton is created pointing at the test DB.
setupTestDb();

// Load the Prisma singleton after the environment is configured. It will be
// reused by both the tests and the app under test.
const { prisma } = require('../src/prisma');

async function resetTestDb() {
  // Wipe tables in dependency order for a clean slate per test suite.
  await prisma.$transaction([
    prisma.refreshSession.deleteMany(),
    prisma.review.deleteMany(),
    prisma.notification.deleteMany(),
    prisma.sseConnection.deleteMany(),
    prisma.adminAuditLog.deleteMany(),
    prisma.couponRedemption.deleteMany(),
    prisma.coupon.deleteMany(),
    prisma.passwordResetToken.deleteMany(),
    prisma.emailVerificationToken.deleteMany(),
    prisma.adminInvite.deleteMany(),
    prisma.adminGrant.deleteMany(),
    prisma.vendorLedger.deleteMany(),
    prisma.payout.deleteMany(),
    prisma.deliveryPing.deleteMany(),
    prisma.delivery.deleteMany(),
    prisma.driverLocation.deleteMany(),
    prisma.timelineEvent.deleteMany(),
    prisma.mobileMoneyTxn.deleteMany(),
    prisma.refund.deleteMany(),
    prisma.orderItem.deleteMany(),
    prisma.order.deleteMany(),
    prisma.cartItem.deleteMany(),
    // ProductVariant must be cleared before Product — Cascade in schema
    // handles fresh rows but the test DB reset is manual.
    prisma.productVariant.deleteMany(),
    // CategoryExtra references Product and is cascade-deleted in
    // production; the test reset is manual so we wipe it explicitly
    // before deleting the products it points at.
    prisma.categoryExtra.deleteMany(),
    prisma.productChange.deleteMany(),
    prisma.product.deleteMany(),
    prisma.address.deleteMany(),
    prisma.vendor.deleteMany(),
    prisma.campaign.deleteMany(),
    prisma.collection.deleteMany(),
    prisma.homeSection.deleteMany(),
    prisma.homeSlide.deleteMany(),
    prisma.deal.deleteMany(),
    prisma.subcategory.deleteMany(),
    prisma.category.deleteMany(),
    prisma.user.deleteMany(),
    prisma.imageSignature.deleteMany(),
    prisma.platformSetting.deleteMany(),
  ]);
}

function getApp() {
  // Clear all server source modules from the require cache so the next require
  // gets a fresh app stack while still sharing the same PrismaClient singleton.
  Object.keys(require.cache).forEach((key) => {
    if (key.startsWith(SRC_DIR)) delete require.cache[key];
  });
  return require('../src/index');
}

// Helper: small wrapper around supertest so new tests can write less boilerplate.
//   request(app, 'POST', '/api/orders/abc/cancel', { token, body: {...} })
async function request(app, method, path, { token, body, headers = {} } = {}) {
  let req = supertest(app)[method.toLowerCase()](path);
  if (token) req = req.set('Authorization', `Bearer ${token}`);
  for (const [k, v] of Object.entries(headers)) req = req.set(k, v);
  if (body !== undefined) req = req.send(body);
  const res = await req;
  return { status: res.status, body: res.body, headers: res.headers };
}

// Helper: sign an access token for an arbitrary user (used to bypass the
// real /api/auth/login flow in unit-style tests).
function signAccessFor(user) {
  // Re-require after getApp() may have cleared the cache.
  const { signAccess } = require('../src/auth/jwt');
  return signAccess(user);
}

module.exports = { setupTestDb, getApp, TEST_DB, resetTestDb, prisma, request, signAccessFor };
