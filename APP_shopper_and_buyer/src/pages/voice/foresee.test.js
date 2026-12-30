import test from 'node:test';
import assert from 'node:assert/strict';
import { habits, opening, silenceHelp, slotsIn, comingLines, likelyNext } from './foresee.js';
import { PHRASES } from './phrases.js';
import { createSession, handleUtterance, hear, propose, promptFor, companionFor } from './dialogue.js';

const DAY = 86400000; const NOW = Date.parse('2026-12-30T10:00:00Z');
const order = (days, ids, status = 'DELIVERED') => ({ status, createdAt: new Date(NOW - days * DAY).toISOString(), items: ids.map(([productId, quantity]) => ({ productId, quantity })) });
const riz = { id: 'riz', name: 'Riz 25 kg', priceCents: 18000, stock: 9 };
const at = (step, over = {}) => createSession({ step, greeted: true, ...over });

test('habits: what is running out comes first, with the usual quantity', () => {
  const h = habits([order(29, [['riz', 2], ['huile', 1]]), order(40, [['bazin', 1]]), order(59, [['riz', 2], ['huile', 1]]), order(90, [['riz', 1]])], NOW);
  assert.equal(h.usual.id, 'riz'); assert.equal(h.usual.qty, 2); assert.ok(h.isDue);
  assert.deepEqual(h.with('riz'), ['huile']); // bought together twice
  assert.deepEqual(h.with('bazin'), []);
});
test('habits: a rhythm long broken is not « running out »; cancelled orders teach nothing', () => {
  assert.equal(habits([order(200, [['riz', 1]]), order(210, [['riz', 1]])], NOW).isDue, false);
  assert.equal(habits([order(1, [['riz', 1]], 'CANCELLED')], NOW).usual, null);
  assert.equal(habits([], NOW).usual, null);
  assert.ok(habits([order(1, [['riz', 1]], 'SHIPPED')], NOW).onTheWay);
});
test('opening: unfinished basket, then delivery news, then the usual, then the tour', () => {
  assert.deepEqual(opening({ basket: [1], usual: riz }), { news: [], next: 'resume' });
  assert.deepEqual(opening({ onTheWay: {}, usual: riz }), { news: ['statusShipped'], next: 'usual' });
  assert.equal(opening({ usual: riz, declined: true }).next, 'tour'); assert.equal(opening({}).next, 'tour');
});
test('« yes » to the usual puts the usual quantity in the basket; a no is respected', () => {
  const s = propose(at('seek'), riz, 'usual', 2);
  assert.match(promptFor(s)[0].bm, /Riz 25 kg, fila, san/);
  const a = handleUtterance(s, 'ɔwɔ').effects.find((e) => e.type === 'act');
  assert.deepEqual([a.act, a.product.id, a.qty], ['addToCart', 'riz', 2]);
  assert.equal(handleUtterance(s, 'ayi').session.declined, true);
});
test('silence: each step gets its own help, and « yes » after it means that offer', () => {
  for (const step of ['results', 'qty', 'basket', 'phone', 'quartier', 'summary']) {
    const h = silenceHelp(at(step, { results: [riz, riz], product: riz, basket: [{}] }));
    for (const e of h.effects) assert.ok(e.bm || PHRASES[e.key], step);
  }
  const q = silenceHelp(at('qty', { product: riz })).session;
  assert.equal(handleUtterance(q, 'ɔwɔ').effects.find((e) => e.type === 'act').qty, 1);
  assert.equal(handleUtterance(q, 'saba').effects.find((e) => e.type === 'act').qty, 3);
  // Silence never orders: the read-back stays where it is.
  assert.equal(silenceHelp(at('summary', { basket: [{}] })).session.step, 'summary');
});
test('said early, never asked again: phone and neighbourhood inside a sentence', () => {
  assert.deepEqual(slotsIn('n bɛ malo fila fɛ, Kalaban, 70 12 34 56'), { phone: '70123456', place: 'Kalaban', rest: 'n bɛ malo fila fɛ' });
  assert.equal(slotsIn('Kalaban, sugu kɛrɛfɛ').place, 'Kalaban, sugu kɛrɛfɛ');
  assert.deepEqual(slotsIn('Kalaban malo fila').rest, 'malo fila');
  for (const t of ['n bɛ malo ɲini', 'n ka wari ye 10000 dɔrɔn ye', '25 kg', '12500 francs']) { const x = slotsIn(t); assert.ok(!x.phone && !x.place, t); }
  const s0 = at('seek'); const r = handleUtterance(s0, hear('n bɛ malo fila fɛ, Kalaban, 70 12 34 56', s0));
  assert.deepEqual([r.session.phone, r.session.quartier, r.session.pendingQty], ['70123456', 'Kalaban', 2]);
  assert.equal(r.effects.at(-1).type, 'search');
});
test('own habit beats the general one; every line loaded in advance exists', () => {
  const huile = { id: 'huile', name: 'Huile 5 L', stock: 3 }; const savon = { id: 'savon', name: 'Savon', stock: 3 };
  assert.equal(companionFor(riz, [], [huile, savon], ['savon']).id, 'savon');
  assert.equal(companionFor(riz, [], [huile, savon]).id, 'huile');
  for (const step of ['greeting', 'seek', 'results', 'qty', 'suggest', 'basket', 'phone', 'quartier', 'summary']) for (const k of comingLines({ step })) assert.ok(PHRASES[k], k);
  assert.equal(likelyNext(at('basket', { basket: [1, 2] })), 'buy'); assert.equal(likelyNext(at('seek')), null);
});
