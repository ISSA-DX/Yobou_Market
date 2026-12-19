'use strict';
// SKIP_DB_PUSH staging workaround guards (static: boot.js starts the API
// on require, so it cannot be imported in a unit test).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const boot = fs.readFileSync(path.join(__dirname, '..', 'src', 'boot.js'), 'utf8');
const sql = fs.readFileSync(path.join(__dirname, '..', 'prisma', 'neon-init.sql'), 'utf8');

test('boot: SKIP_DB_PUSH=1 skips prisma db push with a clear log', () => {
  assert.match(boot, /process\.env\.SKIP_DB_PUSH === '1'/);
  assert.match(boot, /SKIP_DB_PUSH=1 — skipping prisma db push/);
});

test('boot: SKIP_DB_PUSH still requires a postgres DATABASE_URL', () => {
  assert.match(boot, /SKIP_DB_PUSH=1 requires a postgres:\/\/ DATABASE_URL/);
  assert.match(boot, /IS_POSTGRES = \/\^postgres\(ql\)\?:\\\/\\\//);
});

test('neon-init.sql: core tables and one_main_admin index present', () => {
  for (const table of ['User', 'Vendor', 'Product', 'Order', 'AdminGrant', 'AdminInvite']) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS "${table}"`));
  }
  assert.match(sql, /CREATE UNIQUE INDEX IF NOT EXISTS "one_main_admin" ON "AdminGrant" \("tier"\) WHERE "tier" = 'MAIN' AND "status" = 'ACTIVE'/);
});
