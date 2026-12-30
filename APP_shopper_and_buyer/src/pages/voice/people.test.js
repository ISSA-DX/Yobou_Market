// Ten invented customers, in the way ten real ones will test (training/users).
// Same shop, very different ways of speaking. Checks for all of them: the right
// basket, one question at a time, no price and no product that does not exist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession, handleUtterance, applySearchResults, applyActionResult, promptFor, hear, expandQuery, norm, correction, basketTotal } from './dialogue.js';
import { createDemoShop } from './shop.js';
import { PHRASES, bmPrice, bmTotal } from './phrases.js';

const GOODS = [['riz', 'Riz 25 kg', 18000], ['riz5', 'Riz 5 kg', 4000], ['huile', 'Huile 5 L', 7500], ['sucre', 'Sucre 1 kg', 750], ['bazin', 'Bazin riche', 6500], ['savon', 'Savon', 500], ['tel', 'Téléphone simple', 12500], ['pagne', 'Pagne wax', 5000]]
  .map(([id, name, priceCents]) => ({ id, name, priceCents, stock: 20 }));
const NAMES = new Set(['riche', 'simple']);
const find = (raw) => { const { words } = expandQuery(raw); return GOODS.filter((p) => words.some((w) => norm(p.name).includes(norm(w)))); };

/** Runs a conversation like the app does; returns everything she said. */
async function talk(lines, start = {}) {
  const shop = createDemoShop(); const said = []; const orders = [];
  let s = createSession({ step: 'seek', greeted: true, ...start });
  const speak = (effects) => { const l = effects.map((e) => (e.type === 'speak' ? PHRASES[e.key] : e.type === 'say' ? e : null)?.bm).filter(Boolean); if (l.length) said.push(l); };
  const step = async (text) => {
    const r = handleUtterance(s, text); s = r.session; let ask = r.reprompt; let then = null;
    const spoken = r.effects.filter((e) => ['speak', 'say'].includes(e.type));
    const action = r.effects.find((e) => e.type === 'act'); const look = r.effects.find((e) => e.type === 'search');
    if (action) {
      if (action.act === 'placeOrder') orders.push({ ...action, items: action.heard.map((i) => [i.productId, i.qty]) });
      const n = applyActionResult(s, action, await shop.perform(action)); s = n.session; ask = n.reprompt; then = n.then; spoken.push(...n.effects);
    }
    if (look) { const hits = find(look.query); s = applySearchResults(s, hits.length ? hits : GOODS.slice(0, 3), !hits.length, look.query); ask = true; }
    if (then) { speak(spoken); return step(then); }
    speak([...spoken, ...(ask ? promptFor(s) : [])]);
    return undefined;
  };
  for (const l of lines) { const t = hear(l, s, NAMES); if (t) await step(t); }
  return { s, said, orders, basket: (await shop.basket()).map((i) => [i.productId, i.qty]) };
}
const PEOPLE = {
  'T01 woman 25, Bamako, quick and short': [['malo', 'fila', 'san', '70 12 34 56', 'ɔwɔ', 'Kalaban, sugu kɛrɛfɛ', 'ɔwɔ', 'ɔwɔ', 'ɔwɔ'], [['riz', 2]], ['malo', 'fɔlɔ', 'fila']],
  'T02 man 35, French mixed in': [['je veux deux huiles', 'oui', 'ayi c\'est tout, n b\'a san', 'soixante seize douze trente quatre cinquante six', 'oui c\'est ça', 'Magnambougou près de l\'école', 'oui', 'c\'est bon', 'ɔwɔ'], [['huile', 2]]],
  'T03 woman 62, slow, asks again': [['n bɛ sukaro ɲini', 'segin', 'ɔwɔ', 'n ma faamu', 'saba', 'san', 'wolonwula fu, tan ni fila, bi saba ni naani, bi duuru ni wɔɔrɔ', 'ɔwɔ', 'n sigilen bɛ Lafiabougou, misiri kɛrɛfɛ', 'ɔwɔ', 'ɔwɔ', 'ɔwɔ'], [['sucre', 3]]],
  'T04 man 45, changes his mind': [['n bɛ malo ɲini', 'filanan', 'fila', 'ayi, saba', 'san', '65 43 21 00', 'ayi, 65 43 21 09', 'ɔwɔ', 'Sogoniko', 'ɔwɔ', 'ɔwɔ', 'ɔwɔ'], [['riz5', 3]]],
  'T05 woman 30, seller, noisy market': [['huuu bazen', 'ɔwɔ', 'fila', 'a taara sugu la kunun', 'san', '90 21 00 77', 'ɔwɔ', 'Banconi', 'ɔwɔ', 'ɔwɔ', 'ɔwɔ'], [['bazin', 2]]],
  'T06 man 20, gives everything at once': [['n bɛ savon duuru fɛ, Hamdallaye, 76 54 32 10', 'ɔwɔ', 'san', 'ɔwɔ', 'ɔwɔ', 'ɔwɔ'], [['savon', 5]]],
  'T07 woman 50, small budget': [['n ka wari ye 5000 dɔrɔn ye, n bɛ malo fɛ', 'ɔwɔ', 'kelen', 'n bɛ se k\'a lajɛ fɔlɔ wa', 'san', '79 11 22 33', 'ɔwɔ', 'Niamakoro', 'ɔwɔ', 'ɔwɔ', 'ɔwɔ'], [['riz5', 1]]],
  'T08 man 70, says the wrong thing first': [['n bɛ sukaro ɲini', 'ɔwɔ', 'fila', 'n ko tulu, sukaro tɛ', 'ɔwɔ', 'kelen', 'san', '66 00 11 22', 'ɔwɔ', 'Faladie', 'ɔwɔ', 'ɔwɔ', 'ɔwɔ'], [['huile', 1]]],
  'T09 woman 28, two products, removes one': [['n bɛ pagne ɲini', 'ɔwɔ', 'kelen', 'n bɛ savon fana fɛ', 'ɔwɔ', 'naani', 'pagne bɔ a la', 'san', '70 00 00 01', 'ɔwɔ', 'Kati, gare kɛrɛfɛ', 'ɔwɔ', 'ɔwɔ', 'ɔwɔ'], [['savon', 4]]],
  'T10 man 55, afraid, says his password': [['telefɔni', 'ɔwɔ', 'kelen', 'n ka mot de passe ye 1234', 'san', '78 90 12 34', 'ɔwɔ', 'Senou', 'ɔwɔ', 'nanbara tɛ wa', 'ɔwɔ', 'ɔwɔ'], [['tel', 1]]],
};
for (const [who, [first, want, alt]] of Object.entries(PEOPLE)) {
  test(who, async () => {
    const lines = alt ? [...alt, ...first.slice(2)] : first;
    const { s, said, orders } = await talk(lines);
    const story = said.map((l) => l.join(' ')).join('\n');
    assert.equal(orders.length, 1, `${s.step} part ${s.part}\n${story}`);
    assert.deepEqual(orders[0].items, want, story);
    assert.match(orders[0].phone, /^\d{8}$/); assert.ok(orders[0].quartier.length > 3);
    for (const turn of said) {
      // One question at a time, and she stops after it.
      const all = turn.join(' '); const asked = (all.match(/\?/g) || []).length;
      assert.ok(asked <= 1, `two questions: ${all}`);
      if (asked) assert.ok(all.slice(all.lastIndexOf('?') + 1).trim().split(/\s+/).length <= 3, `talks after the question: ${all}`);
      // Every price is a real one: a product of the shop or the basket's total.
      for (const m of all.match(/[^.]*dɔrɔmɛ [^.?]*ye\./g) || []) assert.ok(GOODS.some((p) => m.trim() === bmPrice(p.priceCents)) || /lajɛlen/.test(m), `unknown price: ${m}`);
    }
    // The last thing before « ɔwɔ » says the total and « cash ».
    const last = said.filter((t) => t.join(' ').includes('N ka komandi ci wa')).at(-1).join(' ');
    const total = basketTotal(orders[0].heard); assert.ok(last.includes(bmTotal(total)) && /cash/.test(last), last);
    assert.ok(!JSON.stringify(s.history).includes('1234') || !/T10/.test(who), 'a password was kept');
  });
}

test('corrections in one breath', () => {
  const c = (x) => correction(x) && [correction(x).wrong, correction(x).wanted];
  assert.deepEqual(c('ayi, saba'), ['', 'saba']); assert.deepEqual(c('fila tɛ, saba don'), ['fila', 'saba']);
  assert.deepEqual(c('non pas deux, trois'), ['deux', 'trois']); assert.deepEqual(c('n ko tulu, sukaro tɛ'), ['sukaro', 'tulu']);
  for (const t of ['ayi', 'n t\'a fɛ', 'n tɛ malo fɛ tugun', 'ayi i ni ce', 'n bɛ malo fɛ', 'je ne veux pas']) assert.equal(correction(t), null, t);
});
test('« ɔwɔ » before the total was said does not send the order', () => {
  const s = createSession({ step: 'summary', part: 2, readDone: false, phone: '70123456', quartier: 'Kalaban', basket: [{ key: 'a', productId: 'riz', name: 'Riz', qty: 1, priceCents: 5 }] });
  assert.ok(!handleUtterance(s, 'ɔwɔ').effects.some((e) => e.type === 'act'));
});
test('almost understood: she asks « … wa? » once, and never decides alone', () => {
  const r = handleUtterance(createSession({ step: 'seek' }), 'n bɛ sapala ɲini');
  assert.equal(r.session.step, 'guess'); assert.match(promptFor(r.session)[0].bm, /sabara wa\?/);
  assert.equal(handleUtterance(r.session, 'ɔwɔ').effects.at(-1).query, 'sabara');
  assert.equal(handleUtterance(r.session, 'ayi').session.step, 'seek');
  assert.equal(handleUtterance(r.session, 'n bɛ malo ɲini').effects.at(-1).type, 'search');
});
