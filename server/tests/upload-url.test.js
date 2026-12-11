// Tests that POST /api/products/upload returns an absolute URL — the
// deployed GitHub-Pages admin/partner/shopper apps all render the
// returned URL directly via <img src=...>, and a relative path would
// resolve against the Pages origin (issa-dx.github.io), which doesn't
// serve uploads. The browser then paints a black "broken image"
// square, which is the regression we are guarding against.
//
// We also test that the URL actually serves the uploaded image (200 +
// WebP bytes) so future refactors don't silently break the round-trip
// or let the product route shadow /uploads. Note: since the stage-2
// upload hardening, uploads are validated by magic bytes and
// re-encoded to WebP, so the served bytes intentionally do NOT equal
// the uploaded bytes.
const { test } = require('node:test');
const assert = require('node:assert');
const supertest = require('supertest');
const { resetTestDb, prisma, signAccessFor, getApp } = require('./helper');

// 1x1 transparent PNG. Buffer is small enough to ship inline.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

async function makeAdmin() {
  return prisma.user.create({
    data: {
      email: `admin-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.local`,
      name: 'Admin Test',
      passwordHash: 'x',
      role: 'ADMIN',
    },
  });
}

// Fetch a URL as raw bytes (supertest would otherwise try to parse
// the image body), so the test can assert on the served file itself.
function getBinary(app, path) {
  return supertest(app)
    .get(path)
    .buffer(true)
    .parse((res, cb) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
}

test('upload — returns an absolute URL built from request headers', async () => {
  await resetTestDb();
  const app = getApp();
  const admin = await makeAdmin();
  const token = signAccessFor(admin);

  // Simulate a proxied request: Render sits behind the app, so we
  // supply x-forwarded-* the same way Render does.
  const res = await supertest(app)
    .post('/api/products/upload')
    .set('Authorization', `Bearer ${token}`)
    .set('Host', 'yobou-api.onrender.com')
    .set('X-Forwarded-Proto', 'https')
    .set('X-Forwarded-Host', 'yobou-api.onrender.com')
    .attach('image', PNG_1X1, { filename: 'tiny.png', contentType: 'image/png' });

  assert.strictEqual(res.status, 200, `expected 200, got ${res.status}: ${JSON.stringify(res.body)}`);
  assert.ok(res.body.url, 'response should include a url');
  assert.match(res.body.url, /^https:\/\/yobou-api\.onrender\.com\/uploads\//,
    `url should be absolute and use x-forwarded-host; got: ${res.body.url}`);
});

test('upload — falls back to req.host when no forwarded headers are set', async () => {
  await resetTestDb();
  const app = getApp();
  const admin = await makeAdmin();
  const token = signAccessFor(admin);

  const res = await supertest(app)
    .post('/api/products/upload')
    .set('Authorization', `Bearer ${token}`)
    .set('Host', 'localhost:4000')
    .attach('image', PNG_1X1, { filename: 'tiny.png', contentType: 'image/png' });

  assert.strictEqual(res.status, 200);
  assert.match(res.body.url, /^https?:\/\/localhost:4000\/uploads\//,
    `url should be absolute using Host header; got: ${res.body.url}`);
});

test('upload — returned URL serves the uploaded file (not shadowed by product route)', async () => {
  await resetTestDb();
  const app = getApp();
  const admin = await makeAdmin();
  const token = signAccessFor(admin);

  const res = await supertest(app)
    .post('/api/products/upload')
    .set('Authorization', `Bearer ${token}`)
    .set('Host', 'localhost:4000')
    .attach('image', PNG_1X1, { filename: 'roundtrip.png', contentType: 'image/png' });

  assert.strictEqual(res.status, 200, `expected 200, got ${res.status}: ${JSON.stringify(res.body)}`);
  const url = new URL(res.body.url);
  // Uploads are re-encoded to WebP with a server-generated filename.
  assert.match(url.pathname, /^\/uploads\/.+\.webp$/,
    `url should point at a stored .webp file; got: ${url.pathname}`);

  // Hit the public uploads endpoint using the absolute URL the API
  // returned — proves the URL is reachable from a browser-like client
  // and is served as the image file, not shadowed by the product
  // route (which would answer JSON, e.g. { product } or NOT_FOUND).
  const fileRes = await getBinary(app, url.pathname);
  assert.strictEqual(fileRes.status, 200, `expected 200 from ${url.pathname}, got ${fileRes.status}`);
  assert.match(String(fileRes.headers['content-type'] || ''), /image\/webp/,
    `served file should be WebP; got content-type: ${fileRes.headers['content-type']}`);
  assert.ok(Buffer.isBuffer(fileRes.body) && fileRes.body.length > 12,
    'served body should be non-trivial image bytes');
  assert.strictEqual(fileRes.body.toString('ascii', 0, 4), 'RIFF',
    'served bytes should start with the RIFF magic');
  assert.strictEqual(fileRes.body.toString('ascii', 8, 12), 'WEBP',
    'served bytes should carry the WEBP magic');

  // The thumbnail variant returned alongside must resolve too.
  assert.ok(res.body.thumbUrl, 'response should include a thumbUrl');
  const thumbRes = await getBinary(app, new URL(res.body.thumbUrl).pathname);
  assert.strictEqual(thumbRes.status, 200,
    `expected 200 from thumbnail URL, got ${thumbRes.status}`);
  assert.strictEqual(thumbRes.body.toString('ascii', 8, 12), 'WEBP',
    'thumbnail should also be served as WebP');
});
