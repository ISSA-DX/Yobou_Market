// What the voice assistant can DO, in one place. dialogue.js decides, this
// file performs: `perform(action)` → { ok, basket, order?, error?, available? }.
//   createApiShop   the real basket and orders (same endpoints as the screens)
//   createDemoShop  in memory, for the sample catalogue — never a real order
import { habits } from './foresee.js';
import { sellableVariants, stockState, parsePhone, norm } from './dialogue.js';

const lineKey = (productId, variantId) => `${productId}/${variantId || ''}`;
const signature = (basket) => basket.map((i) => `${i.key}x${i.qty}@${i.priceCents}`).sort().join('|');
const newKey = () => globalThis.crypto?.randomUUID?.() || `voice-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

export function toLine(item) {
  const label = [item.variant?.color, item.variant?.size].filter(Boolean).join(' ');
  return {
    key: lineKey(item.productId, item.variantId), productId: item.productId, variantId: item.variantId || null,
    name: label ? `${item.product.name} ${label}` : item.product.name,
    qty: item.quantity, priceCents: item.unitPriceCents ?? item.product.priceCents, product: item.product,
  };
}

/** @param api the app's fetch wrapper  @param ensureSession silent guest sign-in */
export function createApiShop({ api, ensureSession, onBasketChange = () => {} }) {
  const before = new Map(); // quantity of each line before the assistant touched it
  // The order being sent. While `unsure` (the network dropped before the answer)
  // it may or may not exist: the same key lets the server tell us, so a
  // retry never orders twice and a cancel never leaves an order behind.
  let attempt = null; // { key, sig, body, unsure }

  async function basket() {
    const { items } = await api('/api/cart');
    return items.filter((i) => i.selectedForCheckout !== false).map(toLine);
  }
  const setLine = (line, quantity) => api(`/api/cart/${line.productId}`, { method: 'PATCH', body: { quantity, variantId: line.variantId || undefined } });
  const fail = async (err, action) => ({
    ok: false, error: err?.data?.error || err?.code || 'PROBLEM', available: err?.data?.available,
    // After an order with an unknown outcome, keep what the customer heard.
    basket: action.act === 'placeOrder' && attempt?.unsure ? undefined : await basket().catch(() => undefined),
  });
  async function send() {
    try {
      const { order } = await api('/api/orders', {
        method: 'POST', headers: { 'Idempotency-Key': attempt.key }, retryNetwork: true, body: attempt.body,
      });
      attempt = null; before.clear();
      return order;
    } catch (err) {
      attempt.unsure = !err.status;
      throw err;
    }
  }

  async function addressFor(phone, quartier) {
    const { addresses } = await api('/api/addresses');
    const same = addresses.find((a) => parsePhone(a.phone) === phone && norm(a.quartier) === norm(quartier));
    if (same) return same;
    const { address } = await api('/api/addresses', {
      method: 'POST',
      // The courier calls the phone; the spoken place (quartier + landmark)
      // is kept word for word. City defaults to the launch city.
      body: { phone, quartier: quartier.slice(0, 120), line1: quartier.slice(0, 300), city: 'Bamako', state: 'Bamako', postal: '-', isDefault: addresses.length === 0 },
    });
    return address;
  }

  const actions = {
    async addToCart({ product, variant, qty }) {
      const key = lineKey(product.id, variant?.id);
      const had = (await basket()).find((i) => i.key === key)?.qty || 0;
      const { item } = await api('/api/cart', { method: 'POST', body: { productId: product.id, variantId: variant?.id, quantity: qty } });
      if (!before.has(key)) before.set(key, had);
      // The row was put aside "for later" earlier: they want it now.
      if (item.selectedForCheckout === false) await api(`/api/cart/items/${item.id}`, { method: 'PATCH', body: { selected: true } });
    },
    readBasket: async () => {},
    setQty: ({ item, qty }) => setLine(item, qty),
    removeItem: ({ item }) => setLine(item, 0),
    // Cancelling undoes what was added by voice; things the customer had
    // put in the basket before this conversation stay.
    async clearBasket() {
      const now = await basket();
      if (attempt?.unsure && now.length === 0) {
        const order = await send().catch((err) => { if (err.status) return null; throw err; });
        if (order) await actions.cancelOrder({ orderId: order.id });
        attempt = null;
      }
      for (const line of now) if (before.has(line.key)) await setLine(line, Math.min(line.qty, before.get(line.key)));
      before.clear();
    },
    async placeOrder({ phone, quartier, heard }) {
      const now = await basket();
      const sig = `${signature(heard)}#${phone}#${quartier}`;
      const resend = attempt?.unsure && attempt.sig === sig;
      if (!(resend && now.length === 0) && signature(now) !== signature(heard)) return { ok: false, error: 'BASKET_CHANGED', basket: now };
      if (!resend) {
        const address = await addressFor(phone, quartier);
        attempt = { sig, key: newKey(), body: { addressId: address.id, paymentMethod: 'COD' } };
      }
      return { ok: true, order: await send() };
    },
    /** Where the latest order is, from the server — never guessed. */
    async orderStatus() { return { ok: true, status: (await api('/api/orders?limit=1')).orders?.[0]?.status || null }; },
    async cancelOrder({ orderId }) { await api(`/api/orders/${orderId}/cancel`, { method: 'POST', body: {} }); },
  };

  return {
    basket,
    async perform(action) {
      try {
        if (!(await ensureSession())) return { ok: false, error: 'NETWORK_ERROR' };
        const done = (await actions[action.act](action)) || { ok: true };
        const after = done.basket || await basket();
        onBasketChange(after);
        return { ...done, basket: after };
      } catch (err) {
        return fail(err, action);
      }
    },
    /** Learns from their orders: { usual: { product, qty } | null, onTheWay, with }. */
    async foresee() {
      try {
        const h = habits((await api('/api/orders?limit=40')).orders);
        const product = h.usual && (await api(`/api/products/${h.usual.id}`).catch(() => ({}))).product; // with today's sizes and stock
        const qty = product && product.stock > 0 ? Math.min(h.usual.qty, product.stock) : h.usual?.qty;
        return { ...h, usual: product && product.active !== false && stockState(product) !== 'out' ? { product, qty } : null };
      } catch { return { usual: null, onTheWay: null, with: () => [] }; }
    },
    /** Phone and place from the last order, so nobody has to say them twice. */
    async knownContact() {
      try {
        const { addresses } = await api('/api/addresses');
        const a = addresses.find((x) => parsePhone(x.phone || '').length === 8 && x.quartier);
        return a ? { phone: parsePhone(a.phone), quartier: a.quartier } : {};
      } catch { return {}; }
    },
  };
}

export function createDemoShop({ delay = 0 } = {}) {
  let lines = [];
  const actions = {
    addToCart({ product, variant, qty }) {
      const key = lineKey(product.id, variant?.id);
      const line = lines.find((i) => i.key === key);
      const max = variant?.stock ?? product.stock ?? 99;
      if ((line?.qty || 0) + qty > max) return { ok: false, error: 'INSUFFICIENT_STOCK', available: max };
      const label = variant && sellableVariants(product).find((v) => v.id === variant.id)?.label;
      lines = line ? lines.map((i) => (i === line ? { ...i, qty: i.qty + qty } : i)) : [...lines, {
        key, productId: product.id, variantId: variant?.id || null, name: label ? `${product.name} ${label}` : product.name,
        qty, priceCents: variant?.priceCents ?? product.priceCents, product,
      }];
      return null;
    },
    readBasket: () => null,
    setQty: ({ item, qty }) => { lines = lines.map((i) => (i.key === item.key ? { ...i, qty } : i)); },
    removeItem: ({ item }) => { lines = lines.filter((i) => i.key !== item.key); },
    clearBasket: () => { lines = []; },
    placeOrder: () => { lines = []; return { ok: true, demo: true }; },
    cancelOrder: () => null,
    orderStatus: () => ({ status: null }),
  };
  return {
    basket: async () => lines,
    knownContact: async () => ({}),
    foresee: async () => ({ usual: null, onTheWay: null, with: () => [] }),
    async perform(action) {
      if (delay) await new Promise((r) => setTimeout(r, delay));
      return { ok: true, ...(actions[action.act](action) || {}), basket: lines };
    },
  };
}
