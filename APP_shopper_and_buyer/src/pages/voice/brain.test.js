// Kan's understanding: numbers, phones, money, needs, and what must never happen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession, handleUtterance, applySearchResults, applyActionResult, promptFor, hear, parseNumber, parseMoney, parsePhone, expandQuery } from './dialogue.js';
import { productWord } from './brain.js';
import { bmNumber, bmDigits, spoken } from './phrases.js';

const P = [['riz', 'Riz 25 kg', 18000], ['bazin', 'Bazin riche', 6500], ['tel', 'Téléphone', 45000]].map(([id, name, priceCents]) => ({ id, name, priceCents, stock: 9 }));
const line = (p, qty = 1) => ({ key: `${p.id}/`, productId: p.id, name: p.name, qty, priceCents: p.priceCents, product: p });
const at = (step, over = {}) => createSession({ step, greeted: true, ...over });
const say = (s, text) => handleUtterance(s, hear(text, s));
const keys = (r) => r.effects.filter((e) => e.type === 'speak').map((e) => e.key);
const does = (r) => r.effects.find((e) => e.type === 'act')?.act;

test('every number 1-99 and prices said in Bambara are understood back', () => {
  for (let n = 1; n < 100; n++) assert.equal(parseNumber(bmNumber(n)), n, bmNumber(n));
  // « waa mugan ni bi naani » is 20 040 or 60 000: Bambara itself is ambiguous there.
  for (const n of [100, 230, 900, 1000, 1300, 3600, 9000, 12500]) assert.equal(parseNumber(bmNumber(n)), n, bmNumber(n));
  assert.equal(parseNumber('wolonwula'), 7); assert.equal(parseNumber('wolonfila'), 7);
  assert.equal(parseNumber('n b\'a fɛ'), null);
});

test('phone numbers: digit by digit, two by two, Bambara or French', () => {
  for (const said of ['70 12 34 56', '+223 70 12 34 56', bmDigits('70123456'), 'bi wolonwula, tan ni fila, bi saba ni naani, bi duuru ni wɔɔrɔ',
    'wolonwula fu kelen fila saba naani duuru wɔɔrɔ', 'soixante dix douze trente quatre cinquante six']) assert.equal(parsePhone(said), '70123456', said);
  assert.equal(parsePhone('soixante seize quatre vingt dix sept quatre vingt un zero cinq'), '76978105');
  for (const n of ['76123456', '90210077', '65432100', '83048899']) assert.equal(parsePhone(bmDigits(n)), n, bmDigits(n));
});

test('money: Bambara prices count five-franc coins, French ones do not', () => {
  assert.equal(parseMoney('waa kelen'), 5000); assert.equal(parseMoney('dɔrɔmɛ kɛmɛ fila'), 1000);
  assert.equal(parseMoney('10 000 francs'), 10000); assert.equal(parseMoney('cinq mille francs'), 5000); assert.equal(parseMoney('dɔrɔmɛ 200'), 1000);
});

test('misheard product words are recognised, everyday words are not', () => {
  assert.equal(productWord('bazen'), 'bazin'); assert.equal(productWord('telefonni'), 'telefoni'); assert.equal(productWord('sabaraw'), 'sabara');
  for (const w of ['songo', 'kaban', 'tɛ', 'dilen', 'montre moi'.split(' ')[1]]) assert.equal(productWord(w), null, w);
  assert.deepEqual(expandQuery('n muso mako bɛ bazin na').words, ['bazin']);
});

test('little money: cheapest first, only what fits the budget, honest when nothing does', () => {
  const r = say(at('results', { results: P }), 'n ka wari ye 10000 dɔrɔn ye');
  assert.deepEqual(r.session.results.map((p) => p.id), ['bazin']);
  assert.deepEqual(say(at('results', { results: P }), 'min da ka nɔgɔn').session.results.map((p) => p.id), ['bazin', 'riz', 'tel']);
  const tight = applySearchResults({ ...at('seek'), cheap: true, budget: 1000 }, P, false, 'x');
  assert.ok(tight.overBudget); assert.ok(promptFor(tight).some((e) => e.key === 'overBudget')); assert.equal(tight.results[0].id, 'bazin');
  const search = say(at('seek'), 'n bɛ telefɔni da nɔgɔnman ɲini');
  assert.equal(search.effects.at(-1).type, 'search'); assert.ok(search.session.cheap);
});

test('worries are answered: look first, quality, where is my order, broken goods', () => {
  const s = at('basket', { basket: [line(P[0])] });
  assert.ok(keys(say(s, 'je veux regarder avant de payer')).includes('lookFirst'));
  assert.ok(keys(say(s, 'a ka ɲi wa')).includes('askQuality'));
  assert.equal(say(s, 'a tiɲɛna').session.step, 'human');
  const ask = say(s, 'n ka komandi bɛ min');
  assert.equal(does(ask), 'orderStatus');
  const told = (status) => keys(applyActionResult(ask.session, ask.effects.find((e) => e.type === 'act'), { ok: true, status, basket: s.basket }));
  assert.deepEqual([told('SHIPPED'), told('DELIVERED'), told('CANCELLED'), told(null)], [['statusShipped'], ['statusDelivered'], ['statusCancelled'], ['noOrder']]);
});

test('naming the next product is enough; no need to say « something else » first', () => {
  const r = say(at('basket', { basket: [line(P[0])] }), 'n bɛ tulu fana fɛ');
  assert.equal(r.effects.at(-1).type, 'search'); assert.equal(r.session.basket.length, 1);
});

test('everyday « mɔgɔ » and « ban », and refusing to buy, do not trigger the wrong thing', () => {
  const s = at('basket', { basket: [line(P[0])] });
  for (const t of ['mɔgɔ caman tun bɛ sugu la kunun', 'baara ma ban fɔlɔ']) { const r = say(s, t); assert.notEqual(r.session.step, 'human', t); assert.equal(does(r), undefined, t); }
  for (const t of ['je ne veux plus acheter', 'n tɛ san bi']) assert.ok(!['phone', 'summary'].includes(say(s, t).session.step), t);
  assert.equal(does(say(s, 'n b\'a fɛ ka ban')), 'clearBasket'); assert.equal(say(s, 'mɔgɔ dɔ wele').session.step, 'human');
});

test('the brain never confirms: at the read-back only the customer\'s own ɔwɔ orders', () => {
  const s = at('summary', { basket: [line(P[0])], phone: '70123456', quartier: 'Kalaban' });
  for (const t of ['a ka ɲi', 'n sɔnna', 'oui c\'est bon', 'a san', 'd\'accord', 'n b\'a fɛ']) assert.notEqual(does(say(s, t)), 'placeOrder', t);
  assert.equal(does(say(s, 'ɔwɔ')), 'placeOrder');
  assert.equal(hear('Kalaban, mɔgɔ sugu kɛrɛfɛ', at('quartier')), 'Kalaban, mɔgɔ sugu kɛrɛfɛ');
});

test('a Bambara voice reads numbers and units in Bambara', () => {
  assert.equal(spoken('Riz 25 kg'), 'Riz kilo mugan ni duuru'); assert.equal(spoken('Huile 5 L (démo)'), 'Huile litiri duuru');
  assert.equal(bmDigits('76123456'), 'bi wolonwula ni wɔɔrɔ, tan ni fila, bi saba ni naani, bi duuru ni wɔɔrɔ');
});

test('kind words during the greetings open the shop, they are never searched for', () => {
  for (const t of ['Alhamdoulillah, ka ɲi', 'hɛrɛ dɔrɔn', 'i ni ce', 'ça va bien merci', 'n ka kɛnɛ', 'ɔwɔ a ka ɲi']) {
    const r = say(at('wellbeing'), t);
    assert.equal(r.session.step, 'seek', t); assert.ok(!r.effects.some((e) => e.type === 'search'), t);
  }
  assert.equal(say(at('wellbeing'), 'n bɛ malo ɲini').effects.at(-1).type, 'search');
  assert.ok(!say(at('seek'), 'ɔwɔ').effects.some((e) => e.type === 'search'));
});

test('« last time you took … » is only said about the same product', () => {
  const s = at('results', { results: [P[0]], lastProduct: P[2], lastQty: 1 });
  const other = say(s, 'ɔwɔ').session;
  assert.ok(!promptFor(other).some((e) => /Tuma tɛmɛnen/.test(e.bm || '')));
  const same = say({ ...s, lastProduct: P[0], lastQty: 2 }, 'ɔwɔ').session;
  assert.ok(promptFor(same).some((e) => /Tuma tɛmɛnen/.test(e.bm || '')));
});
