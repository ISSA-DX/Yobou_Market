const { test } = require('node:test');
const assert = require('node:assert');
const supertest = require('supertest');
const { request, resetTestDb, prisma, signAccessFor, getApp } = require('./helper');

async function makeUser(role) {
  return prisma.user.create({
    data: {
      email: `${role.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.local`,
      name: `${role} Test`,
      passwordHash: 'x',
      role,
    },
  });
}

const iso = (msFromNow) => new Date(Date.now() + msFromNow).toISOString();
const HOUR = 3600_000;
const slideBody = (over = {}) => ({
  type: 'lifestyle',
  titleFr: 'Le produit en usage',
  titleEn: 'The product in use',
  bodyFr: 'Chez vous, au quotidien',
  bodyEn: 'At home, every day',
  ctaFr: 'Découvrir',
  ctaEn: 'Discover',
  ...over,
});

test('home slides — empty catalogue: slides is [], no fake content', async () => {
  await resetTestDb();
  const app = getApp();
  const r = await request(app, 'GET', '/api/home');
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.deepStrictEqual(r.body.slides, []);
});

test('home slides — auto deal + new-arrival slides from real products only', async () => {
  await resetTestDb();
  const app = getApp();
  const deal = await prisma.product.create({
    data: {
      name: 'Riz parfumé 25kg', description: '', priceCents: 1000, compareAtPriceCents: 2000,
      category: 'Épicerie', status: 'LIVE', imageUrls: JSON.stringify(['/img/riz.jpg']),
      dealEndsAt: new Date(Date.now() + 5 * HOUR),
    },
  });
  const fresh = await prisma.product.create({
    data: {
      name: 'Huile 5L', description: '', priceCents: 500, category: 'Épicerie',
      status: 'LIVE', imageUrls: JSON.stringify(['/img/huile.jpg']),
    },
  });
  // Not live / expired deal: must never become an auto slide.
  await prisma.product.create({
    data: {
      name: 'Draft Deal', description: '', priceCents: 100, compareAtPriceCents: 1000,
      category: 'Épicerie', status: 'DRAFT',
    },
  });

  const home = (await request(app, 'GET', '/api/home')).body;
  assert.strictEqual(home.slides.length, 2, JSON.stringify(home.slides));
  const [dealSlide, newSlide] = home.slides;
  assert.strictEqual(dealSlide.id, `auto-deal-${deal.id}`);
  assert.strictEqual(dealSlide.type, 'deal');
  assert.strictEqual(dealSlide.titleFr, 'Riz parfumé 25kg');
  assert.strictEqual(dealSlide.titleEn, 'Riz parfumé 25kg');
  assert.match(dealSlide.bodyFr, /-50%/);
  assert.strictEqual(dealSlide.imageUrl, '/img/riz.jpg');
  assert.strictEqual(dealSlide.linkType, 'product');
  assert.strictEqual(dealSlide.linkId, deal.id);
  assert.strictEqual(dealSlide.to, `/product/${deal.id}`);
  assert.strictEqual(dealSlide.durationSec, 4);
  assert.ok(dealSlide.endsAt, 'real deal end drives the countdown');
  assert.strictEqual(newSlide.id, `auto-new-${fresh.id}`);
  assert.strictEqual(newSlide.type, 'new_arrivals');
  assert.strictEqual(newSlide.to, `/product/${fresh.id}`);
  assert.deepStrictEqual(home.slides.map((s) => s.sortOrder), [0, 1]);
});

test('home slides admin — CRUD, window, order, link resolution, validation, auth', async () => {
  await resetTestDb();
  const app = getApp();
  const admin = await makeUser('ADMIN');
  const t = signAccessFor(admin);
  const customerToken = signAccessFor(await makeUser('CUSTOMER'));
  const cat = await prisma.category.create({ data: { name: 'Téléphones', slug: 'telephones' } });

  // Auth: anonymous + non-admin are refused everywhere.
  assert.strictEqual((await request(app, 'GET', '/api/admin/home-slides')).status, 401);
  assert.strictEqual((await request(app, 'GET', '/api/admin/home-slides', { token: customerToken })).status, 403);
  assert.strictEqual((await request(app, 'POST', '/api/admin/home-slides', { token: customerToken, body: slideBody() })).status, 403);
  assert.strictEqual((await request(app, 'POST', '/api/admin/home-slides/reorder', { token: customerToken, body: { ids: ['x'] } })).status, 403);

  // Validation: FR+EN titles required, known type/linkType, sane dates,
  // safe image reference.
  assert.strictEqual((await request(app, 'POST', '/api/admin/home-slides', { token: t, body: slideBody({ titleFr: '' }) })).status, 400);
  assert.strictEqual((await request(app, 'POST', '/api/admin/home-slides', { token: t, body: slideBody({ titleEn: undefined }) })).status, 400);
  assert.strictEqual((await request(app, 'POST', '/api/admin/home-slides', { token: t, body: slideBody({ type: 'nope' }) })).status, 400);
  assert.strictEqual((await request(app, 'POST', '/api/admin/home-slides', { token: t, body: slideBody({ linkType: 'nope' }) })).status, 400);
  assert.strictEqual((await request(app, 'POST', '/api/admin/home-slides', {
    token: t, body: slideBody({ startsAt: iso(HOUR), endsAt: iso(-HOUR) }),
  })).status, 400);
  assert.strictEqual((await request(app, 'POST', '/api/admin/home-slides', {
    token: t, body: slideBody({ imageUrl: 'javascript:alert(1)' }),
  })).status, 400);

  // durationSec is clamped to 2..15, not rejected.
  const clamped = await request(app, 'POST', '/api/admin/home-slides', {
    token: t, body: slideBody({ durationSec: 99, sortOrder: 5 }),
  });
  assert.strictEqual(clamped.status, 201, JSON.stringify(clamped.body));
  assert.strictEqual(clamped.body.slide.durationSec, 15);
  assert.strictEqual(clamped.body.slide.createdBy, admin.id);
  assert.strictEqual(clamped.body.slide.to, '/categories');
  await request(app, 'DELETE', `/api/admin/home-slides/${clamped.body.slide.id}`, { token: t });
  const clampedLow = await request(app, 'POST', '/api/admin/home-slides', {
    token: t, body: slideBody({ durationSec: 1 }),
  });
  assert.strictEqual(clampedLow.body.slide.durationSec, 2);
  await request(app, 'DELETE', `/api/admin/home-slides/${clampedLow.body.slide.id}`, { token: t });

  // Link resolution: category id -> slug route, product, shop, deal,
  // safe page path, unsafe page path falls back.
  const mk = async (over) => {
    const r = await request(app, 'POST', '/api/admin/home-slides', { token: t, body: slideBody(over) });
    assert.strictEqual(r.status, 201, JSON.stringify(r.body));
    return r.body.slide;
  };
  const byCatId = await mk({ type: 'category_spotlight', linkType: 'category', linkId: cat.id, sortOrder: 0 });
  assert.strictEqual(byCatId.to, '/categories/telephones');
  const byCatSlug = await mk({ linkType: 'category', linkId: 'telephones', sortOrder: 1 });
  assert.strictEqual(byCatSlug.to, '/categories/telephones');
  const byProduct = await mk({ linkType: 'product', linkId: 'prod123', sortOrder: 2 });
  assert.strictEqual(byProduct.to, '/product/prod123');
  const byShop = await mk({ type: 'local_shops', linkType: 'shop', linkId: 'shop123', sortOrder: 3 });
  assert.strictEqual(byShop.to, '/stores/shop123');
  const byDeal = await mk({ type: 'deal', linkType: 'deal', linkId: 'deal123', sortOrder: 4 });
  assert.strictEqual(byDeal.to, '/home');
  const byPage = await mk({ type: 'trust_cod', linkType: 'page', linkId: '/help', sortOrder: 5 });
  assert.strictEqual(byPage.to, '/help');
  const unsafePage = await mk({ linkType: 'page', linkId: '//evil.example', sortOrder: 6 });
  assert.strictEqual(unsafePage.to, '/categories');
  const relativePage = await mk({ linkType: 'page', linkId: 'help', sortOrder: 7 });
  assert.strictEqual(relativePage.to, '/categories');

  // Inactive / out-of-window slides are admin-visible but not served.
  const inactive = await mk({ isActive: false, sortOrder: 8 });
  const future = await mk({ startsAt: iso(HOUR), sortOrder: 9 });
  const expired = await mk({ endsAt: iso(-HOUR), sortOrder: 10 });

  let home = (await request(app, 'GET', '/api/home')).body;
  assert.deepStrictEqual(
    home.slides.map((s) => s.id),
    [byCatId.id, byCatSlug.id, byProduct.id, byShop.id, byDeal.id, byPage.id, unsafePage.id, relativePage.id]
  );
  for (const s of home.slides) {
    assert.ok(s.titleFr && s.titleEn && s.to && s.durationSec >= 2 && s.durationSec <= 15);
  }

  const adminList = await request(app, 'GET', '/api/admin/home-slides', { token: t });
  assert.strictEqual(adminList.body.slides.length, 11);
  assert.strictEqual(adminList.body.slides.find((s) => s.id === inactive.id).isActive, false);

  // Reorder + unknown/duplicate ids.
  const reordered = await request(app, 'POST', '/api/admin/home-slides/reorder', {
    token: t, body: { ids: [byProduct.id, byCatId.id] },
  });
  assert.strictEqual(reordered.status, 200, JSON.stringify(reordered.body));
  assert.strictEqual(reordered.body.slides[0].id, byProduct.id);
  assert.strictEqual((await request(app, 'POST', '/api/admin/home-slides/reorder', { token: t, body: { ids: [byProduct.id, byProduct.id] } })).status, 400);
  assert.strictEqual((await request(app, 'POST', '/api/admin/home-slides/reorder', { token: t, body: { ids: ['missing'] } })).status, 400);
  home = (await request(app, 'GET', '/api/home')).body;
  assert.strictEqual(home.slides[0].id, byProduct.id);

  // Patch: activate the future slide by clearing its start; merged
  // date window is validated; unknown id 404s.
  const patched = await request(app, 'PATCH', `/api/admin/home-slides/${future.id}`, {
    token: t, body: { startsAt: null, titleFr: 'Bientôt', durationSec: 6 },
  });
  assert.strictEqual(patched.status, 200, JSON.stringify(patched.body));
  assert.strictEqual(patched.body.slide.titleFr, 'Bientôt');
  assert.strictEqual(patched.body.slide.durationSec, 6);
  assert.strictEqual((await request(app, 'PATCH', `/api/admin/home-slides/${expired.id}`, {
    token: t, body: { startsAt: iso(HOUR) },
  })).status, 400);
  assert.strictEqual((await request(app, 'PATCH', '/api/admin/home-slides/missing', { token: t, body: { isActive: false } })).status, 404);
  assert.strictEqual((await request(app, 'PATCH', `/api/admin/home-slides/${future.id}`, { token: t, body: {} })).status, 400);

  // Delete + repeat delete 404.
  assert.strictEqual((await request(app, 'DELETE', `/api/admin/home-slides/${inactive.id}`, { token: t })).status, 200);
  assert.strictEqual((await request(app, 'DELETE', `/api/admin/home-slides/${inactive.id}`, { token: t })).status, 404);

  // Audit trail recorded the writes.
  const auditCount = await prisma.adminAuditLog.count({
    where: { actorId: admin.id, entityType: 'HomeSlide' },
  });
  assert.ok(auditCount >= 10, `audit entries: ${auditCount}`);
});

test('home slides admin — image upload reuses the hardened pipeline', async () => {
  await resetTestDb();
  const app = getApp();
  const t = signAccessFor(await makeUser('ADMIN'));
  const customerToken = signAccessFor(await makeUser('CUSTOMER'));
  const PNG_1X1 = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64'
  );

  const forbidden = await supertest(app)
    .post('/api/admin/home-slides/upload')
    .set('Authorization', `Bearer ${customerToken}`)
    .attach('image', PNG_1X1, 'slide.png');
  assert.strictEqual(forbidden.status, 403);

  const res = await supertest(app)
    .post('/api/admin/home-slides/upload')
    .set('Authorization', `Bearer ${t}`)
    .set('Host', 'yobou-api.onrender.com')
    .set('x-forwarded-proto', 'https')
    .attach('image', PNG_1X1, 'slide.png');
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  assert.match(res.body.url, /^https:\/\/yobou-api\.onrender\.com\/uploads\/.+\.webp$/);
  assert.strictEqual(res.body.imageUrl, res.body.url);
  assert.ok(res.body.thumbUrl);

  // The uploaded URL is accepted as a slide imageUrl.
  const created = await request(app, 'POST', '/api/admin/home-slides', {
    token: t, body: slideBody({ imageUrl: res.body.url }),
  });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));
  assert.strictEqual(created.body.slide.imageUrl, res.body.url);

  // Non-image bytes are rejected by magic-byte sniffing.
  const bad = await supertest(app)
    .post('/api/admin/home-slides/upload')
    .set('Authorization', `Bearer ${t}`)
    .attach('image', Buffer.from('<svg onload=alert(1)>'), 'slide.svg');
  assert.strictEqual(bad.status, 400);
});
