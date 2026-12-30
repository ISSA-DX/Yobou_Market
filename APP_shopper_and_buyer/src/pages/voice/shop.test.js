import test from 'node:test';
import assert from 'node:assert/strict';
import { createApiShop, createDemoShop } from './shop.js';

const RIZ = { id: 'riz', name: 'Riz', priceCents: 1000 };
// A tiny server: the parts of /api/cart, /api/addresses and /api/orders used here.
function server({ cart = [], addresses = [] } = {}) {
  const db = { cart, addresses, orders: new Map(), dropNextOrderReply: false };
  const api = async (path, { method = 'GET', body, headers = {} } = {}) => {
    if (path === '/api/cart' && method === 'GET') return { items: db.cart.map((i) => ({ ...i, product: RIZ, unitPriceCents: i.price ?? 1000 })) };
    if (path === '/api/cart') {
      let row = db.cart.find((i) => i.productId === body.productId);
      if (row) row.quantity += body.quantity; else db.cart.push(row = { id: 'c1', productId: body.productId, variantId: null, quantity: body.quantity });
      return { item: row };
    }
    if (path.startsWith('/api/cart/items/')) { db.cart.find((i) => path.endsWith(i.id)).selectedForCheckout = body.selected; return {}; }
    if (path.startsWith('/api/cart/')) {
      if (body.quantity === 0) db.cart = db.cart.filter((i) => !path.endsWith(i.productId)); else db.cart.find((i) => path.endsWith(i.productId)).quantity = body.quantity;
      return {};
    }
    if (path === '/api/addresses' && method === 'GET') return { addresses: db.addresses };
    if (path === '/api/addresses') { const address = { id: `a${db.addresses.length}`, ...body }; db.addresses.push(address); return { address }; }
    if (path === '/api/orders') {
      const key = headers['Idempotency-Key'];
      if (!db.orders.has(key)) { db.orders.set(key, { id: `o${db.orders.size}`, ...body }); }
      db.cart = [];
      if (db.dropNextOrderReply) { db.dropNextOrderReply = false; throw Object.assign(new Error('x'), { code: 'NETWORK_ERROR' }); }
      return { order: db.orders.get(key) };
    }
    if (path.endsWith('/cancel')) { db.cancelled = path.split('/')[3]; return {}; }
    throw new Error(`${method} ${path}`);
  };
  return { db, shop: createApiShop({ api, ensureSession: async () => ({ id: 'guest' }) }) };
}
const order = (shop, heard) => shop.perform({ act: 'placeOrder', phone: '70123456', quartier: 'Kalaban', heard });

test('shop: add, then order with the spoken phone and place', async () => {
  const { db, shop } = server();
  const { basket } = await shop.perform({ act: 'addToCart', product: RIZ, qty: 2 });
  assert.deepEqual(basket.map((i) => [i.name, i.qty]), [['Riz', 2]]);
  const r = await order(shop, basket);
  assert.equal(r.ok, true); assert.deepEqual(r.basket, []);
  assert.deepEqual([db.addresses[0].phone, db.addresses[0].quartier], ['70123456', 'Kalaban']);
});
test('shop: a lost answer then a retry never places two orders', async () => {
  const { db, shop } = server();
  const { basket } = await shop.perform({ act: 'addToCart', product: RIZ, qty: 1 });
  db.dropNextOrderReply = true;
  assert.equal((await order(shop, basket)).error, 'NETWORK_ERROR');
  assert.equal((await order(shop, basket)).ok, true);
  assert.equal(db.orders.size, 1); assert.equal(db.addresses.length, 1);
});
test('shop: "cancel" after a lost answer also cancels the order that went through', async () => {
  const { db, shop } = server();
  const { basket } = await shop.perform({ act: 'addToCart', product: RIZ, qty: 1 });
  db.dropNextOrderReply = true;
  await order(shop, basket);
  assert.equal((await shop.perform({ act: 'clearBasket' })).ok, true);
  assert.equal(db.cancelled, 'o0');
});
test('shop: price changed after the read-back → nothing ordered', async () => {
  const { db, shop } = server();
  const { basket } = await shop.perform({ act: 'addToCart', product: RIZ, qty: 1 });
  db.cart[0].price = 1500;
  const r = await order(shop, basket);
  assert.equal(r.error, 'BASKET_CHANGED'); assert.equal(r.basket[0].priceCents, 1500); assert.equal(db.orders.size, 0);
});
test('shop: cancel undoes voice additions only; put-aside items come back when asked for', async () => {
  const { db, shop } = server({ cart: [{ id: 'c1', productId: 'riz', variantId: null, quantity: 3 }] });
  await shop.perform({ act: 'addToCart', product: RIZ, qty: 2 });
  assert.equal(db.cart[0].quantity, 5);
  await shop.perform({ act: 'clearBasket' });
  assert.equal(db.cart[0].quantity, 3);
  db.cart[0].selectedForCheckout = false;
  assert.equal((await shop.perform({ act: 'addToCart', product: RIZ, qty: 1 })).basket.length, 1);
});
test('demo shop never reports a real order', async () => {
  const shop = createDemoShop();
  await shop.perform({ act: 'addToCart', product: RIZ, qty: 1 });
  const r = await shop.perform({ act: 'placeOrder' });
  assert.equal(r.demo, true); assert.equal(r.order, undefined);
});
