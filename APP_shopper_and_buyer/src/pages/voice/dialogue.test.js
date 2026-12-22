// Simulated-customer scenario tests for the Bambara conversation engine.
// Run: node --test src/pages/voice/dialogue.test.js
// Each script is a realistic market conversation (Bambara first, French only
// as small insertions), asserting step, slots and what the assistant says.
// Safety invariants under test: no order without explicit ɔwɔ, COD only,
// delivery « à confirmer », no invented discount/stock, human/cancel anytime.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession, handleUtterance, applySearchResults, promptFor } from './dialogue.js';
import { PHRASES } from './phrases.js';

const CATALOGUE = [
  { id: 'riz25', name: 'Riz 25 kg (démo)', priceCents: 18000, demo: true },
  { id: 'riz5', name: 'Riz 5 kg (démo)', priceCents: 4500, demo: true },
  { id: 'bazin', name: 'Bazin riche (démo)', priceCents: 6500, demo: true },
  { id: 'tel', name: 'Téléphone (démo)', priceCents: 45000, demo: true, stock: 0 },
  { id: 'sukaro', name: 'Sucre 1 kg (démo)', priceCents: 800, demo: true, stock: 12 },
];
const SYN = { malo: 'riz', bazin: 'bazin', telefoni: 'téléphone', sukaro: 'sucre' };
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
  }
  return { s, spoken };
}
const keys = (spoken) => spoken.filter((e) => e.type === 'speak').map((e) => e.key);
const says = (spoken) => spoken.filter((e) => e.type === 'say').map((e) => e.bm).join(' | ');

test('happy path Bambara: seek, choose by number, qty, phone read-back, quartier, ɔwɔ', () => {
  const { s, spoken } = converse(['n bɛ malo ɲini', 'kelen', 'fila', '70 12 34 56', 'ɔwɔ', 'Kalaban, sugu kɛrɛfɛ']);
  assert.equal(s.step, 'summary');
  assert.equal(s.product.id, 'riz25'); assert.equal(s.qty, 2);
  assert.equal(s.phone, '70123456'); assert.match(s.quartier, /Kalaban/);
  // Full read-back was spoken before any confirmation was possible.
  assert.ok(keys(spoken).includes('readBackIntro'));
  assert.ok(keys(spoken).includes('delivery')); // à confirmer
  assert.ok(keys(spoken).includes('cod'));
  const done = converse(['ɔwɔ'], s);
  assert.equal(done.s.step, 'done');
});

test('no order without explicit ɔwɔ: French oui at summary does not confirm', () => {
  const { s } = converse(['n bɛ bazin ɲini', 'ɔwɔ', 'kelen', '76123456', 'ɔwɔ', 'Niamana']);
  assert.equal(s.step, 'summary');
  for (const weak of ['oui', 'je confirme', 'd accord', 'ok']) {
    const r = converse([weak], s);
    assert.notEqual(r.s.step, 'done', weak);
    assert.ok(keys(r.spoken).includes('confirmStrict'), weak);
  }
  assert.equal(converse(['awo'], s).s.step, 'done'); // fr-FR ASR garble of ɔwɔ
});

test('either/or clarification: vague « nin » with 2 results never picks first', () => {
  const { s, spoken } = converse(['n bɛ malo ɲini', 'nin']);
  assert.equal(s.step, 'results'); assert.equal(s.product, null);
  assert.match(says(spoken), /walima/);
  const picked = converse(['Riz 5'], s);
  assert.equal(picked.s.product.id, 'riz5'); assert.equal(picked.s.step, 'qty');
});

test('quantity in same breath + session memory: « malo fila », then « tuguni »', () => {
  const { s } = converse(['n bɛ sukaro fila ɲini', 'ɔwɔ', '70123456', 'ɔwɔ', 'Kalaban']);
  assert.equal(s.step, 'summary'); assert.equal(s.qty, 2); // qty step skipped
  const again = converse(['ɔwɔ'], s);
  assert.equal(again.s.step, 'done');
  const repeat = converse(['tuguni'], again.s); // same again, phone/quartier remembered
  assert.equal(repeat.s.step, 'summary');
  assert.equal(repeat.s.product.id, 'sukaro'); assert.equal(repeat.s.qty, 2);
});

test('corrections from summary return to read-back (qty, phone, quartier)', () => {
  const base = converse(['n bɛ bazin ɲini', 'ɔwɔ', 'fila', '70123456', 'ɔwɔ', 'Kalaban']).s;
  assert.equal(base.step, 'summary');
  const q = converse(['hakɛ saba'], base);
  assert.equal(q.s.qty, 3); assert.equal(q.s.step, 'summary');
  assert.ok(keys(q.spoken).includes('corrected'));
  const ph = converse(['nimɔrɔ yɛlɛma 76 98 76 54'], base);
  assert.equal(ph.s.step, 'phoneCheck'); assert.equal(ph.s.phone, '76987654');
  const phOk = converse(['ɔwɔ'], ph.s);
  assert.equal(phOk.s.step, 'summary'); // re-read-back after correction
  const qa = converse(['karche yɛlɛma Magnambougou'], base);
  assert.equal(qa.s.quartier, 'Magnambougou'); assert.equal(qa.s.step, 'summary');
  const add = converse(['faran kelen'], base);
  assert.equal(add.s.qty, 3); assert.equal(add.s.step, 'summary');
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

test('human handoff and cancel reachable mid-order; aide is help, not human', () => {
  const mid = converse(['n bɛ bazin ɲini', 'ɔwɔ', 'fila']).s;
  assert.equal(converse(['mɔgɔ'], mid).s.step, 'human');
  assert.equal(converse(['ban'], mid).s.step, 'cancelled');
  const help = converse(['aide, misali']);
  assert.ok(keys(help.spoken).includes('help'));
  assert.equal(help.s.step, 'seek');
});

test('error recovery escalates either/or -> examples -> stuck, never loops', () => {
  let s = converse(['n bɛ malo ɲini']).s;
  const r1 = converse(['zzz'], s); s = r1.s;
  assert.match(says(r1.spoken), /walima/); assert.equal(s.step, 'results');
  const r2 = converse(['zzz'], s); s = r2.s;
  assert.ok(keys(r2.spoken).includes('examples'));
  const r3 = converse(['zzz'], s);
  assert.equal(r3.s.step, 'stuck');
  assert.equal(converse(['mɔgɔ'], r3.s).s.step, 'human'); // escape hatch
});

test('phone: +223 stripped, digit words parsed, short number rejected kindly', () => {
  const a = converse(['n bɛ bazin ɲini', 'ɔwɔ', 'kelen', '+223 70 12 34 56']);
  assert.equal(a.s.phone, '70123456'); assert.equal(a.s.step, 'phoneCheck');
  const b = converse(['n bɛ bazin ɲini', 'ɔwɔ', 'kelen', 'wolonfila fu kelen fila']);
  assert.equal(b.s.step, 'phone'); // too short, stays, no crash
  assert.ok(keys(b.spoken).includes('phoneShort'));
  const fix = converse(['ayi'], a.s);
  assert.equal(fix.s.step, 'phone'); // read-back rejected -> re-ask
});

test('ayi at summary asks change-or-cancel instead of silently cancelling', () => {
  const base = converse(['n bɛ bazin ɲini', 'ɔwɔ', 'kelen', '70123456', 'ɔwɔ', 'Kalaban']).s;
  const r = converse(['ayi'], base);
  assert.equal(r.s.step, 'summary');
  assert.match(says(r.spoken), /yɛlɛma/);
  assert.equal(converse(['ban'], r.s).s.step, 'cancelled');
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

test('done never falsely claims order received (demo labelled, real -> cart)', () => {
  const demo = converse(['n bɛ bazin ɲini', 'ɔwɔ', 'kelen', '70123456', 'ɔwɔ', 'Kalaban', 'ɔwɔ']);
  assert.equal(demo.s.step, 'done');
  assert.ok(keys(promptFor(demo.s)).includes('demoDone'));
  assert.ok(!keys(promptFor(demo.s)).includes('received'));
  const real = { ...demo.s, product: { id: 'x', name: 'Bazin', priceCents: 6500 } };
  assert.ok(keys(promptFor(real)).includes('cartNext'));
  assert.ok(!keys(promptFor(real)).includes('received'));
});

test('qty/phone/quartier misses cap at stuck instead of looping forever', () => {
  const atQty = converse(['n bɛ bazin ɲini', 'ɔwɔ']).s;
  let s = atQty;
  for (let i = 0; i < 3; i++) s = converse(['zzz'], s).s;
  assert.equal(s.step, 'stuck');
  const atPhone = converse(['n bɛ bazin ɲini', 'ɔwɔ', 'kelen']).s;
  s = atPhone;
  for (let i = 0; i < 3; i++) s = converse(['12'], s).s;
  assert.equal(s.step, 'stuck');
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

test('v4 not connected: guided to connect or open account, inquiries gated', () => {
  const r = converse(['ani Sogoma', 'ca va'], createSession({ connected: false }));
  assert.equal(r.s.step, 'account');
  assert.ok(keys(promptFor(r.s)).includes('notConnected'));
  const gated = converse(['n bɛ malo ɲini'], r.s);
  assert.equal(gated.s.step, 'account');
  assert.ok(!gated.spoken.some((e) => e.type === 'search'));
  const login = converse(['don'], r.s);
  assert.ok(login.spoken.some((e) => e.type === 'navigate' && e.to === '/login'));
  assert.ok(keys(login.spoken).includes('connectGuide'));
  const reg = converse(['compte kura'], r.s);
  assert.ok(reg.spoken.some((e) => e.type === 'navigate' && e.to === '/register'));
  assert.ok(keys(reg.spoken).includes('openAccountGuide'));
});

test('v4 direct inquiry without greeting: connected answered, guest guided', () => {
  const c = converse(['n bɛ bazin ɲini'], createSession({ connected: true }));
  assert.equal(c.s.step, 'results');
  const g = converse(['n bɛ bazin ɲini'], createSession({ connected: false }));
  assert.equal(g.s.step, 'account');
});
