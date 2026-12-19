const { test } = require('node:test');
const assert = require('node:assert');
const bcrypt = require('bcrypt');
const { request, resetTestDb, prisma, getApp } = require('./helper');
const cookieFrom = (res) => { const raw = [].concat(res.headers['set-cookie'] || []).find(c => c.startsWith('yobou_rt=')) || ''; return raw.split(';')[0]; };
const rawCookie = (res) => [].concat(res.headers['set-cookie'] || []).find(c => c.startsWith('yobou_rt=')) || '';

test('admin registration is invite-only, remember 90d, refresh rotates and survives app restart', async () => {
  await resetTestDb(); process.env.MAIN_ADMIN_EMAIL = 'owner@example.com';
  let app = getApp();
  const blocked = await request(app, 'POST', '/api/auth/admin/register', { body: { name: 'Owner', email: 'owner@example.com', password: 'Password123!', remember: true } });
  assert.strictEqual(blocked.status, 403, JSON.stringify(blocked.body));
  assert.strictEqual(blocked.body.error, 'ADMIN_INVITE_REQUIRED');
  await prisma.user.create({ data: { name: 'Owner', email: 'owner@example.com', passwordHash: await bcrypt.hash('Password123!', 4), role: 'ADMIN', emailVerifiedAt: new Date() } });
  const reg = await request(app, 'POST', '/api/auth/login', { body: { email: 'owner@example.com', password: 'Password123!', remember: true } });
  assert.strictEqual(reg.status, 200, JSON.stringify(reg.body));
  assert.match(rawCookie(reg), /Max-Age=7776000/); assert.match(rawCookie(reg), /HttpOnly/i);
  const c1 = cookieFrom(reg);
  assert.strictEqual(await prisma.user.count({ where: { email: 'owner@example.com' } }), 1);
  // Simulate API restart: fresh app/modules, same DB + cookie.
  app = getApp();
  const ref = await request(app, 'POST', '/api/auth/refresh', { headers: { Cookie: c1 } });
  assert.strictEqual(ref.status, 200, JSON.stringify(ref.body)); assert.strictEqual(ref.body.user.role, 'ADMIN');
  const c2 = cookieFrom(ref); assert.ok(c2 && c2 !== c1, 'refresh must rotate');
  const reuse = await request(app, 'POST', '/api/auth/refresh', { headers: { Cookie: c1 } });
  assert.strictEqual(reuse.status, 401); assert.strictEqual(reuse.body.error, 'SESSION_REUSED');
  const familyDead = await request(app, 'POST', '/api/auth/refresh', { headers: { Cookie: c2 } });
  assert.strictEqual(familyDead.status, 401, 'reuse revokes family');
  // Login still works with original account — no recreation needed.
  const login = await request(app, 'POST', '/api/auth/login', { body: { email: 'owner@example.com', password: 'Password123!', remember: true } });
  assert.strictEqual(login.status, 200); assert.strictEqual(login.body.user.role, 'ADMIN');
  const out = await request(app, 'POST', '/api/auth/logout', { headers: { Cookie: cookieFrom(login) } });
  assert.strictEqual(out.status, 200);
  const afterOut = await request(app, 'POST', '/api/auth/refresh', { headers: { Cookie: cookieFrom(login) } });
  assert.strictEqual(afterOut.status, 401);
});
