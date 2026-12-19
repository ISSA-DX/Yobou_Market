// Traditional-clothing variants (READY_MADE / FABRIC): material,
// quality tier, per-variant whole-FCFA price, active flag and SKU on
// ProductVariant; productKind on Product; variant pricing in cart and
// orders; inactive variants cannot be carted or ordered.
const { test } = require('node:test');
const assert = require('node:assert');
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

async function makeApprovedVendor() {
  const user = await makeUser('VENDOR');
  const vendor = await prisma.vendor.create({
    data: {
      userId: user.id, businessName: 'Tissu Co', phone: '+22370000000',
      status: 'APPROVED', approvedAt: new Date(),
    },
  });
  return { vendor, token: signAccessFor(user) };
}

const boubouBody = {
  name: 'Grand boubou', description: '', priceCents: 25000,
  category: 'Traditional Wear', productKind: 'READY_MADE', audience: 'adult', gender: 'male', stock: 0,
  variants: [
    { color: 'Blanc', size: 'L', material: 'Bazin riche', quality: 'premium', priceCents: 45000, sku: 'BB-L-PREM', stock: 3 },
    { color: 'Blanc', size: 'L', material: 'Bazin riche', quality: 'standard', stock: 5 },
    { color: 'Bleu', size: 'M', material: 'Coton', quality: 'medium', priceCents: 30000, active: false, stock: 7 },
  ],
};

test('clothes — admin create READY_MADE keeps material/quality/price/sku; inactive stock excluded', async () => {
  await resetTestDb();
  const app = getApp();
  const token = signAccessFor(await makeUser('ADMIN'));

  const res = await request(app, 'POST', '/api/products/admin', { token, body: boubouBody });
  assert.strictEqual(res.status, 201, JSON.stringify(res.body));
  assert.strictEqual(res.body.product.productKind, 'READY_MADE');
  assert.strictEqual(res.body.product.audience, 'adult');
  assert.strictEqual(res.body.product.gender, 'male');
  // Same colour+size in two quality tiers is two rows; inactive stock (7)
  // is not sellable, so Product.stock = 3 + 5.
  assert.strictEqual(res.body.product.variants.length, 3);
  assert.strictEqual(res.body.product.stock, 8);
  const premium = res.body.product.variants.find((v) => v.quality === 'premium');
  assert.deepStrictEqual(
    { material: premium.material, priceCents: premium.priceCents, active: premium.active, sku: premium.sku },
    { material: 'Bazin riche', priceCents: 45000, active: true, sku: 'BB-L-PREM' });
  const standard = res.body.product.variants.find((v) => v.quality === 'standard');
  assert.strictEqual(standard.priceCents, null, 'null variant price = product price');
  assert.strictEqual(standard.sku, null);

  const get = await request(app, 'GET', `/api/products/${res.body.product.id}`, {});
  assert.strictEqual(get.status, 200);
  assert.strictEqual(get.body.product.productKind, 'READY_MADE');
  assert.strictEqual(get.body.product.variants.find((v) => v.quality === 'medium').active, false);

  // Demographics filters on the public list.
  const filtered = await request(app, 'GET', '/api/products?audience=adult&gender=male', {});
  assert.strictEqual(filtered.status, 200);
  assert.ok(filtered.body.products.some((p) => p.id === res.body.product.id));
  const none = await request(app, 'GET', '/api/products?audience=children', {});
  assert.ok(!none.body.products.some((p) => p.id === res.body.product.id));
  const badFilter = await request(app, 'GET', '/api/products?audience=baby', {});
  assert.strictEqual(badFilter.status, 400);
});

test('clothes — defaults: STANDARD kind and empty clothes fields on plain variants', async () => {
  await resetTestDb();
  const app = getApp();
  const token = signAccessFor(await makeUser('ADMIN'));
  const res = await request(app, 'POST', '/api/products/admin', {
    token,
    body: {
      name: 'Tee', description: '', priceCents: 5000, category: 'Apparel', stock: 0,
      variants: [{ color: 'Black', size: 'M', stock: 2 }],
    },
  });
  assert.strictEqual(res.status, 201, JSON.stringify(res.body));
  assert.strictEqual(res.body.product.productKind, 'STANDARD');
  assert.strictEqual(res.body.product.audience, '');
  assert.strictEqual(res.body.product.gender, '');
  const [v] = res.body.product.variants;
  assert.deepStrictEqual(
    { material: v.material, quality: v.quality, priceCents: v.priceCents, active: v.active, sku: v.sku },
    { material: '', quality: '', priceCents: null, active: true, sku: null });
});

test('clothes — duplicate colour/size/material/quality and invalid values are rejected', async () => {
  await resetTestDb();
  const app = getApp();
  const token = signAccessFor(await makeUser('ADMIN'));
  const base = { name: 'X', description: '', priceCents: 1000, category: 'Traditional Wear', stock: 0 };

  const dup = await request(app, 'POST', '/api/products/admin', {
    token,
    body: { ...base, variants: [
      { color: 'Blanc', size: 'L', material: 'Bazin', quality: 'premium', stock: 1 },
      { color: ' blanc ', size: 'l', material: 'bazin', quality: 'PREMIUM', stock: 1 },
    ] },
  });
  assert.strictEqual(dup.status, 400, JSON.stringify(dup.body));

  for (const body of [
    { ...base, productKind: 'TAILORED' },
    { ...base, audience: 'baby' },
    { ...base, gender: 'other' },
    { ...base, variants: [{ color: 'A', size: 'L', quality: 'x'.repeat(41), stock: 1 }] },
    { ...base, variants: [{ color: 'A', size: 'L', material: 'x'.repeat(61), stock: 1 }] },
    { ...base, variants: [{ color: 'A', size: 'L', priceCents: -5, stock: 1 }] },
    { ...base, variants: [{ color: 'A', size: 'L', priceCents: 99.5, stock: 1 }] },
  ]) {
    const res = await request(app, 'POST', '/api/products/admin', { token, body });
    assert.strictEqual(res.status, 400, JSON.stringify(res.body));
    assert.strictEqual(res.body.error, 'INVALID_INPUT');
  }
});

test('clothes — vendor FABRIC create + kind update flow through product changes', async () => {
  await resetTestDb();
  const app = getApp();
  const { token: vToken } = await makeApprovedVendor();
  const aToken = signAccessFor(await makeUser('ADMIN'));

  const submit = await request(app, 'POST', '/api/product-changes', {
    token: vToken,
    body: {
      action: 'CREATE', name: 'Bazin riche', description: '', priceCents: 8000,
      category: 'Traditional Wear', productKind: 'FABRIC', audience: 'teenager', gender: 'female', stock: 0,
      variants: [
        { color: 'Or', size: '3m', material: 'Bazin', quality: 'premium', priceCents: 24000, stock: 4 },
        { color: 'Or', size: '6m', material: 'Bazin', quality: 'premium', priceCents: 45000, stock: 2 },
      ],
    },
  });
  assert.strictEqual(submit.status, 201, JSON.stringify(submit.body));
  assert.strictEqual(submit.body.change.proposedProductKind, 'FABRIC');
  assert.strictEqual(submit.body.change.proposedVariants[0].material, 'Bazin');

  const approve = await request(app, 'POST', `/api/product-changes/${submit.body.change.id}/approve`, { token: aToken, body: {} });
  assert.strictEqual(approve.status, 200, JSON.stringify(approve.body));
  const created = await prisma.product.findFirst({ where: { name: 'Bazin riche' }, include: { variants: true } });
  assert.strictEqual(created.productKind, 'FABRIC');
  assert.strictEqual(created.audience, 'teenager');
  assert.strictEqual(created.gender, 'female');
  assert.strictEqual(created.stock, 6);
  assert.strictEqual(created.variants.find((v) => v.size === '6m').priceCents, 45000);

  // Vendor PATCH (products route) proposing only a kind change.
  const patch = await request(app, 'PATCH', `/api/products/${created.id}`, {
    token: vToken, body: { productKind: 'READY_MADE', audience: 'children', gender: 'unisex' },
  });
  assert.strictEqual(patch.status, 202, JSON.stringify(patch.body));
  assert.strictEqual(patch.body.change.proposedProductKind, 'READY_MADE');
  const approve2 = await request(app, 'POST', `/api/product-changes/${patch.body.change.id}/approve`, { token: aToken, body: {} });
  assert.strictEqual(approve2.status, 200, JSON.stringify(approve2.body));
  const after = await prisma.product.findUnique({ where: { id: created.id } });
  assert.strictEqual(after.productKind, 'READY_MADE');
  assert.strictEqual(after.audience, 'children');
  assert.strictEqual(after.gender, 'unisex');
});

test('clothes — cart + order use variant price, snapshot label; inactive cannot be carted/ordered', async () => {
  await resetTestDb();
  const app = getApp();
  const aToken = signAccessFor(await makeUser('ADMIN'));
  const created = await request(app, 'POST', '/api/products/admin', { token: aToken, body: boubouBody });
  const product = created.body.product;
  const premium = product.variants.find((v) => v.quality === 'premium');
  const standard = product.variants.find((v) => v.quality === 'standard');
  const inactive = product.variants.find((v) => v.active === false);

  const customer = await makeUser('CUSTOMER');
  const cToken = signAccessFor(customer);
  const address = await prisma.address.create({
    data: { userId: customer.id, phone: '70000000', quartier: 'Test', line1: 'Rue 1', city: 'Bamako', state: 'ML', postal: '00000' },
  });

  // Inactive variant cannot be carted.
  const bad = await request(app, 'POST', '/api/cart', {
    token: cToken, body: { productId: product.id, variantId: inactive.id, quantity: 1 },
  });
  assert.strictEqual(bad.status, 400);
  assert.strictEqual(bad.body.error, 'VARIANT_NOT_AVAILABLE');

  // 2 × premium (45000) + 1 × standard (product price 25000) = 115000.
  await request(app, 'POST', '/api/cart', { token: cToken, body: { productId: product.id, variantId: premium.id, quantity: 2 } });
  await request(app, 'POST', '/api/cart', { token: cToken, body: { productId: product.id, variantId: standard.id, quantity: 1 } });
  const cart = await request(app, 'GET', '/api/cart', { token: cToken });
  assert.strictEqual(cart.body.subtotalCents, 115000);
  assert.strictEqual(cart.body.items.find((i) => i.variantId === premium.id).unitPriceCents, 45000);
  assert.strictEqual(cart.body.items.find((i) => i.variantId === standard.id).unitPriceCents, 25000);

  const order = await request(app, 'POST', '/api/orders', {
    token: cToken, body: { addressId: address.id, paymentMethod: 'COD' },
  });
  assert.strictEqual(order.status, 201, JSON.stringify(order.body));
  assert.strictEqual(order.body.order.subtotalCents, 115000);
  assert.strictEqual(order.body.order.totalCents, 115000);
  const premiumItem = order.body.order.items.find((i) => i.variantId === premium.id);
  assert.strictEqual(premiumItem.priceCents, 45000, 'order item snapshots variant price');
  assert.strictEqual(premiumItem.variantLabel, 'Blanc · L · Bazin riche · premium');
  const standardItem = order.body.order.items.find((i) => i.variantId === standard.id);
  assert.strictEqual(standardItem.priceCents, 25000, 'null variant price snapshots product price');

  // Deactivating a carted variant blocks checkout.
  await request(app, 'POST', '/api/cart', { token: cToken, body: { productId: product.id, variantId: standard.id, quantity: 1 } });
  await prisma.productVariant.update({ where: { id: standard.id }, data: { active: false } });
  const blocked = await request(app, 'POST', '/api/orders', {
    token: cToken, body: { addressId: address.id, paymentMethod: 'COD' },
  });
  assert.strictEqual(blocked.status, 400);
  assert.strictEqual(blocked.body.error, 'VARIANT_NOT_AVAILABLE');
});
