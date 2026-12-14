const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const bcrypt = require('bcrypt');
const { getApp, resetTestDb, prisma } = require('./helper');

let app;
const LISTED = 'owner@example.com';
const LISTED_LOGIN = 'second@example.com';

describe('BOOTSTRAP_ADMIN_EMAILS', () => {
  before(async () => {
    process.env.BOOTSTRAP_ADMIN_EMAILS = ` ${LISTED.toUpperCase()} , ${LISTED_LOGIN} ,, `;
    app = getApp();
    await resetTestDb();
  });
  after(() => {
    delete process.env.BOOTSTRAP_ADMIN_EMAILS;
  });

  it('promotes a listed email on register (case/space-insensitive list)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Owner', email: LISTED, password: 'Password123!' })
      .expect(201);
    assert.equal(res.body.user.role, 'ADMIN');
    const db = await prisma.user.findUnique({ where: { email: LISTED } });
    assert.equal(db.role, 'ADMIN');
    const audit = await prisma.adminAuditLog.findMany({
      where: { action: 'user.role.bootstrap', entityId: db.id },
    });
    assert.equal(audit.length, 1);
    assert.match(audit[0].meta, /"source":"register"/);
  });

  it('promotes a listed existing customer on login, idempotently', async () => {
    const passwordHash = await bcrypt.hash('Password123!', 4);
    await prisma.user.create({
      data: { email: LISTED_LOGIN, name: 'Second', passwordHash, role: 'CUSTOMER' },
    });
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: LISTED_LOGIN, password: 'Password123!' })
      .expect(200);
    assert.equal(res.body.user.role, 'ADMIN');
    // Second login: already ADMIN, no duplicate audit row.
    await request(app)
      .post('/api/auth/login')
      .send({ email: LISTED_LOGIN, password: 'Password123!' })
      .expect(200);
    const db = await prisma.user.findUnique({ where: { email: LISTED_LOGIN } });
    assert.equal(db.role, 'ADMIN');
    const audit = await prisma.adminAuditLog.findMany({
      where: { action: 'user.role.bootstrap', entityId: db.id },
    });
    assert.equal(audit.length, 1);
    assert.match(audit[0].meta, /"source":"login"/);
  });

  it('unlisted email stays CUSTOMER on register and login', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Plain', email: 'plain@example.com', password: 'Password123!' })
      .expect(201);
    assert.equal(res.body.user.role, 'CUSTOMER');
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'plain@example.com', password: 'Password123!' })
      .expect(200);
    assert.equal(login.body.user.role, 'CUSTOMER');
  });

  it('existing ADMIN (unlisted) is untouched, no bootstrap audit', async () => {
    const passwordHash = await bcrypt.hash('Password123!', 4);
    const admin = await prisma.user.create({
      data: { email: 'boss@example.com', name: 'Boss', passwordHash, role: 'ADMIN' },
    });
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'boss@example.com', password: 'Password123!' })
      .expect(200);
    assert.equal(res.body.user.role, 'ADMIN');
    const audit = await prisma.adminAuditLog.findMany({
      where: { action: 'user.role.bootstrap', entityId: admin.id },
    });
    assert.equal(audit.length, 0);
  });

  it('wrong password does not promote a listed customer', async () => {
    process.env.BOOTSTRAP_ADMIN_EMAILS += ',late@example.com';
    const passwordHash = await bcrypt.hash('Password123!', 4);
    await prisma.user.create({
      data: { email: 'late@example.com', name: 'Late', passwordHash, role: 'CUSTOMER' },
    });
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'late@example.com', password: 'WrongPassword!' })
      .expect(401);
    const db = await prisma.user.findUnique({ where: { email: 'late@example.com' } });
    assert.equal(db.role, 'CUSTOMER');
  });

  it('admin direct registration: listed email creates ADMIN account + audit', async () => {
    process.env.BOOTSTRAP_ADMIN_EMAILS += ',direct@example.com';
    const res = await request(app)
      .post('/api/auth/admin/register')
      .send({ name: 'Direct Admin', email: ' Direct@Example.com ', password: 'Password123!' })
      .expect(201);
    assert.equal(res.body.user.role, 'ADMIN');
    assert.ok(res.body.accessToken);
    const db = await prisma.user.findUnique({ where: { email: 'direct@example.com' } });
    assert.equal(db.role, 'ADMIN');
    const audit = await prisma.adminAuditLog.findMany({
      where: { action: 'user.role.bootstrap', entityId: db.id },
    });
    assert.equal(audit.length, 1);
    assert.match(audit[0].meta, /"source":"admin-register"/);
    // And the new credentials log in to the admin portal.
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'direct@example.com', password: 'Password123!' })
      .expect(200);
    assert.equal(login.body.user.role, 'ADMIN');
  });

  it('admin direct registration: unlisted email refused, no account created', async () => {
    const res = await request(app)
      .post('/api/auth/admin/register')
      .send({ name: 'Intruder', email: 'intruder@example.com', password: 'Password123!' })
      .expect(403);
    assert.equal(res.body.error, 'ADMIN_REGISTRATION_NOT_AUTHORISED');
    assert.equal(await prisma.user.findUnique({ where: { email: 'intruder@example.com' } }), null);
  });

  it('admin direct registration: existing account untouched (409)', async () => {
    // plain@example.com exists as CUSTOMER and is not listed -> 403 first.
    await request(app)
      .post('/api/auth/admin/register')
      .send({ name: 'Plain', email: 'plain@example.com', password: 'Password123!' })
      .expect(403);
    // Listed but already registered -> 409, password/role unchanged.
    process.env.BOOTSTRAP_ADMIN_EMAILS += ',plain@example.com';
    await request(app)
      .post('/api/auth/admin/register')
      .send({ name: 'Plain', email: 'plain@example.com', password: 'OtherPassword123!' })
      .expect(409);
    const db = await prisma.user.findUnique({ where: { email: 'plain@example.com' } });
    assert.equal(db.role, 'CUSTOMER');
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'plain@example.com', password: 'Password123!' })
      .expect(200);
  });

  it('admin direct registration: short password rejected, no account', async () => {
    process.env.BOOTSTRAP_ADMIN_EMAILS += ',shorty@example.com';
    await request(app)
      .post('/api/auth/admin/register')
      .send({ name: 'Shorty', email: 'shorty@example.com', password: 'short' })
      .expect(400);
    assert.equal(await prisma.user.findUnique({ where: { email: 'shorty@example.com' } }), null);
  });
});
