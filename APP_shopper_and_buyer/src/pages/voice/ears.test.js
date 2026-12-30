import test from 'node:test';
import assert from 'node:assert/strict';
import { createVad, createInterrupt, patienceFor } from './vad.js';
import { createDiary, score, safe } from './diary.js';
import { remember, recall } from './memory.js';
import { createSession } from './dialogue.js';

// A turn as loudness every 60 ms: [ms, loudness] pieces, with a little shake.
const hear = (vad, pieces) => { let now = 0; for (const [ms, v] of pieces) for (let i = 0; i < ms; i += 60) { const r = vad.push(v * (0.8 + 0.4 * ((i / 60 * 7) % 5) / 4), now); now += 60; if (['end', 'silence'].includes(r)) return [r, now]; } return ['open', now]; };

test('a quiet voice, a loud market, a slow speaker: the turn ends at the right time', () => {
  assert.equal(hear(createVad(), [[600, 0.003], [900, 0.03], [3000, 0.003]])[0], 'end'); // soft old voice
  const market = hear(createVad({ floor: 0.03 }), [[800, 0.03], [1200, 0.14], [3000, 0.03]]);
  assert.equal(market[0], 'end'); assert.ok(market[1] < 3500, 'the market never ended the turn');
  assert.equal(hear(createVad({ floor: 0.03 }), [[9000, 0.03]])[0], 'silence'); // only market
  // « sabalan… sɔgɔ… » 1.7 s between two words
  const slow = [[600, 0.004], [500, 0.08], [1700, 0.004], [600, 0.08], [4000, 0.004]];
  assert.ok(hear(createVad({ patience: patienceFor('phone') }), slow)[1] > 3400);
  assert.ok(patienceFor('qty', 1200) >= 1800); assert.ok(patienceFor('qty', 1200, 2) > patienceFor('qty', 1200)); assert.ok(patienceFor('qty', 9000) <= 3000);
  assert.equal(hear(createVad(), [[600, 0.004], [60, 0.5], [8000, 0.004]])[0], 'silence'); // a door
});
test('Kan is cut by a voice, not by her own echo or a horn', () => {
  const run = (pieces) => { const e = createInterrupt(); return pieces.flatMap(([ms, v]) => Array.from({ length: ms / 60 }, (_, i) => e.push(v * (0.8 + (i % 4) / 10)))).includes('cut'); };
  assert.equal(run([[6000, 0.02]]), false); assert.equal(run([[1800, 0.02], [120, 0.3], [1800, 0.02]]), false);
  assert.equal(run([[1800, 0.02], [600, 0.12]]), true);
});
test('the diary writes what went wrong and never a phone number or a password', () => {
  const mem = {}; const store = { setItem: (k, v) => { mem[k] = v; }, getItem: (k) => mem[k] ?? null, removeItem: (k) => { delete mem[k]; } };
  const d = createDiary({ tester: 'T01', store }); const at = (step, more) => createSession({ step, ...more });
  d.turn({ before: at('seek'), after: at('results'), heard: 'n bɛ malo ɲini', understood: 'n bɛ malo ɲini', thinkMs: 800 });
  d.turn({ before: at('qty'), after: at('qty', { misses: 1 }), heard: 'zz', understood: 'zz' }); d.wrong();
  d.turn({ before: at('phone'), after: at('phoneCheck'), heard: '70 12 34 56', understood: '70123456' });
  d.turn({ before: at('seek'), after: at('seek'), heard: 'n ka mot de passe ye 9876', understood: 'n ka mot de passe ye 9876' });
  d.turn({ before: at('seek'), after: at('seek'), heard: 'malo, 76 54 32 10', understood: 'malo, 76 54 32 10' });
  d.finish({ step: 'done' });
  assert.ok(!/70|9876|76 54/.test(JSON.stringify(d.book.turns)), JSON.stringify(d.book.turns));
  const s = score([d.book]); assert.deepEqual([s.people, s.bought, s.turns, s.wrong, s.understood], [1, 1, 5, 1, 4]);
  assert.equal(safe('bi wolonwula, tan ni fila', 'phone'), '(phone)');
  // …and the talk is remembered two hours, with today's price.
  remember(at('qty', { greeted: true, product: { id: 'a', priceCents: 5 }, phone: '70123456', quartier: 'Kati' }), store, 0);
  const back = recall([{ id: 'a', priceCents: 9 }], store, 3600e3);
  assert.deepEqual([back.step, back.product.priceCents, back.phone, back.quartier], ['qty', 9, '70123456', 'Kati']);
  assert.deepEqual(recall([], store, 3 * 3600e3), {});
  remember(at('done'), store); assert.deepEqual(recall([], store, 1), {});
});

test('the word ear knows a taught word again, faster and softer, and mixes nothing up', async () => {
  const { shape, whichWord, examine } = await import('./wordear.js');
  // Three « words »: gliding tones with two formants, at any speed.
  const say = (from, to, sec, loud) => Float32Array.from({ length: Math.round(16000 * sec) }, (_, i, t = i / 16000, f = from + ((to - from) * i) / (16000 * sec)) => loud * (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 2.7 * t)) * (0.6 + 0.4 * Math.sin(20 * t)));
  const words = { low: [250, 500], down: [1500, 400], up: [500, 1900] };
  const taught = Object.entries(words).flatMap(([word, [a, b]]) => [0.4, 0.5].map((sec) => ({ word, shape: shape(say(a, b, sec, 0.5)) })));
  for (const [word, [a, b]] of Object.entries(words)) assert.equal(whichWord(shape(say(a, b, 0.33, 0.1)), taught).word, word);
  const own = examine(taught); assert.deepEqual([own.right, own.of], [6, 6]);
  assert.equal(whichWord(shape(say(250, 500, 0.4, 0.5)), []).word, null);
});

test('Kan varies her words, learns which ones work, and never changes a price or the last question', async () => {
  const { createImproviser } = await import('./improvise.js'); const { WAYS } = await import('./ways.js'); const { PHRASES } = await import('./phrases.js');
  let seed = 3; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const mem = {}; const store = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
  const ways = { ask: ['a', 'b', 'c', 'd'].map((id) => ({ id, bm: id })) };
  const kan = createImproviser({ ways, store, rnd }); const count = { a: 0, b: 0, c: 0, d: 0 }; let before = null;
  // Customers understand « c » nearly always, the others half of the time.
  for (let i = 0; i < 600; i++) { const w = kan.say('ask'); assert.notEqual(w.id, before, 'the same sentence twice in a row'); before = w.id; if (i > 300) count[w.id] += 1; kan.learn(w.id === 'c' ? rnd() < 0.95 : rnd() < 0.5); }
  assert.ok(count.c > 120, JSON.stringify(count)); // half is the most, as she never repeats herself
  assert.deepEqual(createImproviser({ ways, store }).score('c'), kan.score('c')); // remembered
  for (const k of ['sendIt', 'cod', 'delivery', 'neverSecret', 'ordered', 'cancelOrderAsk']) assert.equal(createImproviser().say(k), null, k);
  for (const [k, list] of Object.entries(WAYS)) { assert.ok(PHRASES[k], k); for (const w of list) { assert.ok((w.bm.match(/\?/g) || []).length <= 1, w.bm); assert.ok(!/dɔrɔmɛ|\d/.test(w.bm), w.bm); } }
});
