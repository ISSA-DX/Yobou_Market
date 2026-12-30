// If the screen closes in the middle (a call, no battery, a tired finger),
// Kan goes on where they stopped. The basket itself is on the server; here is
// only the talk: phone, place, and what they were choosing. Two hours, on this
// phone only, gone as soon as the order is sent or cancelled.
const KEY = 'yobou:kan-talk'; const HOURS = 2;
const OVER = ['ordered', 'done', 'cancelled', 'bye', 'cancelOrderAsk'];
const CHOOSING = ['results', 'variant', 'qty'];

export function remember(s, store = globalThis.localStorage, now = Date.now()) {
  try {
    if (OVER.includes(s.step)) { store.removeItem(KEY); return; }
    if (!s.greeted || s.step === 'acting') return;
    store.setItem(KEY, JSON.stringify({ at: now, step: s.step, phone: s.phone, quartier: s.quartier, slow: s.slow,
      product: s.product?.id, results: CHOOSING.includes(s.step) ? s.results.slice(0, 3).map((p) => p.id) : [] }));
  } catch { /* private mode */ }
}

/** @param products today's catalogue: prices always come from there. */
export function recall(products = [], store = globalThis.localStorage, now = Date.now()) {
  try {
    const m = JSON.parse(store.getItem(KEY) || 'null');
    if (!m || now - m.at > HOURS * 3600e3) return {};
    const find = (id) => products.find((p) => p.id === id);
    const back = { greeted: true, step: 'seek', slow: m.slow || 0, ...(m.phone?.length === 8 && !['phone', 'phoneCheck'].includes(m.step) ? { phone: m.phone } : {}), ...(m.quartier ? { quartier: m.quartier } : {}) };
    const results = m.results.map(find).filter(Boolean); const product = find(m.product);
    if (m.step === 'results' && results.length) return { ...back, step: 'results', results };
    if (['variant', 'qty'].includes(m.step) && product) return { ...back, step: m.step, product, results };
    return back;
  } catch { return {}; }
}
