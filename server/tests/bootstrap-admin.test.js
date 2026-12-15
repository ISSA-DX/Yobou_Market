const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { getApp, resetTestDb, prisma } = require('./helper');

// P0 model: BOOTSTRAP_ADMIN_EMAILS only names the main-admin email
// (first entry). No promotion without verified email; public admin
// registration is closed. Full flow covered in p0-foundations.test.js.
describe('main-admin bootstrap (P0)', () => {
  before(async () => {
    process.env.BOOTSTRAP_ADMIN_EMAILS = ' Owner@Example.com , second@example.com ';
    await resetTestDb();
  });
  after(() => { delete process.env.BOOTSTRAP_ADMIN_EMAILS; });

  it('listed email registering is a plain unverified customer', async () => {
    const app = getApp();
    const res = await request(app).post('/api/auth/register')
      .send({ name: 'Owner', email: 'owner@example.com', password: 'Password123!' })
      .expect(201);
    assert.equal(res.body.user.role, 'CUSTOMER');
    assert.equal(res.body.user.emailVerified, false);
    assert.equal(await prisma.adminGrant.count(), 0);
  });

  it('second listed email gets nothing (single main admin)', async () => {
    const app = getApp();
    const res = await request(app).post('/api/auth/register')
      .send({ name: 'Second', email: 'second@example.com', password: 'Password123!' })
      .expect(201);
    assert.equal(res.body.user.role, 'CUSTOMER');
  });

  it('admin direct registration is closed for everyone', async () => {
    const app = getApp();
    for (const email of ['owner@example.com', 'intruder@example.com']) {
      const res = await request(app).post('/api/auth/admin/register')
        .send({ name: 'X', email, password: 'Password123!' })
        .expect(403);
      assert.equal(res.body.error, 'ADMIN_INVITE_REQUIRED');
    }
    assert.equal(await prisma.user.findUnique({ where: { email: 'intruder@example.com' } }), null);
  });
});
