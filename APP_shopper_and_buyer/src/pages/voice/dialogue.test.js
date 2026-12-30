// Simulated-customer scenario tests for the Bambara conversation engine.
// Run: node --test src/pages/voice/dialogue.test.js
// Each script is a realistic market conversation (Bambara first, French only
// as small insertions), asserting step, slots and what the assistant says.
// Safety invariants under test: no order without explicit ɔwɔ, COD only,
// delivery « à confirmer », no invented discount/stock, human/cancel anytime.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession, handleUtterance, applySearchResults, applyActionResult, promptFor, utteranceFor, companionFor, propose } from './dialogue.js';
import { PHRASES } from './phrases.js';

const CATALOGUE = [
  { id: 'riz25', name: 'Riz 25 kg (démo)', priceCents: 18000, demo: true },
  { id: 'riz5', name: 'Riz 5 kg (démo)', priceCents: 4500, demo: true },
  { id: 'bazin', name: 'Bazin riche (démo)', priceCents: 6500, demo: true },
  { id: 'tel', name: 'Téléphone (démo)', priceCents: 45000, demo: true, stock: 0 },
  { id: 'sukaro', name: 'Sucre 1 kg (démo)', priceCents: 800, demo: true, stock: 12 },
  { id: 'chem', name: 'Chemise', priceCents: 9000, stock: 6, variants: [
    { id: 'v1', color: 'Bleu', size: 'M', stock: 3 }, { id: 'v2', color: 'Rouge', size: 'L', stock: 3 },
    { id: 'v3', color: 'Vert', size: 'S', stock: 0 }] },
];
// Stands in for the server: same rules (stock, empty basket), same answers.
function fakeShop({ fail = {} } = {}) {
  const shop = { basket: [], orders: [], calls: [] };
  shop.run = (a) => {
    shop.calls.push(a.act);
    if (fail[a.act]) { const f = fail[a.act]; if (f.once) delete fail[a.act]; return { ok: false, basket: [...shop.basket], ...f }; }
    const line = a.item && shop.basket.find((i) => i.key === a.item.key);
    if (a.act === 'addToCart') {
      const max = a.variant ? a.variant.stock : a.product.stock ?? 99;
      const key = `${a.product.id}/${a.variant?.id || ''}`;
      const had = shop.basket.find((i) => i.key === key);
      if ((had?.qty || 0) + a.qty > max) return { ok: false, error: 'INSUFFICIENT_STOCK', available: max, basket: [...shop.basket] };
      if (had) shop.basket = shop.basket.map((i) => (i === had ? { ...i, qty: i.qty + a.qty } : i));
      else shop.basket.push({ key, productId: a.product.id, name: a.product.name, qty: a.qty, priceCents: a.product.priceCents });
    }
    if (a.act === 'setQty') shop.basket = shop.basket.map((i) => (i === line ? { ...i, qty: a.qty } : i));
    if (a.act === 'removeItem') shop.basket = shop.basket.filter((i) => i !== line);
    if (a.act === 'clearBasket') shop.basket = [];
    if (a.act === 'placeOrder') {
      if (!shop.basket.length) return { ok: false, error: 'CART_EMPTY', basket: [] };
      const order = { id: `o${shop.orders.length + 1}`, items: shop.basket, phone: a.phone, quartier: a.quartier };
      shop.orders.push(order); shop.basket = [];
      return { ok: true, order, basket: [] };
    }
    if (a.act === 'cancelOrder') shop.orders = shop.orders.filter((o) => o.id !== a.orderId);
    return { ok: true, basket: [...shop.basket] };
  };
  return shop;
}
let shop = fakeShop();
test.beforeEach(() => { shop = fakeShop(); });
const SYN = { chemise: 'chemise', malo: 'riz', bazin: 'bazin', telefoni: 'téléphone', sukaro: 'sucre' };
function fakeSearch(query) {
  const q = query.toLowerCase().replace(/ɔ/g,'o').replace(/ɛ/g,'e');
  const hit = Object.entries(SYN).find(([bm]) => q.includes(bm));
  const word = hit ? hit[1] : q;
  const list = CATALOGUE.filter((p) => p.name.toLowerCase().includes(word));
  return list.length ? { list, notFound: false } : { list: CATALOGUE.slice(0, 3), notFound: true };
}
// Drive a scripted customer through the engine, resolving search effects
// against the fake catalogue exactly as VoiceAssistant.jsx does via the API.
function converse(utterances, session = createSession({ connected: true, step: 'seek', greeted: true })) {
  let s = session; const spoken = [];
  for (const u of utterances) {
    promptFor(s);
    const r = handleUtterance(s, u); s = r.session;
    spoken.push(...r.effects);
    const search = r.effects.find((e) => e.type === 'search');
    if (search) {
      const { list, notFound } = fakeSearch(search.query);
      s = applySearchResults(s, list, notFound, search.query);
      spoken.push(...promptFor(s));
    } else if (r.reprompt) spoken.push(...promptFor(s));
    const action = r.effects.find((e) => e.type === 'act');
    if (action) {
      const done = applyActionResult(s, action, shop.run(action));
      s = done.session; spoken.push(...done.effects);
      if (done.reprompt) spoken.push(...promptFor(s));
    }
  }
  return { s, spoken };
}
const keys = (spoken) => spoken.filter((e) => e.type === 'speak').map((e) => e.key);
const says = (spoken) => spoken.filter((e) => e.type === 'say').map((e) => e.bm).join(' | ');

test('either/or clarification: vague « nin » with 2 results never picks first', () => {
  const { s, spoken } = converse(['n bɛ malo ɲini', 'nin']);
  assert.equal(s.step, 'results'); assert.equal(s.product, null);
  assert.match(says(spoken), /walima/);
  const picked = converse(['Riz 5'], s);
  assert.equal(picked.s.product.id, 'riz5'); assert.equal(picked.s.step, 'qty');
});

test('haggling is honest: no discount invented, cheaper alternative offered', () => {
  const { s, spoken } = converse(['n bɛ malo ɲini', 'sɔngɔ ka gelen, remise']);
  assert.ok(keys(spoken).includes('tooExpensive'));
  assert.match(says(spoken), /walima/); // either/or with the cheaper riz
  assert.equal(s.step, 'results');
  const offer = converse(['je donne 1000 francs'], converse(['n bɛ bazin ɲini', 'ɔwɔ']).s);
  assert.ok(keys(offer.spoken).includes('tooExpensive'));
  assert.notEqual(offer.s.step, 'done');
});

test('out of stock is never sold; in-stock alternative proposed', () => {
  const { s, spoken } = converse(['n bɛ telefɔni ɲini', 'ɔwɔ']);
  assert.ok(keys(spoken).includes('outOfStock'));
  assert.notEqual(s.product?.id, 'tel');
  assert.ok(['results', 'seek'].includes(s.step));
});

test('delivery/COD questions answered honestly at any step', () => {
  const seek = converse(['livraison ye joli ye?']);
  assert.ok(keys(seek.spoken).includes('delivery')); // à confirmer, no fee invented
  assert.equal(seek.s.step, 'seek');
  const pay = converse(['n bɛ malo ɲini', 'orange money wa?']);
  assert.ok(keys(pay.spoken).includes('payOnly')); // COD only, mobile money paused
  const when = converse(['livraison waati jumɛn?']);
  assert.ok(keys(when.spoken).includes('deliveryWhen')); // no invented time
});

test('repeat slower replays last prompt at slow rate; wait does not count as miss', () => {
  const s0 = createSession({ connected: true, step: 'seek', greeted: true }); promptFor(s0);
  const r = handleUtterance(s0, 'segin dɔɔnin dɔɔnin');
  assert.ok(keys(r.effects).includes('repeatSlow'));
  assert.ok(r.effects.some((e) => e.rate === 0.68));
  const w = converse(['makɔnɔ', 'n bɛ bazin ɲini']);
  assert.equal(w.s.step, 'results'); assert.equal(w.s.misses, 0);
});

test('greetings/smalltalk bounded, assistant never claims to be human', () => {
  const g = converse(['assalamu alaikum'], createSession({ connected: true, step: 'seek', greeted: false }));
  assert.ok(keys(g.spoken).includes('greetingIssa')); assert.equal(g.s.step, 'seek');
  const who = converse(['i tɔgɔ ye jumɛn ye, tu es humain?']);
  assert.ok(keys(who.spoken).includes('whoAmI'));
  const off = converse(['football']);
  assert.ok(keys(off.spoken).includes('boundary')); assert.equal(off.s.step, 'seek');
});

test('error recovery: easier question -> pictures -> offers a person, never loops', () => {
  let s = converse(['n bɛ malo ɲini']).s;
  const r1 = converse(['zzz'], s); s = r1.s;
  assert.match(says(r1.spoken), /walima/); assert.equal(s.step, 'results');
  const r2 = converse(['zzz'], s); s = r2.s;
  assert.ok(keys(r2.spoken).includes('touchPicture'));
  const r3 = converse(['zzz'], s);
  assert.equal(r3.s.step, 'stuck');
  assert.ok(keys(r3.spoken).includes('callPerson'));
  assert.equal(converse(['mɔgɔ'], r3.s).s.step, 'human'); // escape hatch
  assert.equal(converse(['ɔwɔ'], r3.s).s.step, 'human');
  assert.equal(converse(['ayi'], r3.s).s.step, 'results'); // back where they were
  assert.equal(converse(['fɔlɔ'], r3.s).s.step, 'qty'); // or they simply go on
});

test('every spoken phrase carries a confidence label; new v3 lines are low', () => {
  for (const [k, p] of Object.entries(PHRASES)) {
    assert.ok(['high', 'medium', 'low'].includes(p.confidence), k);
    assert.ok(p.bm && p.fr, k); // Bambara spoken, French screen gloss
  }
  for (const k of ['ack', 'repeatSlow', 'whoAmI', 'boundary', 'confirmStrict', 'outOfStock']) {
    assert.equal(PHRASES[k].confidence, 'low', k);
  }
});

test('v4 opening: AI greets first, human greeting variants, AI asks wellbeing', () => {
  const s0 = createSession({ connected: true });
  assert.equal(s0.step, 'greeting');
  assert.ok(keys(promptFor(s0)).includes('greetingIssa'));
  assert.match(PHRASES.greetingIssa.bm, /Asalameliekum\. I bissimillah Yobou Sugu Kan\./);
  for (const reply of ['waleikum Salam', 'Ça va', 'Salut', 'ini Yan tuma', 'ani Sogoma', 'Ani kile', 'Ani wula', 'Ani shu']) {
    const r = converse([reply], createSession({ connected: true }));
    assert.equal(r.s.step, 'wellbeing', reply);
    assert.ok(keys(promptFor(r.s)).includes('wellbeingAsk'), reply);
  }
  assert.match(PHRASES.wellbeingAsk.bm, /ABAA, I bee mungninina/);
  assert.match(PHRASES.wellbeingAskAlt.bm, /imago be Djuman Dela/);
});

test('v4 connected human: wellbeing -> inquiries answered, catalogue presented', () => {
  const r = converse(['waleikum Salam', 'alhamdoulillah, ca va bien'], createSession({ connected: true }));
  assert.equal(r.s.step, 'seek');
  assert.ok(keys(r.spoken).includes('connectedWelcome'));
  assert.ok(r.spoken.some((e) => e.type === 'present'));
  const ask = converse(['mun be yan, produits?'], r.s);
  assert.ok(ask.spoken.some((e) => e.type === 'present'));
  const buy = converse(['n bɛ malo ɲini'], r.s);
  assert.equal(buy.s.step, 'results');
});

// ---------------------------------------------------------------------------
// v5 — the assistant acts: basket, real order, cancel (Issa, 2026-12-30)
// ---------------------------------------------------------------------------
const TO_SUMMARY = ['n bɛ malo ɲini', 'kelen', 'fila', 'san', '70 12 34 56', 'ɔwɔ', 'Kalaban, sugu kɛrɛfɛ', 'ɔwɔ', 'ɔwɔ']; // products right · place and phone right

test('v5 whole purchase by voice: search, basket, phone, place, ɔwɔ → order placed', () => {
  const { s, spoken } = converse(TO_SUMMARY);
  assert.deepEqual([s.step, s.part], ['summary', 2]);
  assert.deepEqual(shop.basket.map((i) => [i.productId, i.qty]), [['riz25', 2]]);
  assert.equal(shop.orders.length, 0); // nothing ordered before the read-back
  for (const k of ['addedShort', 'isRight', 'delivery', 'cod', 'sendIt']) assert.ok(keys(spoken).includes(k), k);
  const done = converse(['ɔwɔ'], s);
  assert.equal(done.s.step, 'ordered');
  assert.deepEqual([shop.orders.length, shop.orders[0].phone, shop.orders[0].quartier], [1, '70123456', 'Kalaban, sugu kɛrɛfɛ']);
  assert.ok(keys(done.spoken).includes('ordered'));
});

test('v5 no account needed: a guest shops straight away; sign-in only on request', () => {
  const guest = () => createSession({ connected: false });
  const r = converse(['ani Sogoma', 'ca va', 'n bɛ malo ɲini'], guest());
  assert.equal(r.s.step, 'results');
  assert.equal(converse(['n bɛ bazin ɲini'], guest()).s.step, 'results');
});

test('v5 only ɔwɔ places the order: weak yes, repeats and noise never do', () => {
  const { s } = converse(TO_SUMMARY);
  for (const weak of ['oui', 'je confirme', 'd accord', 'ok', 'san', 'ayi', 'zzz']) converse([weak], s);
  assert.equal(shop.orders.length, 0);
  assert.equal(converse(['awo'], s).s.step, 'ordered');
  assert.equal(shop.orders.length, 1);
});

test('v5 several products in one order, total read from the basket', () => {
  const { s, spoken } = converse(['n bɛ malo ɲini', 'kelen', 'kelen', 'fɛn wɛrɛ', 'n bɛ sukaro fila ɲini', 'ɔwɔ', 'san', '70123456', 'ɔwɔ', 'Kalaban', 'ɔwɔ', 'ɔwɔ']);
  assert.equal(s.step, 'summary');
  assert.deepEqual(shop.basket.map((i) => i.qty), [1, 2]);
  assert.match(says(spoken), /Riz 25/); assert.match(says(spoken), /Sucre/);
  converse(['ɔwɔ'], s);
  assert.equal(shop.orders[0].items.length, 2);
});

test('v5 change of mind in the basket: hear it, change a quantity, remove one', () => {
  let r = converse(['n bɛ malo ɲini', 'kelen', 'fila', 'fɛn wɛrɛ', 'n bɛ bazin ɲini', 'ɔwɔ', 'kelen', 'panier']);
  assert.equal(r.s.step, 'basketReview');
  r = converse(['bazin hakɛ saba'], r.s);
  assert.deepEqual(shop.basket.map((i) => i.qty), [2, 3]);
  r = converse(['malo a bɔ'], r.s);
  assert.deepEqual(shop.basket.map((i) => i.productId), ['bazin']);
  r = converse(['a bɔ'], r.s); // only one left: no need to name it
  assert.equal(shop.basket.length, 0); assert.equal(r.s.step, 'seek');
});

test('v5 unclear removal asks which one', () => {
  const r = converse(['n bɛ malo ɲini', 'kelen', 'kelen', 'fɛn wɛrɛ', 'n bɛ bazin ɲini', 'ɔwɔ', 'kelen', 'a bɔ']);
  assert.equal(r.s.step, 'removeWhich'); assert.equal(shop.basket.length, 2);
  assert.equal(converse(['fila'], r.s).s.basket.length, 1);
});

test('v5 cancel before ordering empties the basket and orders nothing — at any step', () => {
  for (let cutAt = 3; cutAt <= TO_SUMMARY.length; cutAt++) {
    shop = fakeShop();
    const { s, spoken } = converse([...TO_SUMMARY.slice(0, cutAt), 'ban']);
    assert.equal(s.step, 'cancelled', `after ${TO_SUMMARY[cutAt - 1]}`);
    assert.deepEqual([shop.basket.length, shop.orders.length], [0, 0]);
    assert.ok(keys(spoken).includes('cancelled'));
  }
});

test('v5 cancel after ordering: asks again, ayi keeps it, ɔwɔ cancels it', () => {
  const o = converse([...TO_SUMMARY, 'ɔwɔ']).s;
  const ask = converse(['ban'], o);
  assert.equal(ask.s.step, 'cancelOrderAsk'); assert.equal(shop.orders.length, 1);
  assert.equal(converse(['oui'], ask.s).s.step, 'cancelOrderAsk'); // not explicit enough
  assert.equal(converse(['ayi'], ask.s).s.step, 'ordered'); assert.equal(shop.orders.length, 1);
  assert.equal(converse(['ɔwɔ'], ask.s).s.step, 'cancelled'); assert.equal(shop.orders.length, 0);
});

test('v5 corrections at the read-back: quantity, phone, place, then read again', () => {
  const base = converse(TO_SUMMARY).s;
  const q = converse(['hakɛ saba'], base);
  assert.equal(shop.basket[0].qty, 3); assert.equal(q.s.step, 'summary');
  assert.ok(keys(q.spoken).includes('corrected') && q.s.part === 0);
  const add = converse(['faran kelen'], q.s);
  assert.equal(shop.basket[0].qty, 4); assert.equal(add.s.step, 'summary');
  const ph = converse(['nimɔrɔ yɛlɛma 76 98 76 54', 'ɔwɔ'], base);
  assert.deepEqual([ph.s.phone, ph.s.step], ['76987654', 'summary']);
  const qa = converse(['karche yɛlɛma Magnambougou'], base);
  assert.deepEqual([qa.s.quartier, qa.s.step], ['Magnambougou', 'summary']);
  const no = converse(['ayi'], base);
  assert.equal(no.s.step, 'summary'); assert.ok(keys(no.spoken).includes('changeOne'));
  assert.equal(shop.orders.length, 0);
});

test('v5 returning customer: phone and place already known are not asked again', () => {
  const s0 = createSession({ step: 'seek', greeted: true, phone: '70123456', quartier: 'Kalaban' });
  const r = converse(['n bɛ sukaro fila ɲini', 'ɔwɔ', 'san'], s0);
  assert.equal(r.s.step, 'summary');
  assert.ok(!keys(r.spoken).includes('phone') && !keys(r.spoken).includes('quartier'));
  assert.match(says(converse(['ɔwɔ'], r.s).spoken), /Karche: Kalaban/); // but still read back
  const again = converse(['ɔwɔ', 'ɔwɔ', 'ɔwɔ', 'tuguni'], r.s); // « the same again »
  assert.deepEqual(shop.basket.map((i) => [i.productId, i.qty]), [['sukaro', 2]]);
  assert.equal(again.s.step, 'basket');
});

test('v5 colours and sizes: sold-out ones are not offered, choice by number or name', () => {
  const r = converse(['n bɛ chemise ɲini', 'ɔwɔ']);
  assert.equal(r.s.step, 'variant');
  assert.ok(!/Vert/.test(says(r.spoken)));
  assert.equal(converse(['fila'], r.s).s.variant.id, 'v2');
  const named = converse(['bleu', 'kelen'], r.s);
  assert.equal(shop.basket[0].key, 'chem/v1'); assert.equal(named.s.step, 'basket');
});

test('v5 not enough stock: says how many are left and asks again', () => {
  const r = converse(['n bɛ sukaro ɲini', 'ɔwɔ', '20']);
  assert.ok(keys(r.spoken).includes('notEnough')); assert.match(says(r.spoken), /tan ni fila/);
  assert.equal(r.s.step, 'qty');
  converse(['fila'], r.s);
  assert.equal(shop.basket[0].qty, 2);
});

test('v5 trouble is said honestly and nothing is lost', () => {
  shop = fakeShop({ fail: { placeOrder: { error: 'NETWORK_ERROR', once: true } } });
  const s = converse(TO_SUMMARY).s;
  const r = converse(['ɔwɔ'], s);
  assert.ok(keys(r.spoken).includes('problem') && !keys(r.spoken).includes('ordered'));
  assert.deepEqual([r.s.step, shop.orders.length], ['summary', 0]);
  assert.equal(converse(['ɔwɔ'], r.s).s.step, 'ordered');

  shop = fakeShop({ fail: { placeOrder: { error: 'ORDERS_PAUSED' } } });
  assert.ok(keys(converse([...TO_SUMMARY, 'ɔwɔ']).spoken).includes('ordersPaused'));
  shop = fakeShop({ fail: { placeOrder: { error: 'INSUFFICIENT_STOCK' } } });
  const sold = converse([...TO_SUMMARY, 'ɔwɔ']);
  assert.ok(keys(sold.spoken).includes('outOfStock')); assert.equal(sold.s.step, 'basketReview');
});

test('v5 sample catalogue is never announced as a real order', () => {
  const s = converse(TO_SUMMARY).s;
  const a = handleUtterance(s, 'ɔwɔ');
  const r = applyActionResult(a.session, a.effects.find((e) => e.type === 'act'), { ok: true, demo: true, basket: [] });
  const spoken = keys(promptFor(r.session));
  assert.equal(r.session.step, 'done');
  assert.ok(spoken.includes('demoDone') && !spoken.includes('ordered') && !spoken.includes('received'));
});

test('v5 human help at every step; phone rules; misses never loop', () => {
  for (let i = 1; i <= TO_SUMMARY.length; i++) {
    shop = fakeShop();
    assert.equal(converse([...TO_SUMMARY.slice(0, i), 'mɔgɔ']).s.step, 'human');
  }
  shop = fakeShop();
  const atPhone = converse(TO_SUMMARY.slice(0, 4)).s;
  assert.equal(converse(['+223 70 12 34 56'], atPhone).s.phone, '70123456');
  const short = converse(['wolonfila fu kelen fila'], atPhone);
  assert.equal(short.s.step, 'phone'); assert.ok(keys(short.spoken).includes('phoneShort'));
  assert.equal(converse(['70123456', 'ayi'], atPhone).s.step, 'phone');
  for (const start of [atPhone, converse(['n bɛ bazin ɲini', 'ɔwɔ']).s]) {
    assert.equal(converse(['12 000', 'zz', 'zz', 'zz'].slice(1), start).s.step, 'stuck');
  }
});

test('v5 thousands of random conversations: never an order without ɔwɔ at the read-back, never a dead end', () => {
  const words = ['n bɛ malo ɲini', 'n bɛ bazin ɲini', 'n bɛ chemise ɲini', 'kelen', 'fila', 'saba', 'san', 'fɛn wɛrɛ', 'ɔwɔ', 'ayi', 'oui',
    'ban', 'panier', 'a bɔ', 'malo a bɔ', 'hakɛ fila', 'faran kelen', '70123456', 'Kalaban', 'tuguni', 'merci', 'segin', 'sɔngɔ ka gelen',
    'ɔwɔ', 'ɔwɔ', 'san', 'ayi, saba', 'fila tɛ, saba don', 'mot de passe 1234', 'nimɔrɔ yɛlɛma', 'livraison', 'zzz', 'aide', 'autre chose', 'c est tout', 'retire'];
  let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  let placed = 0;
  for (let c = 0; c < 4000; c++) {
    shop = fakeShop();
    // Every other customer is a returning one, so many reach the read-back.
    let s = createSession({ step: 'seek', greeted: true, ...(c % 2 ? { phone: '70123456', quartier: 'Kalaban' } : {}) });
    for (let i = 0; i < 25; i++) {
      // Half of the time a sensible answer, half of the time anything.
      const fits = { seek: 'n bɛ malo ɲini', results: 'kelen', qty: 'fila', basket: 'san', basketReview: 'san', suggest: 'ayi', phone: '70123456', phoneCheck: 'ɔwɔ', quartier: 'Kalaban', summary: 'ɔwɔ' }[s.step];
      const u = fits && rnd() < 0.5 ? fits : words[Math.floor(rnd() * words.length)];
      const before = s; const had = shop.orders.length;
      s = converse([u], s).s;
      assert.notEqual(s.step, 'acting');
      assert.deepEqual(s.basket.map((x) => [x.key, x.qty]), shop.basket.map((x) => [x.key, x.qty]), `basket out of step after ${u}`);
      if (shop.orders.length > had) {
        placed += 1;
        assert.deepEqual([before.step, before.part], ['summary', 2]); assert.equal(u, 'ɔwɔ');
        assert.ok(before.phone.length === 8 && before.quartier.length >= 3);
      }
      if (['human', 'stuck', 'bye', 'cancelled', 'done'].includes(s.step)) break;
    }
  }
  assert.ok(placed > 20, `only ${placed} orders in the simulation`);
});

test('v5 AI understanding only fills in words — it can never confirm an order', () => {
  const at = (step) => createSession({ step });
  assert.equal(utteranceFor({ intent: 'search', query: 'riz', quantity: 2 }, at('seek')), 'riz 2');
  assert.equal(utteranceFor({ intent: 'choose', number: 2 }, at('results')), '2');
  assert.equal(utteranceFor({ intent: 'yes' }, at('results')), 'ɔwɔ');
  for (const step of ['summary', 'cancelOrderAsk']) assert.equal(utteranceFor({ intent: 'yes' }, at(step)), 'oui');
  assert.equal(utteranceFor({ intent: 'cancel' }, at('summary')), 'ban');
  assert.equal(utteranceFor({ intent: 'unknown' }, at('seek')), null);
  const { s } = converse(TO_SUMMARY);
  converse([utteranceFor({ intent: 'yes' }, s)], s);
  assert.equal(shop.orders.length, 0);
});

test('v5 ɔwɔ must be the whole answer; a changed basket is read again before ordering', () => {
  const s = converse(TO_SUMMARY).s;
  for (const w of ['ayi ɔwɔ', 'n tɛ a fɛ ka fɔ ɔwɔ sisan dɛ']) converse([w], s);
  assert.equal(shop.orders.length, 0);
  shop = fakeShop({ fail: { placeOrder: { error: 'BASKET_CHANGED', once: true } } });
  const again = converse(TO_SUMMARY).s;
  const r = converse(['ɔwɔ'], again);
  assert.deepEqual([r.s.step, r.s.part], ['summary', 0]); // everything is read again
  assert.equal(shop.orders.length, 0);
});

test('v5 anticipates: proposes what goes with it, accepts yes / no / another wish', () => {
  const [riz, bazin] = CATALOGUE; const huile = { id: 'huile', name: 'Huile 5 L', priceCents: 6000, stock: 4 };
  assert.equal(companionFor(riz, [], [...CATALOGUE, huile]).id, 'huile');
  assert.equal(companionFor(riz, [], [{ ...huile, stock: 0 }]), null);
  assert.equal(companionFor(riz, [{ productId: 'huile' }], [huile]), null);
  const line = { key: 'riz25/', productId: riz.id, name: riz.name, qty: 1, priceCents: 1 };
  const acting = createSession({ step: 'acting', from: 'qty', greeted: true });
  const add = (over, companion = huile) => applyActionResult({ ...acting, ...over }, { act: 'addToCart', qty: 1 }, { ok: true, basket: [line], companion }).session;
  const s = add({});
  assert.equal(s.step, 'suggest'); assert.match(says(promptFor(s)), /Huile 5 L\. A sɔngɔ ye/);
  assert.equal(handleUtterance(s, 'ɔwɔ').session.product.id, 'huile');
  const no = handleUtterance(s, 'ayi').session;
  assert.equal(no.step, 'basket');
  assert.equal(add(no).step, 'basket'); // a « no » ends the proposals
  assert.equal(handleUtterance(s, 'n bɛ bazin ɲini').effects.at(-1).type, 'search');
  assert.equal(handleUtterance(s, 'c est tout').session.step, 'phone');
  assert.equal(add({ proposals: 3 }).step, 'basket'); // never pushy
  const usual = propose(createSession({ step: 'seek' }), bazin, 'usual');
  assert.match(says(promptFor(usual)), /Tuma tɛmɛnen/);
  assert.equal(handleUtterance(usual, 'ayi').session.step, 'seek');
});
