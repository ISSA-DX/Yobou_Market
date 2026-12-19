const { test } = require('node:test');
const assert = require('node:assert');
const { resetTestDb, prisma } = require('./helper');

let n = 0;
const mkUser = (role = 'CUSTOMER') => prisma.user.create({
  data: { email: `dbms${++n}-${Date.now()}@test.local`, name: 'T', passwordHash: 'x', role },
});

test('DBMS V2 — financial history cannot be cascade-erased (Restrict)', async () => {
  await resetTestDb();
  const vu = await mkUser('VENDOR');
  const vendor = await prisma.vendor.create({ data: { userId: vu.id, businessName: 'A', phone: '1', status: 'APPROVED' } });
  await prisma.vendorLedger.create({ data: { vendorId: vendor.id, kind: 'EARNING', amountCents: 100 } });
  await assert.rejects(prisma.vendor.delete({ where: { id: vendor.id } }));
  const customer = await mkUser();
  const addr = await prisma.address.create({ data: { userId: customer.id, phone: '70000000', quartier: 'Test', line1: 'x', city: 'x', state: 'x', postal: 'x' } });
  const order = await prisma.order.create({ data: { userId: customer.id, addressId: addr.id, totalCents: 100, paymentMethod: 'COD' } });
  await prisma.refund.create({ data: { orderId: order.id, requestedById: customer.id, reason: 'r', amountCents: 50 } });
  await assert.rejects(prisma.order.delete({ where: { id: order.id } }));
});

test('DBMS V2 — ledger order/payout and mobile-money user are real FKs; providerTxnId unique', async () => {
  await resetTestDb();
  const vu = await mkUser('VENDOR');
  const vendor = await prisma.vendor.create({ data: { userId: vu.id, businessName: 'A', phone: '1' } });
  await assert.rejects(prisma.vendorLedger.create({ data: { vendorId: vendor.id, kind: 'EARNING', amountCents: 1, orderId: 'missing' } }));
  const customer = await mkUser();
  const addr = await prisma.address.create({ data: { userId: customer.id, phone: '70000000', quartier: 'Test', line1: 'x', city: 'x', state: 'x', postal: 'x' } });
  const order = await prisma.order.create({ data: { userId: customer.id, addressId: addr.id, totalCents: 100, paymentMethod: 'COD' } });
  const base = { orderId: order.id, userId: customer.id, provider: 'X', country: 'ML', amountCents: 100, maskedPhone: '***', providerTxnId: 'txn-1' };
  await prisma.mobileMoneyTxn.create({ data: base });
  await assert.rejects(prisma.mobileMoneyTxn.create({ data: base }));
  await assert.rejects(prisma.mobileMoneyTxn.create({ data: { ...base, providerTxnId: 'txn-2', userId: 'missing' } }));
});

test('DBMS V2 — cart one line per product without variant; variant SKU unique', async () => {
  await resetTestDb();
  const customer = await mkUser();
  const product = await prisma.product.create({ data: { name: 'P', description: '', priceCents: 100, category: 'C', imageUrls: '[]', stock: 9 } });
  await prisma.cartItem.create({ data: { userId: customer.id, productId: product.id, quantity: 1 } });
  await assert.rejects(prisma.cartItem.create({ data: { userId: customer.id, productId: product.id, quantity: 1 } }));
  await prisma.productVariant.create({ data: { productId: product.id, color: 'Noir', size: 'M', sku: 'SKU-1' } });
  await assert.rejects(prisma.productVariant.create({ data: { productId: product.id, color: 'Blanc', size: 'M', sku: 'SKU-1' } }));
  // multiple NULL skus remain allowed
  await prisma.productVariant.create({ data: { productId: product.id, color: 'Rouge', size: 'M' } });
  await prisma.productVariant.create({ data: { productId: product.id, color: 'Vert', size: 'M' } });
});
