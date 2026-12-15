const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const supertest = require('supertest');
const { getApp } = require('./helper');

describe('CORS preflight', () => {
  it('allows Capacitor WebView cache headers for the shopper app', async () => {
    const app = getApp();
    const res = await supertest(app)
      .options('/api/auth/login')
      .set('Origin', 'https://localhost')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type,cache-control,pragma')
      .expect(204);

    assert.equal(res.headers['access-control-allow-origin'], 'https://localhost');
    assert.match(res.headers['access-control-allow-headers'], /Cache-Control/i);
    assert.match(res.headers['access-control-allow-headers'], /Pragma/i);
  });

  it('allows Cloudflare Pages admin production and preview origins', async () => {
    const app = getApp();
    for (const origin of ['https://yobou-admin.pages.dev', 'https://abc123.yobou-admin.pages.dev']) {
      const res = await supertest(app).options('/api/auth/login')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'POST')
        .expect(204);
      assert.equal(res.headers['access-control-allow-origin'], origin);
      assert.equal(res.headers['access-control-allow-credentials'], 'true');
    }
  });

  it('still blocks unrelated origins', async () => {
    const app = getApp();
    await supertest(app).options('/api/auth/login')
      .set('Origin', 'https://evil-yobou-admin.pages.dev.example.com')
      .set('Access-Control-Request-Method', 'POST')
      .expect(403);
  });
});
