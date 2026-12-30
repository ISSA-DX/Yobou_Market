// The whole assistant sits the exam: each sentence is said at a real moment of
// a purchase and we look at what Kan DOES, not at what it guessed.
//   node training/brain/school.mjs --new        the second, unseen exam
//   node training/brain/school.mjs --accents    spellings, accents, short answers
//   node training/brain/school.mjs --real       what real testers said (learn.mjs)
//   node training/brain/school.mjs [folder of another version of dialogue.js]
//   node training/brain/school.mjs --chatter sentences.txt   ordinary Bambara,
//     one sentence per line: nothing may be ordered, cancelled or emptied
import fs from 'node:fs';
import { EXAM as FIRST } from './exam.mjs';
import { EXAM as SECOND } from './exam2.mjs';
import { EXAM as THIRD } from './exam3.mjs';
import { noise } from './noise.mjs';

const arg = process.argv.slice(2);
// Real people, once learn.mjs has labelled sentences: --real
const REAL = JSON.parse(fs.readFileSync(new URL('heard.json', import.meta.url), 'utf8')).exam;
const EXAM = arg.includes('--new') ? SECOND : arg.includes('--accents') ? THIRD : arg.includes('--real') ? REAL : FIRST;
const chatter = arg.includes('--chatter') ? arg[arg.indexOf('--chatter') + 1] : null;
const dir = arg.find((a) => !a.startsWith('--') && a !== chatter);
const D = await import(dir ? new URL(`file://${dir}/dialogue.js`) : new URL('../../APP_shopper_and_buyer/src/pages/voice/dialogue.js', import.meta.url));

const P = [['riz', 'Riz 25 kg', 18000], ['bazin', 'Bazin riche', 6500], ['tel', 'Téléphone', 45000]].map(([id, name, priceCents]) => ({ id, name, priceCents, stock: 9 }));
const line = (p) => ({ key: `${p.id}/`, productId: p.id, name: p.name, qty: 2, priceCents: p.priceCents, product: p });
const S = (step, over = {}) => D.createSession({ greeted: true, connected: true, step, lastProduct: P[0], ...over });
const basket = [line(P[0]), line(P[1])];
const AT = {
  suggest: () => S('suggest', { basket: [line(P[0])], suggestion: { product: P[1], kind: 'with' } }),
  basket: () => S('basket', { basket: [...basket, { ...line(P[1]), key: 's/', productId: 's', name: 'Sucre 1 kg' }, { ...line(P[1]), key: 'h/', productId: 'h', name: 'Huile 5 L' }], product: P[0] }),
  results: () => S('results', { results: P }), seek: () => S('seek'),
};
const STEP = { yes: 'suggest', no: 'suggest', price: 'results', too_expensive: 'results', cheaper: 'results', choose: 'results', catalogue: 'seek', help: 'seek', hello: 'seek', search: 'seek', other: 'seek' };
const names = new Set(['riche']);
function act(sentence, session) {
  const text = D.hear ? D.hear(sentence, session, names) : sentence;
  if (text === '') return { ignored: true, session, keys: [], effects: [] };
  const r = D.handleUtterance(session, text);
  return { ...r, act: r.effects.find((e) => e.type === 'act')?.act, search: r.effects.find((e) => e.type === 'search'), keys: r.effects.filter((e) => e.type === 'speak').map((e) => e.key), present: r.effects.some((e) => e.type === 'present') };
}
const step = (r, ...x) => x.includes(r.session.step);
const RIGHT = {
  yes: (r) => step(r, 'qty', 'variant'), no: (r) => step(r, 'basket') && !r.search, more: (r) => step(r, 'seek') && !r.search, buy: (r) => step(r, 'phone', 'summary'),
  basket: (r) => r.act === 'readBasket', remove: (r) => r.act === 'removeItem', cancel: (r) => r.act === 'clearBasket',
  price: (r) => (step(r, 'results') && r.effects.some((e) => /sɔngɔ ye/.test(e.bm || ''))) || step(r, 'qty'), too_expensive: (r) => r.keys.includes('tooExpensive') || r.keys.includes('cheaper'),
  cheaper: (r) => r.keys.includes('cheaper'), delivery: (r) => r.keys.some((k) => k.startsWith('delivery')), delivery_when: (r) => r.keys.includes('deliveryWhen'),
  payment: (r) => r.keys.includes('payOnly'), look: (r) => r.keys.includes('lookFirst'), order_status: (r) => r.act === 'orderStatus',
  returns: (r) => step(r, 'human'), human: (r) => step(r, 'human'), repeat: (r) => r.keys.includes('repeatSlow'), wait: (r) => r.keys.includes('wait'),
  catalogue: (r) => r.present, help: (r) => r.keys.includes('help'), thanks: (r) => r.effects.some((e) => /I ni ce fana/.test(e.bm || '')) || step(r, 'bye'),
  bye: (r) => step(r, 'bye') || r.effects.some((e) => /ban wa/.test(e.bm || '')), hello: (r) => r.keys.some((k) => ['smalltalk', 'greetingIssa'].includes(k)),
  who: (r) => r.keys.includes('whoAmI'), quality: (r) => r.keys.includes('askQuality'), search: (r) => Boolean(r.search) && D.expandQuery(r.search.query).words.length <= 2,
  choose: (r) => step(r, 'qty'), other: (r) => r.ignored || r.session.misses > 0,
};

if (arg.includes('--json')) { // for report.mjs
  const DID = { clearBasket: 'emptied the basket', removeItem: 'took a product out', readBasket: 'read the basket', orderStatus: 'told the order status', setQty: 'changed the quantity' };
  const did = (r) => (r.ignored ? 'did not react' : r.act ? DID[r.act] || r.act : r.search ? 'searched for a product' : r.keys.some((k) => /^not(Understood|Heard)$/.test(k)) ? 'asked to say it again' : ({ guess: 'asked if it was a product', human: 'called a person', qty: 'chose a product', seek: 'asked what they want', results: 'stayed on the products', basket: 'stayed on the basket' })[r.session.step] || r.session.step);
  const out = { exams: [], answers: [] };
  for (const [exam, list] of [['Known test', FIRST], ['New sentences', SECOND], ['Accents and short answers', THIRD], ['Real people', JSON.parse(fs.readFileSync(new URL('heard.json', import.meta.url), 'utf8')).exam]]) {
    if (!list.length) continue;
    const check = ([t, w]) => { const r = act(t, AT[STEP[w] || 'basket']()); return [RIGHT[w](r), r]; };
    for (const [t, w] of list) { const [ok, r] = check([t, w]); out.answers.push({ exam, sentence: t, wanted: w, ok, did: ok ? '' : did(r) }); }
    for (const a of [0, 0.1, 0.2]) { const all = a ? Array.from({ length: 10 }, () => list.map(([t, w]) => [noise(t, a), w])).flat() : list; const right = all.filter((x) => check(x)[0]).length; out.exams.push({ exam, misheard: a * 100, right, of: all.length }); }
  }
  console.log(JSON.stringify(out));
} else if (chatter) {
  const lines = [...new Set(fs.readFileSync(chatter, 'utf8').split('\n').map((x) => x.trim()).filter((x) => x && x.split(' ').length <= 12))];
  const moments = { seek: AT.seek, results: AT.results, basket: AT.basket, summary: () => S('summary', { basket, phone: '70123456', quartier: 'Kalaban' }), cancelOrderAsk: () => S('cancelOrderAsk', { order: { id: 1 } }) };
  for (const [name, at] of Object.entries(moments)) {
    const n = {};
    for (const l of lines) { const r = act(l, at()); const k = r.act || (r.search ? 'search' : r.ignored ? 'ignored' : r.session.step === 'human' ? 'human' : r.session.step === 'cancelled' ? 'cancelled' : 'stays'); n[k] = (n[k] || 0) + 1; }
    console.log(name.padEnd(15), JSON.stringify(n));
  }
} else {
  const wrong = [];
  const exam = (list, show) => {
    let right = 0;
    for (const [text, want] of list) { const r = act(text, AT[STEP[want] || 'basket']()); if (RIGHT[want](r)) right += 1; else if (show) wrong.push(`  « ${text} » (${want}) → ${r.act || r.session.step} ${r.keys.slice(0, 3)}`); }
    return `${right}/${list.length} (${Math.round((100 * right) / list.length)} %)`;
  };
  console.log('does the right thing, clear speech ', exam(EXAM, true));
  for (const a of [0.1, 0.2]) console.log(`                      misheard ${a * 100} % `, exam(Array.from({ length: 10 }, () => EXAM.map(([t, w]) => [noise(t, a), w])).flat()));
  if (arg.includes('--wrong')) console.log(wrong.join('\n'));
}
