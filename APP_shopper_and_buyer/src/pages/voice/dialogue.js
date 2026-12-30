// Yobou Bambara conversation engine v4 — pure, testable dialogue state
// machine (no React, no network, no audio). VoiceAssistant.jsx renders it
// and performs the `search` effect against the catalogue API.
//
// Corrected concept (Issa, 2026-12-22): a real AI<->human conversation,
// embedded from launch. AI greets first (« Asalameliekum. I bissimillah
// Yobou Sugu Kan. »), human answers the greeting (waleikum Salam / Ça va /
// Salut / ini Yan tuma / ani Sogoma / Ani kile / Ani wula / Ani shu), AI
// asks wellbeing (« ABAA, I bee mungninina? » / « imago be Djuman Dela »,
// Issa wording, spelling to confirm). The AI is grounded in Yobou: it
// knows the live catalogue/products and Yobou rules, listens and answers
// inquiries once the human is connected to the customer platform; if not
// connected it guides them to connect or open an account (password typed
// on screen, never spoken). Remaining scenarios keep this interactive
// conversational design.
// v5 (Issa, 2026-12-30): the assistant ACTS. Most customers cannot read, so
// nothing may require a button, a password or the cart page. When the
// customer agrees, the engine emits { type: 'act', act, … }; the UI performs
// it against the real API and answers with applyActionResult(), which decides
// what to say and ask next, until the order is placed or cancelled.
//   addToCart · setQty · removeItem · readBasket · clearBasket ·
//   placeOrder · cancelOrder
// No account is needed: a silent guest session + phone number is enough.
//
// Design rules (Issa, 2026-12-22):
// - Spoken output is Bambara only; French lives on screen (`fr` fields).
// - Every spoken line carries a confidence label. Low = composed by Muse,
//   NOT validated Bambara: Issa must correct/record it (docs/BAMBARA-VOICE.md).
// - No order without an explicit spoken « ɔwɔ » at the read-back step.
//   A French « oui » / « je confirme » is NOT enough by voice (the on-screen
//   button remains an explicit tap confirmation).
// - Cash on delivery only. Delivery fee/time: « à confirmer », never invented.
// - Demo products are labelled; an empty real catalogue stays demo-only.
// - Human handoff (« mɔgɔ ») and cancel (« ban ») work at every step.
// - Corrections (product / quantity / phone / quartier) work at every step,
//   with the new value inline when the customer gives it in one breath.
// - Ambiguity is resolved with a short either/or question, never by silently
//   picking the first result. Misses escalate: either/or -> examples ->
//   tap/human. The assistant never loops forever and never fakes being human.
import { PHRASES, SYNONYMS, bmNumber, bmPrice, bmTotal, bmDigits } from './phrases.js';
import { fold, productWord, meaning, tokens, guessWord } from './brain.js';
import { slotsIn } from './foresee.js';

export const BM_NUM = { kelen: 1, fila: 2, fla: 2, saba: 3, naani: 4, nani: 4, duuru: 5, duru: 5, woro: 6, wooro: 6, wolonwula: 7, wolonfila: 7, segi: 8, segin: 8, kononton: 9, tan: 10, mugan: 20, fu: 0, zero: 0 };
export const FR_NUM = { zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60 };

// Fold Bambara letters so fr-FR ASR garbles still match (ɔwɔ -> owo, mɔgɔ -> mogo).
export const norm = fold;

// Explicit spoken confirmation. Deliberately excludes French oui/confirme.
export const OWO = /\b(owo|awo|awou|avoue|awɔ)\b/;
export const YES_FR = /\b(oui|d accord|correct|exact|confirme|confirmer|valide|ok|onhon)\b/;
export const NO = /\b(ayi|aie|non|ma nye|faux|erreur|pas correct)\b/;

// Where money or a sent order is at stake, a stray « ɔwɔ » inside a longer or
// contradictory sentence is not a confirmation: it must be the whole answer.
// « mɔgɔ » (person) and « ban » (finish) are everyday words: alone or in a
// clear request they are commands, inside a longer sentence they are not.
const count = (t) => t.split(/[^a-z0-9]+/).filter(Boolean).length;
const ASKS_HUMAN = (t) => /\b(personne|humain|agent|whatsapp|vendeur|responsable)\b/.test(t)
  || (/\bmogo\b/.test(t) && (count(t) <= 2 || (count(t) <= 9 && /\b(wele|fe|kuma|deme|ka n)\b/.test(t))));
const ASKS_STOP = (t) => /\b(annuler|annulez|annule|arreter|stop|laisser tomber)\b/.test(t)
  || (/\b(ban|dabila)\b/.test(t) && (count(t) <= 3 || (count(t) <= 7 && /\b(n b a fe|komandi)\b/.test(t)))
    && !/\b(ma|te|kana|man) (\w+ )?(ban|dabila)\b/.test(t));

export const SECRET = /\b(mot de passe|mo de passe|modepasse|password|code secret|code pin|pin|gundo|dogolen kode|kode)\b/;
// Only as the whole answer to a yes-or-no question.
const YES_SHORT = /^(oui|ouais|voila|ok|d accord|bon|c est (bon|ca|bien)( ca)?|oui c est (bon|ca)|a ka nyi|a kanyi|o ka nyi|tinye( don)?|o ye|onhon|anhan|ohon)( de| wi| oui| meme)?$/;
const REFUSES = /\b(n te (a |o )?(fe|san)|ne veux (plus|pas)|veux (plus|pas))\b/;

export const saysOwo = (t) => OWO.test(t) && !NO.test(t) && t.split(/[^a-z0-9]+/).filter(Boolean).length <= 4;

const say = (bm, fr, confidence = 'low', extra = {}) => ({ type: 'say', bm, fr, confidence, ...extra });
const phrase = (key, extra = {}) => ({ type: 'speak', key, confidence: PHRASES[key]?.confidence || 'low', ...extra });
const ack = () => phrase('ack');
// Nobody says « I have understood » ten times in a row.
const ACKS = ['ack', 'ackOk', 'ackFine'];
const tidy = (s, effects) => effects.filter((e, i) => e.key !== 'ack' || effects[i - 1]?.key !== 'ack')
  .map((e) => (e.key === 'ack' ? phrase(ACKS[(s.history?.length || 0) % ACKS.length]) : e));

export function createSession(over = {}) {
  return {
    step: 'greeting', connected: null, userName: '', results: [], notFound: false, product: null, qty: 1,
    phone: '', quartier: '', query: '',
    // Session memory: what the customer already told us, so « tuguni »
    // (the same again), « faran kelen » (add one) and pronouns can work.
    lastProduct: null, lastQty: null, lastQuery: '', pendingQty: null,
    misses: 0, pendingClarify: null, returnTo: null, greeted: false,
    lastPrompt: [], history: [],
    // What is really in the server basket (mirrored after every action),
    // the chosen variant, and the order placed in this conversation.
    basket: [], variant: null, order: null, checkingOut: false,
    // « Cheap », or « I only have … »: applied to the next results.
    cheap: false, budget: null, overBudget: false,
    // Questions the assistant asks on its own; it stops after a « no ».
    suggestion: null, proposals: 0, declined: false,
    // The read-back has three short parts, each with one question:
    // 0 products and prices · 1 place and phone · 2 pay on delivery, send?
    part: 2, readDone: true, guess: null, slow: 0,
    ...over,
  };
}

// « waa tan ni fila ni kɛmɛ duuru » → 12500; also « tan ni kelen », « bi saba ».
function bmAmount(words) {
  const small = (w) => {
    const v = w.filter((x) => x !== 'ni'); let n = 0;
    for (let i = 0; i < v.length; i++) {
      if (v[i] === 'bi' && BM_NUM[v[i + 1]] >= 3) { n += BM_NUM[v[i + 1]] * 10; i += 1; } else if (v[i] in BM_NUM) n += BM_NUM[v[i]]; else return null;
    }
    return n;
  };
  const cut = (w, sign) => { const i = w.indexOf(sign); return i < 0 ? [w, null] : [w.slice(0, i), w.slice(i + 1)]; };
  const [, big] = cut(words, 'waa');
  const [thousands, afterThousands] = big ? cut(big, 'keme') : [null, cut(words, 'keme')[1]];
  let total = big ? (small(thousands) || 1) * 1000 : 0;
  if (afterThousands) {
    const [head, ...rest] = afterThousands; const many = BM_NUM[head] > 0 && BM_NUM[head] < 10;
    total += (many ? BM_NUM[head] : 1) * 100 + (small(many ? rest : afterThousands) || 0);
  }
  return big || afterThousands ? total : small(words);
}
const isBmNumber = (w) => w in BM_NUM || ['ni', 'bi', 'waa', 'keme'].includes(w);
/** The numbers said in Bambara, as runs of words: [[« waa », « fila »], …]. */
function bmRuns(words) {
  const runs = []; let run = [];
  const end = () => { while (run.at(-1) === 'ni' || run.at(-1) === 'bi') run.pop(); if (run.length) runs.push(run); run = []; };
  words.forEach((w, i) => {
    if (!isBmNumber(w) || (w === 'ni' && !run.length) || (w === 'bi' && !(BM_NUM[words[i + 1]] >= 3))) end(); else run.push(w);
  });
  end();
  return runs;
}
// Two digits in French: « soixante seize » → 76, « quatre vingt dix sept » → 97.
function frPairs(words) {
  const out = []; let i = 0;
  while (i < words.length) {
    const w = words[i];
    if (/^\d+$/.test(w)) { out.push(w); i += 1; continue; }
    let n = FR_NUM[w];
    if (n == null) { i += 1; continue; }
    i += 1;
    if (w === 'quatre' && /^vingts?$/.test(words[i] || '')) { n = 80; i += 1; }
    if (n >= 20) {
      if (words[i] === 'et') i += 1;
      const next = FR_NUM[words[i]];
      if (next > 0 && next < (n === 60 || n === 80 ? 20 : 10)) { n += next; i += 1; if (next === 10 && FR_NUM[words[i]] >= 7 && FR_NUM[words[i]] < 10) { n += FR_NUM[words[i]]; i += 1; } }
    } else if (n === 10 && FR_NUM[words[i]] >= 7 && FR_NUM[words[i]] < 10) { n += FR_NUM[words[i]]; i += 1; }
    out.push(String(n));
  }
  return out;
}

export function parseNumber(t) {
  const s = norm(t);
  const d = s.match(/\d+/); if (d) return parseInt(d[0], 10);
  const w = s.split(/\W+/).filter(Boolean);
  for (const run of bmRuns(w)) { const n = bmAmount(run); if (n > 0) return n; }
  const f = frPairs(w).map(Number).find((n) => n > 0);
  return f || null;
}

/** An amount of money in FCFA. Market prices in Bambara count 5-franc coins. */
export function parseMoney(t) {
  const s = norm(t).replace(/(\d)[ .](?=\d{3}\b)/g, '$1');
  const d = s.match(/\d+/);
  if (d) return Number(d[0]) * (/\bdorome\b/.test(s) ? 5 : 1);
  const w = s.split(/\W+/).filter(Boolean);
  const mille = w.indexOf('mille');
  if (mille >= 0) return (Number(frPairs(w.slice(0, mille)).at(-1)) || 1) * 1000;
  const n = Math.max(0, ...bmRuns(w).map(bmAmount));
  return n >= 20 ? n * 5 : null;
}

export function parsePhone(raw) {
  const clean = (x) => (x.startsWith('223') && x.length > 8 ? x.slice(3) : x);
  let digits = clean(String(raw).replace(/\D/g, ''));
  if (digits.length < 8) {
    // Said one by one or two by two, in Bambara or French.
    const w = norm(raw).split(/\W+/).filter(Boolean);
    const said = []; let run = [];
    const flush = () => { if (run.length) { const n = bmAmount(run); if (n != null) said.push(String(n)); } run = []; };
    if (w.some((x) => x in BM_NUM && !(x in FR_NUM))) {
      w.forEach((x, i) => {
        if (x === 'ni' && run.length) return run.push(x);
        if (x === 'bi') { flush(); return run.push(x); }
        if (!(x in BM_NUM)) { flush(); return /^\d+$/.test(x) ? said.push(x) : undefined; }
        const joins = run.at(-1) === 'ni' || run.at(-1) === 'bi';
        if (!joins) flush();
        return run.push(x) && w[i + 1] !== 'ni' && flush();
      });
      flush();
    } else said.push(...frPairs(w));
    digits = clean(said.join(''));
  }
  return digits.slice(0, 8);
}

export function expandQuery(raw) {
  const t = norm(raw)
    .replace(/\b(je cherche|je veux|je voudrais|donnez moi|montrez moi|n be|be nini|nini|a fo|i be|san|fe|song o|prix|combien|coute|joli)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const all = t.split(/\W+/).filter((w) => w.length > 2 && !(w in BM_NUM) && !(w in FR_NUM));
  // Market words are recognised even slightly misheard; when there is one,
  // the small talk around it is not searched for.
  const known = all.filter((w) => productWord(w));
  const words = known.length ? known : all;
  const mapped = [...new Set(words.map((w) => SYNONYMS[productWord(w)] || w))];
  return { text: mapped.join(' ') || raw.trim(), words: mapped, known: known.length > 0 };
}

// Stock is only claimed when the catalogue actually says so. Unknown stock
// (demo items, older payloads) is never presented as « in stock ».
export function stockState(p) {
  if (!p) return 'unknown';
  if (typeof p.stock === 'number') return p.stock > 0 ? 'in' : 'out';
  if (Array.isArray(p.variants) && p.variants.length) {
    const n = p.variants.filter((v) => v.active !== false).reduce((a, v) => a + (v.stock || 0), 0);
    return n > 0 ? 'in' : 'out';
  }
  return 'unknown';
}

const eitherOr = (a, b) => say(
  `${a} walima ${b}? A fɔ kelen tɔgɔ.`,
  `Lequel : ${a} ou ${b} ? Dites un nom.`, 'low');

// Variant rows a customer can choose from, with a speakable label.
export function sellableVariants(p) {
  return (p?.variants || []).filter((v) => v.active !== false && (v.stock == null || v.stock > 0))
    .map((v) => ({ ...v, label: [v.color, v.size, v.material, v.quality].filter(Boolean).join(' ') }));
}
export const basketTotal = (basket) => basket.reduce((sum, i) => sum + i.priceCents * i.qty, 0);
const basketLines = (s) => s.basket.map((i) => say(
  `${bmNumber(i.qty)} ${i.name}. ${bmPrice(i.priceCents)}`, `${i.qty} × ${i.name}.`, 'medium'));
const act = (name, extra = {}) => ({ type: 'act', act: name, ...extra });
// Wait for the UI to perform an action; it answers via applyActionResult.
const doing = (s, name, extra = {}, lead = []) => ({
  session: { ...s, step: 'acting', from: s.step, misses: 0 }, effects: tidy(s, [...lead, act(name, extra)]), reprompt: false,
});
// Basket line the customer named ("a bɔ bazin"), or null when unclear.
function basketItemIn(s, t) {
  if (s.basket.length === 1) return s.basket[0];
  const words = t.split(/\W+/).filter((w) => w.length > 2).map((w) => norm(SYNONYMS[w] || w));
  const hits = s.basket.filter((i) => words.some((w) => norm(i.name).includes(w)));
  return hits.length === 1 ? hits[0] : null;
}
// --- Anticipation: the assistant asks first ---------------------------------
// What people usually take together at a Malian market, by product word.
const TOGETHER = {
  riz: ['huile', 'oignon', 'sucre', 'poisson'], huile: ['riz', 'savon'], 'thé': ['sucre'], 'café': ['sucre', 'lait', 'pain'],
  bazin: ['chaussures', 'foulard'], tissu: ['chaussures'], 'téléphone': ['chargeur', 'écouteur', 'coque', 'carte'], ordinateur: ['sac', 'souris'],
};
const has = (p, word) => norm(p.name).split(/[^a-z0-9]+/).some((w) => w.startsWith(norm(word).slice(0, 6)));
/** One product worth proposing with what is already in the basket, or null. */
export function companionFor(product, basket, products, own = []) {
  const free = products.filter((p) => p.id !== product?.id && stockState(p) !== 'out' && !basket.some((i) => i.productId === p.id));
  // What this customer usually takes with it comes before what people take.
  for (const id of own) { const hit = free.find((p) => p.id === id); if (hit) return hit; }
  for (const [word, others] of Object.entries(TOGETHER)) {
    if (!product || !has(product, word)) continue;
    for (const o of others) { const hit = free.find((p) => has(p, o)); if (hit) return hit; }
  }
  return null;
}
/** Ask about one product: kind = usual (bought before) · with · idea. */
export const propose = (s, product, kind, qty = null) => ({
  ...s, step: 'suggest', suggestion: { product, kind, qty }, proposals: s.proposals + 1, misses: 0,
});

// Next thing needed before the order can be read back.
function checkout(s, lead = []) {
  const step = !s.phone ? 'phone' : !s.quartier ? 'quartier' : 'summary';
  return finish({ ...s, checkingOut: true, step, part: 0, returnTo: null, misses: 0 }, lead);
}

function promptEffects(s) {
  switch (s.step) {
    case 'greeting': return [phrase('greetingIssa')];
    case 'wellbeing': return [phrase('wellbeingAsk')];
    case 'account': return [phrase('notConnected'), phrase('accountChoice')];
    case 'seek': return [phrase('whatSeek')];
    case 'results': {
      const out = [phrase(s.overBudget ? 'overBudget' : s.notFound ? 'notFound' : 'found')];
      s.results.slice(0, 3).forEach((pr, i) => {
        out.push(say(`Sugandi ${bmNumber(i + 1)}: ${pr.name}. ${bmPrice(pr.priceCents)}`,
          `Choix ${i + 1} : ${pr.name}.`, 'medium'));
        if (stockState(pr) === 'out') out.push(phrase('outOfStock'));
      });
      if (s.results.length > 3) out.push(say('Sugandi wɛrɛw bɛ ekran kan.', 'Autres choix à l’écran.', 'low'));
      out.push(phrase(s.results.length === 1 ? 'isRight' : 'whichOne'));
      return out;
    }
    case 'qty': {
      const out = [];
      if (s.product) out.push(say(`${s.product.name}. ${bmPrice(s.product.priceCents)}`, s.product.name, 'medium'));
      // One question only: the usual quantity, or how many.
      if (s.lastQty && s.lastProduct?.id === s.product?.id) {
        out.push(say(`Tuma tɛmɛnen, i ye ${bmNumber(s.lastQty)} ta. O hakɛ tuguni wa?`,
          `La dernière fois : ${s.lastQty}. La même quantité ?`, 'low'));
        return out;
      }
      out.push(phrase('howManyShort'));
      return out;
    }
    case 'phone': return [phrase('phoneAsk')];
    case 'phoneCheck': return [
      say(`N bɛ i ka nimɔrɔ segin k'a fɔ: ${bmDigits(s.phone)}.`, `Je répète votre numéro : ${s.phone.split('').join(' ')}.`, 'medium'),
      phrase('isRight'),
    ];
    case 'quartier': return [phrase('placeAsk')];
    case 'summary': {
      // Read back exactly what the server basket holds — that is what will
      // be ordered — in three short parts, each ending with one question.
      const total = say(bmTotal(basketTotal(s.basket)), 'Total produits.', 'medium');
      if (s.part === 0) return [...basketLines(s), total, phrase('isRight')];
      if (s.part === 1) {
        return [say(`Karche: ${s.quartier}.`, `Quartier : ${s.quartier}.`, 'medium'),
          say(`Nimɔrɔ: ${bmDigits(s.phone)}.`, `Téléphone : ${s.phone.split('').join(' ')}.`, 'medium'), phrase('isRight')];
      }
      return [total, phrase('cod'), phrase('delivery'), phrase('sendIt')];
    }
    case 'variant': {
      const rows = sellableVariants(s.product).slice(0, 6);
      return [phrase('chooseVariant'), ...rows.map((v, i) => say(
        `${bmNumber(i + 1)}: ${v.label}.`, `${i + 1} : ${v.label}.`, 'medium'))];
    }
    case 'suggest': {
      const { product: p, kind, qty } = s.suggestion;
      // What it is, what it costs, then the question: she stops after it.
      const price = say(`${kind === 'usual' ? '' : `${p.name}. `}${bmPrice(p.priceCents)}`, `${p.name}.`, 'medium', { price: true });
      if (kind === 'usual') return [say(`Tuma tɛmɛnen, i ye ${qty > 1 ? `${p.name}, ${bmNumber(qty)},` : p.name} san.`, `La dernière fois vous avez pris : ${qty > 1 ? `${qty} × ` : ''}${p.name}.`), price, phrase('wantAgain')];
      return kind === 'with' ? [phrase('inBasket'), price, phrase('wantAlso')] : [price, phrase('wantThis')];
    }
    case 'basket': return [phrase('addedShort')];
    case 'basketReview': return s.basket.length === 0
      ? [phrase('basketEmpty')]
      : [phrase('basketIntro'), ...basketLines(s), say(bmTotal(basketTotal(s.basket)), 'Total produits.', 'medium'), phrase('buyNow')];
    case 'removeWhich': return [phrase('whichRemove'), ...basketLines(s)];
    case 'ordered': return [phrase('ordered'), phrase('afterOrder')];
    case 'cancelOrderAsk': return [phrase('cancelOrderAsk')];
    case 'acting': return [];
    // Sample catalogue only: nothing was ordered, and we say so.
    case 'done': return [phrase('demoDone'), phrase('thanks')];
    case 'cancelled': return [phrase('cancelled')];
    case 'human': return [phrase('human')];
    case 'bye': return [phrase('thanks')];
    case 'stuck': return [phrase('callPerson')];
    case 'guess': return [say(`${s.guess.word} wa?`, `Vous avez dit : ${s.guess.fr} ?`)];
    default: return [];
  }
}

// Effects the UI should speak when entering the session's current step.
// Records them so « segin dɔɔnin dɔɔnin » can repeat them slower.
export function promptFor(session) {
  const effects = promptEffects(session);
  session.lastPrompt = effects;
  // The caller puts this back to false when she was cut before the end.
  if (session.step === 'summary') session.readDone = true;
  return effects;
}

export function applySearchResults(session, list, notFound, query = '') {
  let results = list || []; let overBudget = false;
  if (session.cheap || session.budget) {
    results = [...results].sort((a, b) => a.priceCents - b.priceCents);
    const within = results.filter((p) => !session.budget || p.priceCents <= session.budget);
    overBudget = !within.length && results.length > 0;
    if (within.length) results = within;
  }
  const s = { ...session, results, notFound: !!notFound, query, step: 'results', misses: 0, pendingClarify: null, cheap: false, budget: null, overBudget };
  if (query) s.lastQuery = query;
  return s;
}


// « the first / second / last one »
const ORDINAL = (t, last) => (/\b(folo|premier|premiere)\b/.test(t) ? 1 : /\b(filanan|deuxieme|second)\b/.test(t) ? 2 : /\b(sabanan|troisieme)\b/.test(t) ? 3 : /\b(laban|dernier|derniere)\b/.test(t) ? last : null);

// « I am looking for / I want / do you have … ».
const SEARCHING = /\b(nyini|feere|mako|jira|je cherche|je veux|je voudrais|avez vous|vous avez|il me faut|donne|n be \w+ fe|di n ma|ka \w+ san)\b/;

export const GREETING_REPLY = /\b(waleikum|walaikum|wa alaikum|alaikum salam|ca va|salut|bonjour|bonsoir|ini yan tuma|i ni yan tuma|ani sogoma|a ni sogoma|ani kile|a ni kile|ani wula|a ni wula|ani shu|ani su|a ni su|i ni sogoma|i ni tile|i ni wula|i ni su)\b/;
export const WELLBEING_OK = /\b(kene|here|ca va|bien|tres bien|alhamdoulillah|alhamdulillah|i ni ce|merci|tout va bien|a ka nye|ka nye)\b/;
// After the greetings everyone goes straight to shopping. Most customers
// cannot type a password, so having no account never blocks a purchase;
// « don » / « compte kura » still open the sign-in and sign-up pages.
function afterGreeting(s, lead = []) {
  return finish({ ...s, step: 'seek', greeted: true, misses: 0 },
    [...lead, ...(s.connected ? [phrase('connectedWelcome')] : []), phrase('knowYobou'), { type: 'present' }], { reprompt: false });
}

function finish(s, effects, { reprompt = true } = {}) {
  // `effects` = what to say now; when the step changed the UI then speaks
  // promptFor(s). When staying, scenario speech already ends with a question.
  return { session: s, effects: tidy(s, effects), reprompt };
}

// She takes the blame, never the customer, and never uses the same words
// twice in a row. 1: the same question, easier. 2: pictures. 3: a person.
const sorry = (s) => phrase((s.history?.length || 0) % 2 ? 'notUnderstood' : 'notHeard');
const giveUp = (s) => finish({ ...s, step: 'stuck', stuckAt: s.step, misses: 3 }, [sorry(s), phrase('callPerson')], { reprompt: false });

function miss(s, raw) {
  const misses = s.misses + 1;
  const next = { ...s, misses };
  if (misses >= 3) return giveUp(next);
  if (misses === 2) return finish(next, [sorry(next), phrase('touchPicture')]);
  // First miss: targeted either/or for the current step beats « répétez ».
  const opts = {
    seek: () => eitherOr('malo', 'bazin'),
    results: () => (s.results.length >= 2
      ? eitherOr(s.results[0].name, s.results[1].name)
      : phrase('choose')),
    qty: () => eitherOr(bmNumber(1), bmNumber(2)),
    phoneCheck: () => phrase('isRight'),
    summary: () => phrase((s.part ?? 2) < 2 ? 'isRight' : 'sendIt'),
    phone: () => phrase('quietPhone'), quartier: () => phrase('quietPlace'), basket: () => phrase('buyNow'), basketReview: () => phrase('buyNow'),
  }[s.step];
  return finish(next, [sorry(next), ...(opts ? [opts()] : [])], { reprompt: !opts });
}

function pickProduct(s, pick, lead = []) {
  if (stockState(pick) === 'out') {
    const alt = s.results.filter((p) => p.id !== pick.id && stockState(p) !== 'out')
      .sort((a, b) => a.priceCents - b.priceCents).slice(0, 3);
    const next = { ...s, results: alt.length ? alt : s.results, notFound: alt.length ? s.notFound : true, misses: 0 };
    const effects = [...lead, phrase('outOfStock')];
    if (alt.length) {
      effects.push(phrase('cheaper'));
      alt.forEach((pr, i) => effects.push(say(`Sugandi ${bmNumber(i + 1)}: ${pr.name}. ${bmPrice(pr.priceCents)}`, `Alternative ${i + 1} : ${pr.name}.`, 'medium')));
      effects.push(phrase('choose'));
    } else effects.push(phrase('whatSeek'));
    return finish({ ...next, step: alt.length ? 'results' : 'seek' }, effects, { reprompt: false });
  }
  const next = {
    ...s, product: pick, lastProduct: pick, lastQty: s.lastProduct?.id === pick.id ? s.lastQty : null, variant: null, qty: s.pendingQty || 1, misses: 0, pendingClarify: null, checkingOut: false,
  };
  const variants = sellableVariants(pick);
  if (variants.length > 1) return finish({ ...next, step: 'variant' }, lead);
  if (variants.length === 1) next.variant = variants[0];
  return askQtyOrAdd(next, lead);
}

// Quantity already given in the same breath (« malo fila ») goes straight
// into the basket.
function askQtyOrAdd(s, lead = []) {
  if (s.pendingQty) return afterSlot({ ...s, qty: s.pendingQty, lastQty: s.pendingQty, pendingQty: null }, [...lead, ack()]);
  return finish({ ...s, step: 'qty' }, lead);
}

const namedLine = (s, text) => {
  const { words, known } = expandQuery(text);
  const hits = known ? s.basket.filter((i) => words.some((w) => norm(i.name).includes(norm(w)))) : [];
  return hits.length === 1 ? hits[0] : null;
};
/**
 * A correction in one breath → { wrong, wanted }, or null.
 * « ayi, saba » · « fila tɛ, saba don » · « non pas deux, trois » ·
 * « n ko tulu, sukaro tɛ » · « a tɛ fila ye, saba ».
 */
export function correction(raw) {
  const t = norm(raw).replace(/[,.;!?]+/g, ' , ').replace(/\s+/g, ' ').trim();
  if (count(t) > 12) return null;
  let wrong = ''; let rest = t.replace(/^(eh |ah |hon |ayi dun |attends )/, '');
  const cut = (re) => { const m = rest.match(re); if (m) { wrong = m[1]; rest = rest.replace(m[0], ' , '); } return Boolean(m); };
  const said = /\bn ko\b|\bje (?:dis|veux dire)\b|\bj ai dit\b/.test(rest);
  const denied = cut(/\b(?:c est )?pas (?:de |du |le |la |les )?([a-z0-9]+)/) || cut(/\b(?:a )?te ([a-z0-9]+) ye\b/) || cut(/\b([a-z0-9]+) te\b(?! [a-z]+ (?:fe|san)\b)/);
  const no = /^(ayi|non|aie)\b/.test(rest);
  if (!no && !denied && !said) return null;
  rest = rest.replace(/^(ayi|non|aie)\b/g, ' ').replace(/\b(n ko|je dis|je veux dire|j ai dit|plutot|don|do|de)\b/g, ' ').replace(/[\s,]+/g, ' ').trim();
  if (!rest || /^(n|a|i|o|nin)$/.test(rest) || /\b(fe|san|veux)\b/.test(rest) && !expandQuery(rest).known) return null;
  return parseNumber(rest) || expandQuery(rest).known || parsePhone(rest).length === 8 ? { wrong, wanted: rest } : null;
}

// Which basket line a quantity change is about: the one named, the only
// one, or the last product talked about.
function lineToChange(s, t) {
  return basketItemIn(s, t) || s.basket.find((i) => i.productId === s.lastProduct?.id) || null;
}

function afterSlot(s, lead = []) {
  // A corrected slot returns to the read-back so the customer re-confirms
  // the whole order; a fresh slot advances the normal flow.
  if (s.returnTo === 'summary' && s.phone && s.quartier) {
    return finish({ ...s, step: 'summary', part: s.part === 0 ? 0 : 1, returnTo: null, misses: 0 }, [...lead, phrase('corrected')]);
  }
  if (s.checkingOut) return checkout(s, lead);
  if (!s.product) return finish({ ...s, step: 'seek', misses: 0 }, lead);
  // Product + quantity known: put it in the basket right away.
  return doing(s, 'addToCart', { product: s.product, variant: s.variant, qty: s.qty }, lead);
}

// Main entry: one customer utterance -> { session, effects, reprompt }.
// A `search` effect asks the UI to query the catalogue, then call
// applySearchResults + promptFor. Everything else is self-contained.
export function handleUtterance(session, rawInput) {
  const raw = String(rawInput || '').trim();
  const s = { ...session, history: [...(session.history || []), raw].slice(-20) };
  const t = norm(raw);
  if (!raw) return miss(s, raw);

  // A password or secret code is typed, never spoken: not kept, not repeated,
  // not sent anywhere from here.
  if (SECRET.test(t)) {
    return finish({ ...s, history: [...(session.history || []), '(secret)'].slice(-20), misses: 0 }, [phrase('neverSecret')]);
  }

  // Phone or neighbourhood said before we asked: keep them, never ask twice.
  // They are read back with the rest before anything is ordered.
  if (['greeting', 'wellbeing', 'seek', 'results', 'suggest', 'variant', 'qty', 'basket', 'basketReview'].includes(s.step)) {
    const early = slotsIn(raw);
    if (early.phone || early.place) {
      const kept = { ...s, ...(early.phone ? { phone: early.phone } : {}), ...(early.place ? { quartier: early.place } : {}) };
      return early.rest.length > 1 ? handleUtterance(kept, early.rest) : finish({ ...kept, misses: 0 }, [ack()]);
    }
  }

  // --- Conversation opening: greeting -> wellbeing -> connected/account ---
  if (s.step === 'greeting') {
    if (ASKS_HUMAN(t)) return finish({ ...s, step: 'human', misses: 0 }, []);
    if (ASKS_STOP(t)) return finish({ ...s, step: 'cancelled', misses: 0 }, []);
    if (GREETING_REPLY.test(t)) {
      return finish({ ...s, step: 'wellbeing', greeted: true, misses: 0 }, []);
    }
    if (WELLBEING_OK.test(t)) return afterGreeting(s, [phrase('wellbeingGood')]);
    // Human skipped greetings and asked directly: answer, never force a script.
    return handleUtterance({ ...s, step: 'seek', greeted: true }, raw);
  }
  if (s.step === 'wellbeing') {
    if (ASKS_HUMAN(t)) return finish({ ...s, step: 'human', misses: 0 }, []);
    if (ASKS_STOP(t)) return finish({ ...s, step: 'cancelled', misses: 0 }, []);
    if (WELLBEING_OK.test(t) || GREETING_REPLY.test(t)) {
      return afterGreeting(s, [phrase('wellbeingGood')]);
    }
    // Direct inquiry instead of wellbeing answer.
    return handleUtterance({ ...s, step: 'seek', greeted: true }, raw);
  }
  if (s.step === 'account') {
    if (ASKS_HUMAN(t)) return finish({ ...s, step: 'human', misses: 0 }, []);
    if (ASKS_STOP(t)) return finish({ ...s, step: 'cancelled', misses: 0 }, []);
    if (/\b(compte kura|ouvrir|creer|inscription|register|nouveau compte|da compte)\b/.test(t)) {
      return finish({ ...s, step: 'account', misses: 0 },
        [phrase('openAccountGuide'), { type: 'navigate', to: '/register' }], { reprompt: false });
    }
    if (/\b(don|connecter|connexion|login|compte be|j ai un compte|se connecter)\b/.test(t)) {
      return finish({ ...s, step: 'account', misses: 0 },
        [phrase('connectGuide'), { type: 'navigate', to: '/login' }], { reprompt: false });
    }
    // Anything else: they would rather shop than sign in.
    return handleUtterance({ ...s, step: 'seek' }, raw);
  }
  if (s.step === 'acting') return finish(s, [phrase('wait')], { reprompt: false });

  // --- Turn-taking: repeat slower, wait, barge-in style short commands ---
  if (/\b(segin|repete|repeter|redire|doucement|lentement|dooni dooni|pas compris|ma faamu|je n ai pas compris)\b/.test(t)
      && !/\b(nimoro|numero)\b/.test(t)) {
    const replay = (s.lastPrompt?.length ? s.lastPrompt : promptEffects(s))
      .map((e) => ({ ...e, rate: 0.68 }));
    // Asked twice: she keeps speaking slowly from now on.
    return finish({ ...s, slow: (s.slow || 0) + 1, misses: 0 }, [phrase('repeatSlow'), ...replay], { reprompt: false });
  }
  if (/\b(makono|attends|attendez|un instant|une minute|doucement je reflechis)\b/.test(t)) {
    return finish({ ...s, misses: 0 }, [phrase('wait')], { reprompt: false });
  }

  if (/\b(qui es tu|tu es qui|ton nom|i togo|robot|intelligence artificielle|tu es humain)\b/.test(t)) {
    return finish({ ...s, misses: 0 }, [phrase('whoAmI')], { reprompt: true });
  }
  // --- Human handoff / cancel: reachable at every step ---
  if (ASKS_HUMAN(t)) return finish({ ...s, step: 'human', misses: 0 }, []);
  if (ASKS_STOP(t)) {
    // An order that was already sent is only cancelled after a second ɔwɔ;
    // before that, cancelling empties what we put in the basket.
    if (s.step === 'cancelOrderAsk') return finish({ ...s, misses: 0 }, [phrase('cancelOrderAsk')], { reprompt: false });
    if (s.step === 'ordered') return finish({ ...s, step: 'cancelOrderAsk', misses: 0 }, []);
    if (s.basket.length > 0) return doing(s, 'clearBasket');
    return finish({ ...s, step: 'cancelled', product: null, misses: 0 }, []);
  }
  if (s.step === 'cancelOrderAsk') {
    if (saysOwo(t)) return doing(s, 'cancelOrder', { orderId: s.order?.id });
    if (NO.test(t)) return finish({ ...s, step: 'ordered', misses: 0 }, [phrase('keptOrder'), phrase('afterOrder')], { reprompt: false });
    return finish({ ...s, misses: 0 }, [phrase('cancelOrderAsk')], { reprompt: false });
  }

  // --- Basket: hear it, take something out, buy — from any step ---
  const shopping = !['ordered', 'done', 'cancelled', 'bye', 'phone', 'phoneCheck', 'quartier'].includes(s.step);
  if (/\b(panier|pani|segi)\b/.test(t) && !/\b(a bo|bo|enleve|retire|supprime)\b/.test(t)) return doing(s, 'readBasket');
  if (shopping && s.basket.length > 0 && s.step !== 'removeWhich'
    && (/\b(a bo|bo a la|enleve|enlever|supprime|supprimer)\b/.test(t) && !/\bun de moins\b/.test(t))) {
    const item = basketItemIn(s, t);
    return item ? doing(s, 'removeItem', { item }) : finish({ ...s, step: 'removeWhich', misses: 0 }, []);
  }
  // --- « No, three » · « not two, three » · « I said oil, not sugar » ---
  const fix = correction(raw);
  if (fix) {
    if (s.step === 'phoneCheck' && parsePhone(fix.wanted).length === 8) return finish({ ...s, phone: parsePhone(fix.wanted), misses: 0 }, [ack()]);
    if (['basket', 'basketReview', 'summary', 'suggest'].includes(s.step) && s.basket.length && !(s.step === 'summary' && s.part === 1)) {
      const want = expandQuery(fix.wanted); const line = (fix.wrong && namedLine(s, fix.wrong)) || namedLine(s, fix.wanted) || s.basket.find((i) => i.productId === s.lastProduct?.id) || (s.basket.length === 1 ? s.basket[0] : null);
      const other = want.known && !namedLine(s, fix.wanted);
      const n = parseNumber(fix.wanted);
      if (other && line) return doing(s, 'removeItem', { item: line, then: fix.wanted }, [ack()]); // the wrong one out, the right one searched
      if (n >= 1 && n <= 99 && line && !other) return doing({ ...s, suggestion: null, step: s.step === 'suggest' ? 'basket' : s.step }, 'setQty', { item: line, qty: n }, [ack()]);
    }
    if (['results', 'qty', 'variant'].includes(s.step) && expandQuery(fix.wanted).known) return handleUtterance({ ...s, step: 'seek', product: null, pendingQty: null }, fix.wanted);
    if (s.step === 'qty' && parseNumber(fix.wanted)) return handleUtterance(s, String(parseNumber(fix.wanted)));
  }

  if (s.step === 'suggest') {
    const { product, qty: usualQty } = s.suggestion;
    const calm = { ...s, suggestion: null, misses: 0 };
    if (NO.test(t)) return finish({ ...calm, declined: true, step: s.basket.length ? 'basket' : 'seek' }, [ack()]);
    if (/\b(songo|joli|prix|combien|coute)\b/.test(t)) return finish({ ...s, misses: 0 }, promptEffects(s).filter((e) => e.price || e.key?.startsWith('want')), { reprompt: false });
    const buying = /\b(san sisan|commander|fini|c est tout)\b/.test(t) && s.basket.length;
    if (!buying && (saysOwo(t) || (/^(owo|awo|onhon)\b/.test(t) && !NO.test(t) && !expandQuery(raw).known) || YES_FR.test(t) || /\b(tuguni|san|o ye)\b/.test(t))) return pickProduct({ ...calm, results: [product], pendingQty: usualQty || null }, product, [ack()]);
    // Anything else is their own wish: treat it as if we had not asked.
    return handleUtterance({ ...calm, step: s.basket.length && buying ? 'basket' : /\b(were|autre|panier)\b/.test(t) && s.basket.length ? 'basket' : 'seek' }, raw);
  }
  if (s.step === 'removeWhich') {
    const n = parseNumber(t);
    const item = basketItemIn(s, t) || (n && s.basket[n - 1]) || null;
    if (item) return doing(s, 'removeItem', { item });
    if (NO.test(t)) return finish({ ...s, step: 'basketReview', misses: 0 }, []);
    return miss(s, raw);
  }
  if (['basket', 'basketReview'].includes(s.step)) {
    // « I do not want to buy »: never the way to the till.
    const refuses = REFUSES.test(t) && !expandQuery(raw).known;
    if (/\b(fen were|autre chose|autre|were|encore|continuer)\b/.test(t)) return finish({ ...s, step: 'seek', product: null, misses: 0 }, [ack()]);
    if (!refuses && (/\b(san|acheter|achete|commander|payer|sara|fini|a bana|c est tout|dafa|terminer)\b/.test(t) || OWO.test(t) || YES_FR.test(t))) {
      return s.basket.length ? checkout(s, [ack()]) : finish({ ...s, step: 'basketReview', misses: 0 }, []);
    }
    if (NO.test(t) || refuses) {
      return finish({ ...s, misses: 0 }, [phrase('changeOne')], { reprompt: false });
    }
  }

  // --- Corrections with the value inline, from any step ---
  const corrQty = t.match(/\b(?:hake|quantite|nombre)\b[^0-9a-z]*([a-z]+|\d+)?/)
    || t.match(/\b(?:change|changer|yelema|corriger|pas)\b.*\b(?:hake|quantite)\b[^0-9a-z]*([a-z]+|\d+)?/);
  if (corrQty && (s.product || s.basket.length)) {
    const n = parseNumber(raw.replace(/.*(?:hakɛ|hake|quantité|quantite)/i, ''));
    const line = lineToChange(s, t);
    if (line && ['basket', 'basketReview', 'summary'].includes(s.step)) {
      if (n && n >= 1 && n <= 99) return doing(s, 'setQty', { item: line, qty: n }, [ack()]);
      return finish({ ...s, step: 'qty', changing: line, returnTo: s.step, misses: 0 }, []);
    }
    if (n && n >= 1 && n <= 99) {
      return afterSlot({ ...s, qty: n, lastQty: n, returnTo: s.step === 'summary' ? 'summary' : s.returnTo }, [ack()]);
    }
    return finish({ ...s, step: 'qty', returnTo: s.step === 'summary' ? 'summary' : s.returnTo, misses: 0 }, []);
  }
  if (/\b(nimoro|numero|telephone)\b/.test(t) && !/\b(marche|di n ma)\b/.test(t) && /\b(yelema|changer|change|corriger|faux|erreur|pas|autre)\b/.test(t)) {
    const v = parsePhone(raw);
    if (v.length === 8) {
      return finish({ ...s, phone: v, step: 'phoneCheck', returnTo: s.step === 'summary' ? 'summary' : s.returnTo, misses: 0 }, [ack()]);
    }
    return finish({ ...s, step: 'phone', returnTo: s.step === 'summary' ? 'summary' : s.returnTo, misses: 0 }, []);
  }
  const corrQuartier = raw.match(/(?:karche|quartier|adresse|yɔrɔ|yoro)\s*(?:ye|:)?\s+(.+)$/i);
  if (corrQuartier && /\b(yelema|changer|change|corriger|pas|autre|karche|quartier)\b/.test(t)
      && s.step !== 'quartier' && corrQuartier[1].trim().length >= 3
      && !/^(ye\s|jumɛn|jumen)/.test(norm(corrQuartier[1]))) {
    return afterSlot({ ...s, quartier: corrQuartier[1].trim().replace(/^(yɛlɛma|yelema|changer|change|corriger)\s+/i, ''), returnTo: s.step === 'summary' ? 'summary' : s.returnTo }, [ack()]);
  }
  if (/\b(karche|quartier|adresse)\b/.test(t) && /\b(yelema|changer|change|corriger)\b/.test(t)) {
    return finish({ ...s, step: 'quartier', returnTo: s.step === 'summary' ? 'summary' : s.returnTo, misses: 0 }, []);
  }
  if (/\b(fen were|autre produit|autre chose|changer de produit)\b/.test(t) && ['summary', 'qty', 'ordered', 'cancelled', 'done'].includes(s.step)) {
    return finish({ ...s, step: 'seek', product: null, checkingOut: false, order: null, misses: 0 }, [ack()]);
  }

  // --- Session memory: same again / add one / remove one ---
  if (/\b(tuguni|meme chose|le meme|la meme|encore le meme|comme avant)\b/.test(t) && s.lastProduct) {
    if (['seek', 'results', 'done', 'bye', 'ordered', 'basket'].includes(s.step)) {
      return pickProduct({ ...s, pendingQty: s.lastQty || s.pendingQty }, s.lastProduct, [ack()]);
    }
  }
  if (/\b(faran|ajoute|ajouter|un de plus|encore un)\b/.test(t) && s.product) {
    const more = parseNumber(t.replace(/\b(un|une|kelen)\b/g, '')) || 1;
    const line = lineToChange(s, t);
    if (line && ['basket', 'basketReview', 'summary'].includes(s.step)) {
      return doing(s, 'setQty', { item: line, qty: Math.min(99, line.qty + more) }, [ack()]);
    }
    const n = Math.min(99, (s.qty || 1) + more);
    return afterSlot({ ...s, qty: n, lastQty: n, returnTo: s.step === 'summary' ? 'summary' : s.returnTo }, [ack()]);
  }
  if (/\b(retire|un de moins|dogo kelen)\b/.test(t) && ['basket', 'basketReview', 'summary'].includes(s.step) && lineToChange(s, t)) {
    const line = lineToChange(s, t);
    if (expandQuery(raw).known && !/\b(un|kelen)\b/.test(t)) return doing(s, 'removeItem', { item: line });
    return line.qty > 1 ? doing(s, 'setQty', { item: line, qty: line.qty - 1 }, [ack()]) : doing(s, 'removeItem', { item: line });
  }
  if (/\b(retire|enleve|un de moins|dogo kelen)\b/.test(t) && s.product && s.qty > 1) {
    const n = s.qty - 1;
    return afterSlot({ ...s, qty: n, lastQty: n, returnTo: s.step === 'summary' ? 'summary' : s.returnTo }, [ack()]);
  }

  // --- What customers worry about, any step ---
  const asking = !['phone', 'phoneCheck', 'quartier'].includes(s.step);
  if (/\b(komandi|commande|minen)\b.*\b(min|ou est|arrive)\b|\bou est ma commande\b|\bsuivi\b/.test(t) && asking) return doing(s, 'orderStatus');
  if (/\b(laje folo|ye folo|file folo|voir avant|avant de payer|essayer|nanbara|arnaque)\b/.test(t)) {
    return finish({ ...s, misses: 0 }, [phrase('lookFirst')], { reprompt: true });
  }
  if (/\b(ka nyi wa|ka bon wa|qualite|original|solide|garantie)\b/.test(t) && asking) {
    return finish({ ...s, misses: 0 }, [phrase('askQuality')], { reprompt: true });
  }
  // --- Little money: the cheapest first, within the budget when it is said ---
  const limit = /\b(moins de|budget|seulement|doron|wari ye|maximum|pas plus de)\b/.test(t) ? parseMoney(t) : null;
  if (asking && s.step !== 'summary' && (limit >= 100 || /\b(da nogon|da nogonman|da ka nogon|songo ka nogon|dogoman|moins cher|pas cher|ka wari man ca|wari man ca|petit prix)\b/.test(t))) {
    const next = { ...s, cheap: true, budget: limit >= 100 ? limit : null, misses: 0 };
    const { known, words } = expandQuery(raw);
    const here = s.step === 'results' ? s.results.filter((p) => stockState(p) !== 'out') : [];
    if (known && !here.some((p) => words.some((w) => norm(p.name).includes(norm(w))))) {
      return { session: { ...next, step: 'seek', pendingQty: null }, effects: [phrase('cheaper'), { type: 'search', query: raw }], reprompt: false };
    }
    if (here.length > 1 && !(limit && !here.some((p) => p.priceCents <= limit))) return finish(applySearchResults(next, here, false, s.query), [phrase('cheaper')]);
    return { session: { ...next, step: 'seek', pendingQty: null }, effects: [phrase('cheaper'), { type: 'search', query: s.lastQuery || '', cheapest: true }], reprompt: false };
  }

  // --- Delivery / payment / returns questions, any step ---
  if (/\b(retour|rembours\w*|echange\w*|defectueux|casse|marche pas|tinyena|tinyenen|karila|karilen|falen)\b/.test(t)) {
    return finish({ ...s, step: 'human', misses: 0 }, [phrase('human')]);
  }
  if (/\b(livraison|dili|livrer|delai|quand.*arriv|waati)\b/.test(t) && t.split(/\W+/).length < 9) {
    const lead = /\b(quand|delai|waati|heure)\b/.test(t) ? [phrase('deliveryWhen')] : [phrase('delivery')];
    return finish({ ...s, misses: 0 }, [...lead, phrase('cod')], { reprompt: true });
  }
  if (/\b(paiement|payer|sara|cash|cod|mobile money|orange money|wave|carte|paypal)\b/.test(t)
      && t.split(/\W+/).length < 9 && s.step !== 'summary') {
    return finish({ ...s, misses: 0 }, [phrase('payOnly'), phrase('cod')], { reprompt: true });
  }

  // --- Haggling: honest, no invented discount, cheaper alternative ---
  const offer = t.match(/(?:je donne|je paie|dorome|fcfa|francs?)\s*(\d[\d ]*)/)
    || (/\b(gelen|cher|trop|remise|reduction|negoci|diminue|baisse|dernier prix)\b/.test(t) ? [null] : null);
  if (offer && (s.product || s.results.length) && !['phone', 'phoneCheck', 'quartier', 'summary', 'basketReview', 'ordered'].includes(s.step)) {
    const pool = s.results.length ? s.results : [s.product];
    const cheapest = [...pool].filter(Boolean).sort((a, b) => a.priceCents - b.priceCents)[0];
    const current = s.product || pool[0];
    const effects = [phrase('tooExpensive')];
    if (current) effects.push(say(bmPrice(current.priceCents), 'Le prix reste celui affiché.', 'medium'));
    if (cheapest && current && cheapest.id !== current.id && stockState(cheapest) !== 'out') {
      effects.push(phrase('cheaper'),
        say(`${cheapest.name}. ${bmPrice(cheapest.priceCents)}`, `Moins cher : ${cheapest.name}.`, 'medium'),
        eitherOr(current.name, cheapest.name));
      return finish({ ...s, step: 'results', results: [current, cheapest], misses: 0 }, effects, { reprompt: false });
    }
    effects.push(phrase('choose'));
    return finish({ ...s, misses: 0 }, effects, { reprompt: false });
  }

  // --- Greetings / smalltalk, with a polite boundary back to the market ---
  if (/\b(assalamu|assalam|bonjour|bonsoir|salut|i ni ce|aw ni ce)\b/.test(t) && t.split(/\W+/).length < 7 && !s.greeted) {
    return finish({ ...s, greeted: true, misses: 0 }, [phrase('greetingIssa'), phrase('wellbeingAsk')], { reprompt: false });
  }
  if (/\b(i ni|aw ni|a ni) (sogoma|tile|wula|su)\b|^(bonjour|bonsoir|salut|salam)\b/.test(t) && count(t) < 5 && !expandQuery(raw).known) {
    return finish({ ...s, greeted: true, misses: 0 }, [phrase('smalltalk')], { reprompt: true });
  }
  if (/\b(ca va|comment vas|comment allez|i ka kene|kene wa|la sante)\b/.test(t)) {
    return finish({ ...s, greeted: true, misses: 0 }, [phrase('smalltalk')], { reprompt: true });
  }
  if (/\b(merci|i ni ce|aw ni ce)\b/.test(t) && t.split(/\W+/).length < 6) {
    return finish({ ...s, misses: 0 }, [say('I ni ce fana.', 'Merci à vous aussi.', 'medium')], { reprompt: true });
  }
  if (/\b(au revoir|bonne journee|bonne nuit|kan ben|a bientot)\b/.test(t)) {
    if (['qty', 'variant', 'basket', 'basketReview', 'phone', 'phoneCheck', 'quartier', 'summary'].includes(s.step)) {
      return finish({ ...s, misses: 0 },
        [say('I bɛ komandi ban wa, walima an bɛ taa ɲɛ?', 'Annuler la commande, ou continuer ?', 'low')],
        { reprompt: false });
    }
    return finish({ ...s, step: 'bye', misses: 0 }, []);
  }
  if (/\b(football|politique|meteo|blague|histoire|chanson|film|president)\b/.test(t)) {
    return finish({ ...s, misses: 0 }, [phrase('boundary')], { reprompt: true });
  }
  if (/\b(mun be yan|mun feere|que vendez|qu est ce|presente|munnu be yan|produits|categories|sugandiliw)\b/.test(t) && s.step === 'seek') {
    // Grounded in the live catalogue: UI presents what is actually present.
    return finish({ ...s, misses: 0 }, [phrase('knowYobou'), { type: 'present' }], { reprompt: false });
  }
  if (/\b(aide|exemple|misali|aide moi|n deme)\b/.test(t)) {
    return finish({ ...s, misses: 0 }, [phrase('help'), phrase('examples')], { reprompt: false });
  }

  // --- They simply name the next product (« n bɛ tulu fana fɛ ») ---
  if (['basket', 'basketReview', 'results', 'qty', 'variant', 'done', 'cancelled', 'bye', 'stuck'].includes(s.step)) {
    const { known, words } = expandQuery(raw);
    const about = [s.product, ...(s.step === 'results' ? s.results : [])].filter(Boolean);
    const same = about.some((p) => words.some((w) => norm(p.name).includes(norm(w))));
    if (known && !same && !NO.test(t)) return handleUtterance({ ...s, step: 'seek', product: null, checkingOut: false, order: null }, raw);
  }

  // --- Pending either/or clarification ---
  if (s.pendingClarify?.options?.length === 2) {
    const [a, b] = s.pendingClarify.options;
    const wordsOf = (p) => norm(p.name).split(/\W+/).filter(Boolean);
    const pick = [a, b].find((p, i) => wordsOf(p).some((w) => (w.length > 3 || /^\d+$/.test(w))
      && !wordsOf(i === 0 ? b : a).includes(w) && new RegExp(`\\b${w}\\b`).test(t)))
      || (/\b(kelen|premier|folo|1)\b/.test(t) ? a : /\b(fila|deuxieme|filanan|2)\b/.test(t) ? b : null);
    if (pick) return pickProduct({ ...s, pendingClarify: null }, pick, [ack()]);
  }

  // --- Step-specific handling ---
  switch (s.step) {
    case 'seek': {
      const qtyInUtterance = parseNumber(t);
      if (/^(owo|awo|oui|onhon|ok|d accord)$/.test(t)) return finish({ ...s, misses: 0 }, []); // « yes » to nothing: ask again
      const { text, known } = expandQuery(raw);
      // Almost a word she knows: ask « … wa? » instead of searching nonsense.
      const near = !known && !s.guessed && guessWord(raw);
      if (near) return finish({ ...s, step: 'guess', guessed: true, misses: 0, guess: { word: near, fr: SYNONYMS[near], qty: parseNumber(t) } }, []);
      if (text.length < 2 || (!known && count(t) > 7 && !SEARCHING.test(t))) return miss(s, raw);
      const next = { ...s, pendingQty: qtyInUtterance && qtyInUtterance <= 99 ? qtyInUtterance : s.pendingQty, misses: 0 };
      return { session: next, effects: [ack(), phrase('searching'), { type: 'search', query: raw }], reprompt: false };
    }
    case 'results': {
      const res = s.results;
      if (/\b(songo|joli|prix|combien|coute)\b/.test(t) && !parseNumber(t)) {
        const effects = res.slice(0, 3).map((p) => say(`${p.name}. ${bmPrice(p.priceCents)}`, p.name, 'medium'));
        effects.push(phrase('choose'));
        return finish({ ...s, misses: 0 }, effects, { reprompt: false });
      }
      if (/\b(autre|were|fɛn wɛrɛ)\b/.test(t) || (NO.test(t) && !OWO.test(t))) {
        return finish({ ...s, step: 'seek', misses: 0 }, []);
      }
      const n = parseNumber(t) || ORDINAL(t, res.length);
      const byName = res.find((p) => norm(p.name).split(/\W+/).some((w) => w.length > 3 && t.includes(w)));
      const bySynonym = res.find((p) => Object.entries(SYNONYMS).some(([bm, fr]) => t.includes(bm) && norm(p.name).includes(norm(fr))));
      if (n && res[n - 1]) return pickProduct(s, res[n - 1], [ack()]);
      if (byName || bySynonym) return pickProduct(s, byName || bySynonym, [ack()]);
      if (OWO.test(t) || YES_FR.test(t) || /\b(acheter|san|nin|celui|o ye)\b/.test(t)) {
        if (res.length === 1) return pickProduct(s, res[0], [ack()]);
        if (res.length >= 2) {
          // « Celui-ci » with several results: ask, never guess the first.
          return finish({ ...s, pendingClarify: { options: [res[0], res[1]] }, misses: 0 },
            [eitherOr(res[0].name, res[1].name)], { reprompt: false });
        }
      }
      return miss(s, raw);
    }
    case 'variant': {
      const rows = sellableVariants(s.product);
      const n = parseNumber(t);
      const words = t.split(/\W+/).filter((w) => w.length > 1);
      const named = rows.filter((v) => words.some((w) => norm(v.label).split(/\W+/).includes(w)));
      const pick = named.length === 1 ? named[0] : (n && rows[n - 1]) || null;
      if (pick) return askQtyOrAdd({ ...s, variant: pick, misses: 0 }, [ack()]);
      return miss(s, raw);
    }
    case 'qty': {
      if (/\b(caman|beaucoup|plein)\b/.test(t)) {
        return finish({ ...s, misses: 0 }, [eitherOr(bmNumber(5), bmNumber(10))], { reprompt: false });
      }
      if ((OWO.test(t) || YES_FR.test(t)) && s.offerQty) return handleUtterance({ ...s, offerQty: null }, String(s.offerQty));
      if ((OWO.test(t) || YES_FR.test(t)) && s.lastQty && s.lastProduct?.id === s.product?.id) {
        return afterSlot({ ...s, qty: s.lastQty }, [ack()]);
      }
      const n = parseNumber(t);
      if (!n || n < 1 || n > 99) {
        if (s.misses + 1 >= 3) return giveUp(s);
        return finish({ ...s, misses: s.misses + 1 }, [sorry(s), phrase('howManyShort')], { reprompt: false });
      }
      if (s.changing) return doing({ ...s, changing: null, step: s.returnTo || 'summary', returnTo: null }, 'setQty', { item: s.changing, qty: n }, [ack()]);
      return afterSlot({ ...s, qty: n, lastQty: n }, [ack()]);
    }
    case 'phone': {
      const v = parsePhone(raw);
      if (v.length < 8) {
        if (s.misses + 1 >= 3) return giveUp(s);
        return finish({ ...s, misses: s.misses + 1 }, [phrase('phoneShort')], { reprompt: false });
      }
      return finish({ ...s, phone: v, step: 'phoneCheck', misses: 0 }, [ack()]);
    }
    case 'phoneCheck': {
      if (OWO.test(t) || YES_FR.test(t)) return afterSlot({ ...s }, [ack()]);
      if (NO.test(t) || /\b(corriger|changer|yelema)\b/.test(t)) {
        return finish({ ...s, step: 'phone', misses: 0 }, []);
      }
      return miss(s, raw);
    }
    case 'quartier': {
      const v = raw.trim();
      if (v.length < 3 || /^(bamako|mali|ici|yan)$/i.test(norm(v))) {
        if (s.misses + 1 >= 3) return giveUp(s);
        return finish({ ...s, misses: s.misses + 1 },
          [say('I ka karche tɔgɔ fɔ, ani yɔrɔ dɔ i ka so kɛrɛfɛ. Misali: Kalaban, sugu kɛrɛfɛ.',
            'Dites le quartier + un repère. Exemple : Kalaban, près du marché.', 'low')],
          { reprompt: false });
      }
      return afterSlot({ ...s, quartier: v }, [ack()]);
    }
    case 'summary': {
      if (/\b(nimoro|numero|telephone)\b/.test(t)) return finish({ ...s, step: 'phone', returnTo: 'summary', misses: 0 }, []);
      if (/\b(karche|quartier|adresse|yoro)\b/.test(t)) return finish({ ...s, step: 'quartier', returnTo: 'summary', misses: 0 }, []);
      // Parts 0 and 1 only check what she says: a plain yes is enough there.
      if ((s.part ?? 2) < 2 && !NO.test(t) && (saysOwo(t) || YES_FR.test(t) || /\b(ka nyi|tinye|o ye|c est bon|c est ca)\b/.test(t))) {
        return finish({ ...s, part: s.part + 1, readDone: false, misses: 0 }, []);
      }
      // « ɔwɔ » before she has said the total and « cash » is not an order.
      if (saysOwo(t) && s.readDone === false) return finish({ ...s, misses: 0 }, []);
      if (saysOwo(t)) return doing(s, 'placeOrder', { phone: s.phone, quartier: s.quartier, heard: s.basket }, [phrase('placing')]);
      if (YES_FR.test(t)) {
        // Heard, understood, but NOT an order: only explicit ɔwɔ confirms.
        return finish({ ...s, misses: 0 }, [phrase('confirmStrict')], { reprompt: false });
      }
      if (NO.test(t)) {
        return finish({ ...s, misses: 0 }, [s.part === 1 ? say('Mun man ɲi: karche, walima nimɔrɔ?', 'Qu’est-ce qui est faux : le quartier, ou le numéro ?', 'low') : phrase('changeOne')], { reprompt: false });
      }
      return miss(s, raw);
    }
    case 'stuck': {
      if (OWO.test(t) || YES_FR.test(t)) return finish({ ...s, step: 'human', misses: 0 }, []);
      const again = { ...s, step: s.stuckAt || 'seek', stuckAt: null, misses: 0 };
      return NO.test(t) ? finish(again, []) : handleUtterance(again, raw); // they simply go on
    }
    case 'guess': {
      const calm = { ...s, step: 'seek', guess: null, misses: 0 };
      if (OWO.test(t) || YES_FR.test(t)) return { session: { ...calm, pendingQty: s.guess.qty }, effects: [phrase('searching'), { type: 'search', query: s.guess.word }], reprompt: false };
      if (NO.test(t) && !expandQuery(raw).known) return finish(calm, []);
      return handleUtterance(calm, raw);
    }
    case 'ordered':
      if (/\b(merci|i ni ce)\b/.test(t) || NO.test(t)) return finish({ ...s, step: 'bye', misses: 0 }, []);
      if (OWO.test(t) || YES_FR.test(t)) return finish({ ...s, misses: 0 }, [phrase('afterOrder')], { reprompt: false });
      // They simply asked for the next product.
      return handleUtterance({ ...s, step: 'seek', product: null, checkingOut: false }, raw);
    case 'done':
    case 'cancelled':
    case 'bye': {
      if (OWO.test(t) || YES_FR.test(t) || /\b(tuguni|encore|autre|were)\b/.test(t)) {
        return finish({ ...s, step: 'seek', product: null, results: [], misses: 0 }, []);
      }
      return miss(s, raw);
    }
    default:
      return miss(s, raw);
  }
}

/**
 * The UI performed an action; decide what to say and where to go next.
 * result: { ok, basket?, order?, demo?, error?, available? }. `basket` is always
 * the server's basket after the action, never what we hoped it contains.
 */
export function applyActionResult(session, action, result) {
  const back = session.from || 'seek';
  const s = { ...session, from: null, misses: 0, ...(result.basket ? { basket: result.basket } : {}) };
  if (!result.ok) {
    if (result.error === 'INSUFFICIENT_STOCK' && action.act !== 'placeOrder') {
      const left = Number(result.available) || 0;
      if (left <= 0) return finish({ ...s, step: 'seek', product: null }, [phrase('outOfStock')]);
      return finish({ ...s, step: 'qty', changing: action.item || null, returnTo: action.item ? back : null },
        [phrase('notEnough'), say(`${bmNumber(left)}.`, `${left}.`, 'medium')]);
    }
    if (['INSUFFICIENT_STOCK', 'PRODUCT_NOT_AVAILABLE', 'VARIANT_NOT_AVAILABLE', 'CART_EMPTY', 'NO_SELECTION'].includes(result.error)) {
      // Something sold out between the read-back and the order.
      return finish({ ...s, step: 'basketReview', checkingOut: false }, [phrase('outOfStock')]);
    }
    // A price or quantity changed since the read-back: read the real one again.
    if (result.error === 'BASKET_CHANGED') return finish({ ...s, part: 0, step: s.basket.length ? 'summary' : 'basketReview' }, [phrase('corrected')]);
    if (result.error === 'ORDERS_PAUSED') return finish({ ...s, step: 'basketReview', checkingOut: false }, [phrase('ordersPaused')], { reprompt: false });
    if (action.act === 'cancelOrder') return finish({ ...s, step: 'human' }, [phrase('problem')]);
    // Network or server trouble: nothing is lost, the same step is asked again.
    return finish({ ...s, step: back === 'acting' ? 'basketReview' : back }, [phrase('problem')]);
  }
  switch (action.act) {
    case 'addToCart': {
      const next = { ...s, lastQty: action.qty };
      return finish(result.companion && !s.declined && s.proposals < 3 ? propose(next, result.companion, 'with') : { ...next, step: 'basket' }, []);
    }
    case 'readBasket': return finish({ ...s, step: 'basketReview' }, []);
    // Say back only what changed; the whole basket is read before ordering.
    case 'setQty': return back === 'summary' ? finish({ ...s, part: 0, step: 'summary' }, [phrase('corrected')])
      : finish({ ...s, step: 'basket' }, [say(`${bmNumber(action.qty)} ${action.item.name}.`, `${action.qty} × ${action.item.name}.`, 'medium')]);
    case 'orderStatus': return finish({ ...s, step: back }, [phrase({ PLACED: 'statusPlaced', PAID: 'statusPlaced', PROCESSING: 'statusPlaced', SHIPPED: 'statusShipped', DELIVERED: 'statusDelivered', CANCELLED: 'statusCancelled', REFUNDED: 'statusCancelled' }[result.status] || 'noOrder')]);
    case 'removeItem': {
      if (s.basket.length === 0 && !action.then) return finish({ ...s, step: 'seek', product: null, checkingOut: false }, [phrase('removed')]);
      if (action.then) return { session: { ...s, step: 'seek', product: null }, effects: [phrase('removed')], reprompt: false, then: action.then };
      return finish({ ...s, part: 0, step: back === 'summary' ? 'summary' : 'basket' }, [phrase('removed')]);
    }
    case 'clearBasket': return finish({ ...s, step: 'cancelled', product: null, checkingOut: false }, []);
    case 'placeOrder':
      return finish({ ...s, step: result.demo ? 'done' : 'ordered', order: result.order || null, product: null, checkingOut: false }, []);
    case 'cancelOrder': return finish({ ...s, step: 'cancelled', order: null, product: null }, []);
    default: return finish({ ...s, step: back }, []);
  }
}

/**
 * Turn the server's reading of free Bambara speech (POST /api/voice/understand)
 * into words this engine already knows, so every rule above still applies.
 * An AI "yes" is never enough where money or a sent order is at stake: there
 * the customer must have said ɔwɔ themselves, in their own audio.
 */
export function utteranceFor(u, session) {
  const num = Number.isInteger(u?.number) ? u.number : Number.isInteger(u?.quantity) ? u.quantity : null;
  switch (u?.intent) {
    case 'search': return u.query ? [u.query, u.quantity || ''].join(' ').trim() : null;
    case 'choose': case 'quantity': return num ? String(num) : null;
    case 'yes': return ['summary', 'cancelOrderAsk'].includes(session.step) ? 'oui' : 'ɔwɔ';
    case 'no': return 'ayi';
    case 'more': return 'fɛn wɛrɛ';
    case 'buy': return 'san';
    case 'basket': return 'panier';
    case 'remove': return `${u.query || ''} a bɔ`.trim();
    case 'cancel': return 'ban';
    case 'price': return 'sɔngɔ';
    case 'too_expensive': return 'gelen';
    case 'delivery': return 'livraison';
    case 'payment': return 'paiement';
    case 'phone': return u.phone || null;
    case 'place': return u.place || null;
    case 'repeat': return 'segin dɔɔnin';
    case 'wait': return 'makɔnɔ';
    case 'human': return 'mɔgɔ';
    case 'catalogue': return session.step === 'seek' ? 'produits' : null;
    case 'cheaper': return `${u.query || ''} moins cher ${u.budget ? `moins de ${u.budget}` : ''}`.trim();
    case 'look': return 'lajɛ fɔlɔ';
    case 'order_status': return 'komandi bɛ min';
    case 'returns': return 'retour';
    case 'quality': return 'qualité';
    case 'delivery_when': return 'livraison waati';
    case 'thanks': return 'merci';
    case 'bye': return 'au revoir';
    case 'who': return 'i tɔgɔ';
    case 'help': return 'aide';
    default: return null;
  }
}

/**
 * Free speech → words the engine knows, with Kan's own brain (brain.js): used
 * when no AI service is set up, or when it cannot be reached. Unsure → the
 * customer's own words, untouched. `names` = words of the products on sale.
 */
export function hear(raw, session, names = null) {
  const t = norm(raw);
  if (['summary', 'cancelOrderAsk'].includes(session.step) && saysOwo(t)) return raw;
  if (session.step === 'phone' && parsePhone(raw).length >= 4) return raw;
  const early = slotsIn(raw);
  if (early.phone || (early.place && !['phone', 'quartier'].includes(session.step))) return raw;
  // A secret is stopped, and a correction read, word for word.
  if (SECRET.test(t) || (correction(raw) && !['greeting', 'wellbeing', 'quartier'].includes(session.step))) return raw;
  // « Yes, … » and « no, … » answer the question; the rest is manners.
  if (['suggest', 'results', 'phoneCheck'].includes(session.step) && /^(owo|awo|onhon|ayi)\b/.test(t)) return raw;
  // A yes-or-no question was just asked: « c'est bon » is a yes, nothing else.
  if (['summary', 'phoneCheck', 'guess', 'stuck', 'suggest'].includes(session.step) && YES_SHORT.test(t)) return ['summary'].includes(session.step) && (session.part ?? 2) > 1 ? raw : 'oui';
  const words = tokens(raw, names);
  const { intent, p } = meaning(raw, names);
  // During the greetings, kind words are an answer, whatever they are.
  if (['greeting', 'wellbeing'].includes(session.step) && (GREETING_REPLY.test(t) || WELLBEING_OK.test(t) || ['yes', 'hello', 'thanks', 'quality'].includes(intent))) return WELLBEING_OK.test(t) || GREETING_REPLY.test(t) ? raw : 'ka kɛnɛ';
  // A place can be called anything: only a clear request interrupts it.
  if (['phone', 'quartier'].includes(session.step)) return p >= 0.8 && ['cancel', 'human', 'repeat', 'wait', 'delivery', 'delivery_when', 'payment', 'look'].includes(intent) ? utteranceFor({ intent }, session) : raw;
  const named = words.includes('$');
  if (named && words.length === 1) return raw; // just « malo »: that is what they want
  if (['search', 'choose', 'hello'].includes(intent) || p < (['cancel', 'returns', 'human', 'order_status'].includes(intent) ? 0.55 : 0.45)) return raw;
  if (intent === 'other') return named || words.length < 4 ? raw : '';
  // With a product in the sentence the engine needs its name.
  if (named && ['price', 'cheaper', 'more', 'remove', 'quality', 'too_expensive', 'yes', 'no', 'basket', 'catalogue', 'help'].includes(intent)) {
    if (intent !== 'remove') return intent === 'quality' ? 'qualité' : raw;
    return `${raw.split(/\s+/).filter((w) => productWord(w) || names?.has(norm(w))).join(' ')} a bɔ`;
  }
  return utteranceFor({ intent, budget: intent === 'cheaper' ? parseMoney(raw) : null }, session) || raw;
}
