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

export const BM_NUM = { kelen: 1, fila: 2, fla: 2, saba: 3, naani: 4, nani: 4, duuru: 5, duru: 5, woro: 6, 'wɔɔrɔ': 6, wolonfila: 7, segin: 8, kononton: 9, 'kɔnɔntɔn': 9, tan: 10, mugan: 20, fu: 0, zero: 0 };
export const FR_NUM = { zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60 };

// Fold Bambara letters so fr-FR ASR garbles still match (ɔwɔ -> owo, mɔgɔ -> mogo).
export const norm = (s) => (s || '').toLowerCase()
  .replace(/ɛ/g, 'e').replace(/ɔ/g, 'o').replace(/ɲ/g, 'ny')
  .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/['’]/g, ' ');

// Explicit spoken confirmation. Deliberately excludes French oui/confirme.
export const OWO = /\b(owo|awo|awou|avoue|awɔ)\b/;
export const YES_FR = /\b(oui|d accord|correct|exact|confirme|confirmer|valide|ok)\b/;
export const NO = /\b(ayi|aie|non|ma nye|faux|erreur|pas correct)\b/;

const say = (bm, fr, confidence = 'low', extra = {}) => ({ type: 'say', bm, fr, confidence, ...extra });
const phrase = (key, extra = {}) => ({ type: 'speak', key, confidence: PHRASES[key]?.confidence || 'low', ...extra });
const ack = () => phrase('ack');

export function createSession(over = {}) {
  return {
    step: 'greeting', connected: null, userName: '', results: [], notFound: false, product: null, qty: 1,
    phone: '', quartier: '', query: '',
    // Session memory: what the customer already told us, so « tuguni »
    // (the same again), « faran kelen » (add one) and pronouns can work.
    lastProduct: null, lastQty: null, lastQuery: '', pendingQty: null,
    misses: 0, pendingClarify: null, returnTo: null, greeted: false,
    lastPrompt: [], history: [],
    ...over,
  };
}

export function parseNumber(t) {
  const s = norm(t);
  const d = s.match(/\d+/); if (d) return parseInt(d[0], 10);
  const w = s.split(/\W+/).filter(Boolean);
  for (let i = 0; i < w.length; i++) {
    if (w[i] === 'bi' && BM_NUM[w[i + 1]] >= 3) return BM_NUM[w[i + 1]] * 10 + (w[i + 2] === 'ni' ? (BM_NUM[w[i + 3]] || 0) : 0);
    if ((w[i] === 'tan' || w[i] === 'mugan') && w[i + 1] === 'ni' && BM_NUM[w[i + 2]] != null) return BM_NUM[w[i]] + BM_NUM[w[i + 2]];
    if (w[i] === 'dix' && FR_NUM[w[i + 1]] >= 7) return 10 + FR_NUM[w[i + 1]];
  }
  for (const x of w) { if (x in BM_NUM && BM_NUM[x] > 0) return BM_NUM[x]; if (x in FR_NUM && FR_NUM[x] > 0) return FR_NUM[x]; }
  return null;
}

export function parsePhone(raw) {
  let digits = String(raw).replace(/\D/g, '');
  if (digits.startsWith('223') && digits.length > 8) digits = digits.slice(3);
  if (digits.length < 8) {
    digits = norm(raw).split(/\W+/).map((w) => {
      if (/^\d+$/.test(w)) return w;
      if (w in BM_NUM) return String(BM_NUM[w]);
      if (w in FR_NUM && FR_NUM[w] < 10) return String(FR_NUM[w]);
      return '';
    }).join('');
    if (digits.startsWith('223') && digits.length > 8) digits = digits.slice(3);
  }
  return digits.slice(0, 8);
}

export function expandQuery(raw) {
  const t = norm(raw)
    .replace(/\b(je cherche|je veux|je voudrais|donnez moi|montrez moi|n be|be nini|nini|a fo|i be|san|fe|song o|prix|combien|coute|joli)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const words = t.split(/\W+/).filter((w) => w.length > 2 && !(w in BM_NUM) && !(w in FR_NUM));
  const mapped = words.map((w) => SYNONYMS[w] || w);
  return { text: mapped.join(' ') || raw.trim(), words: mapped };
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

function promptEffects(s) {
  switch (s.step) {
    case 'greeting': return [phrase('greetingIssa')];
    case 'wellbeing': return [phrase('wellbeingAsk')];
    case 'account': return [phrase('notConnected'), phrase('accountChoice')];
    case 'seek': return [phrase('whatSeek')];
    case 'results': {
      const out = [phrase(s.notFound ? 'notFound' : 'found')];
      s.results.slice(0, 3).forEach((pr, i) => {
        out.push(say(`Sugandi ${bmNumber(i + 1)}: ${pr.name}. ${bmPrice(pr.priceCents)}`,
          `Choix ${i + 1} : ${pr.name}.`, 'medium'));
        if (stockState(pr) === 'out') out.push(phrase('outOfStock'));
      });
      if (s.results.length > 3) out.push(say('Sugandi wɛrɛw bɛ ekran kan.', 'Autres choix à l’écran.', 'low'));
      out.push(phrase('choose'));
      return out;
    }
    case 'qty': {
      const out = [];
      if (s.product) out.push(say(`${s.product.name}. ${bmPrice(s.product.priceCents)}`, s.product.name, 'medium'));
      if (s.lastQty && s.lastProduct?.id === s.product?.id) {
        out.push(say(`Tuma tɛmɛnen, i ye ${bmNumber(s.lastQty)} ta. O hakɛ tuguni wa?`,
          `La dernière fois : ${s.lastQty}. La même quantité ?`, 'low'));
      }
      out.push(phrase('howMany'));
      return out;
    }
    case 'phone': return [phrase('phone')];
    case 'phoneCheck': return [
      say(`N bɛ i ka nimɔrɔ segin k'a fɔ: ${bmDigits(s.phone)}.`, `Je répète votre numéro : ${s.phone.split('').join(' ')}.`, 'medium'),
      phrase('phoneCheck'),
    ];
    case 'quartier': return [phrase('quartier')];
    case 'summary': {
      // Full read-back, one short sentence per turn chunk, then strict ɔwɔ.
      const tot = s.product ? s.product.priceCents * s.qty : 0;
      const out = [phrase('readBackIntro')];
      if (s.product) {
        out.push(say(`${bmNumber(s.qty)} ${s.product.name}.`, `${s.qty} × ${s.product.name}.`, 'medium'));
        out.push(say(bmPrice(s.product.priceCents), 'Prix unitaire.', 'medium'));
        out.push(say(bmTotal(tot), 'Total produits.', 'medium'));
      }
      if (s.phone) out.push(say(`Nimɔrɔ: ${bmDigits(s.phone)}.`, `Téléphone : ${s.phone.split('').join(' ')}.`, 'medium'));
      if (s.quartier) out.push(say(`Karche: ${s.quartier}.`, `Quartier : ${s.quartier}.`, 'medium'));
      out.push(phrase('delivery'), phrase('cod'), phrase('changeWhat'), phrase('confirm'));
      return out;
    }
    case 'done':
      // Voice never places a real order itself: demo is labelled demo, a
      // real product still finishes in the cart. Never claim « received ».
      return s.product?.demo
        ? [phrase('demoDone'), phrase('thanks')]
        : [phrase('cartNext'), phrase('cod'), phrase('thanks')];
    case 'cancelled': return [phrase('cancelled')];
    case 'human': return [phrase('human')];
    case 'bye': return [phrase('thanks')];
    case 'stuck': return [phrase('help')];
    default: return [];
  }
}

// Effects the UI should speak when entering the session's current step.
// Records them so « segin dɔɔnin dɔɔnin » can repeat them slower.
export function promptFor(session) {
  const effects = promptEffects(session);
  session.lastPrompt = effects;
  return effects;
}

export function applySearchResults(session, list, notFound, query = '') {
  const s = { ...session, results: list || [], notFound: !!notFound, query, step: 'results', misses: 0, pendingClarify: null };
  if (query) s.lastQuery = query;
  return s;
}


export const GREETING_REPLY = /\b(waleikum|walaikum|wa alaikum|alaikum salam|ca va|salut|bonjour|bonsoir|ini yan tuma|i ni yan tuma|ani sogoma|a ni sogoma|ani kile|a ni kile|ani wula|a ni wula|ani shu|ani su|a ni su|i ni sogoma|i ni tile|i ni wula|i ni su)\b/;
export const WELLBEING_OK = /\b(kene|ca va|bien|tres bien|alhamdoulillah|alhamdulillah|i ni ce|merci|tout va bien|a ka nye|ka nye)\b/;
// After the greeting exchange: connected humans go straight to inquiries
// (catalogue presentation first); not-connected humans are guided to
// connect / open an account before shopping inquiries are answered.
function afterGreeting(s, lead = []) {
  if (s.connected) return finish({ ...s, step: 'seek', greeted: true, misses: 0 },
    [...lead, phrase('connectedWelcome'), phrase('knowYobou'), { type: 'present' }], { reprompt: false });
  return finish({ ...s, step: 'account', greeted: true, misses: 0 }, lead);
}

function finish(s, effects, { reprompt = true } = {}) {
  // `effects` = what to say now; when the step changed the UI then speaks
  // promptFor(s). When staying, scenario speech already ends with a question.
  return { session: s, effects, reprompt };
}

function miss(s, raw) {
  const misses = s.misses + 1;
  const next = { ...s, misses };
  if (misses >= 3) {
    // Never loop: hand over to tap / human, keeping every slot filled so far.
    return finish({ ...next, step: 'stuck' }, [phrase('notUnderstood'), phrase('help')], { reprompt: false });
  }
  if (misses === 2) {
    return finish(next, [phrase('notUnderstood'), phrase('help'), phrase('examples')], { reprompt: false });
  }
  // First miss: targeted either/or for the current step beats « répétez ».
  const opts = {
    seek: () => eitherOr('malo', 'bazin'),
    results: () => (s.results.length >= 2
      ? eitherOr(s.results[0].name, s.results[1].name)
      : phrase('choose')),
    qty: () => eitherOr(bmNumber(1), bmNumber(2)),
    phoneCheck: () => say('Nimɔrɔ ka ɲɛ wa, walima a ka yɛlɛma?', 'Numéro correct, ou à corriger ?', 'low'),
    summary: () => say('A fɔ ɔwɔ ka komandi dafa, walima a fɔ min bɛ yɛlɛma: hakɛ, nimɔrɔ, karche.',
      'Dites ɔwɔ pour confirmer, ou ce qu’il faut changer.', 'low'),
  }[s.step];
  return finish(next, [phrase('notUnderstood'), ...(opts ? [opts()] : [])], { reprompt: false });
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
  const qty = s.pendingQty || s.qty || 1;
  const next = {
    ...s, product: pick, lastProduct: pick, qty, pendingQty: null, misses: 0,
    pendingClarify: null,
  };
  // Quantity already given in the same breath (« malo fila ») + known
  // phone/quartier from earlier in the session -> straight to read-back.
  if (s.pendingQty && s.phone && s.quartier) return finish({ ...next, step: 'summary', lastQty: qty }, [...lead, ack()]);
  if (s.pendingQty) return finish({ ...next, step: 'phone', lastQty: qty }, [...lead, ack()]);
  return finish({ ...next, step: 'qty' }, lead);
}

function afterSlot(s, lead = []) {
  // A corrected slot returns to the read-back so the customer re-confirms
  // the whole order; a fresh slot advances the normal flow.
  if (s.returnTo === 'summary' && s.product && s.phone && s.quartier) {
    return finish({ ...s, step: 'summary', returnTo: null, misses: 0 }, [...lead, phrase('corrected')]);
  }
  const step = !s.product ? 'seek' : !s.phone ? 'phone' : !s.quartier ? 'quartier' : 'summary';
  return finish({ ...s, step, misses: 0 }, lead);
}

// Main entry: one customer utterance -> { session, effects, reprompt }.
// A `search` effect asks the UI to query the catalogue, then call
// applySearchResults + promptFor. Everything else is self-contained.
export function handleUtterance(session, rawInput) {
  const raw = String(rawInput || '').trim();
  const s = { ...session, history: [...(session.history || []), raw].slice(-20) };
  const t = norm(raw);
  if (!raw) return miss(s, raw);

  // --- Conversation opening: greeting -> wellbeing -> connected/account ---
  if (s.step === 'greeting') {
    if (/\b(mogo|personne|humain)\b/.test(t)) return finish({ ...s, step: 'human', misses: 0 }, []);
    if (/\b(ban|annuler|stop)\b/.test(t)) return finish({ ...s, step: 'cancelled', misses: 0 }, []);
    if (GREETING_REPLY.test(t)) {
      return finish({ ...s, step: 'wellbeing', greeted: true, misses: 0 }, []);
    }
    // Human skipped greetings and asked directly: answer the inquiry if
    // connected, otherwise guide to account first (never force a script).
    if (s.connected) return handleUtterance({ ...s, step: 'seek', greeted: true }, raw);
    return finish({ ...s, step: 'account', misses: 0 }, []);
  }
  if (s.step === 'wellbeing') {
    if (/\b(mogo|personne|humain)\b/.test(t)) return finish({ ...s, step: 'human', misses: 0 }, []);
    if (/\b(ban|annuler|stop)\b/.test(t)) return finish({ ...s, step: 'cancelled', misses: 0 }, []);
    if (WELLBEING_OK.test(t) || GREETING_REPLY.test(t)) {
      return afterGreeting(s, [phrase('wellbeingGood')]);
    }
    // Direct inquiry instead of wellbeing answer: same connected/account gate.
    if (s.connected) return handleUtterance({ ...s, step: 'seek', greeted: true }, raw);
    return finish({ ...s, step: 'account', misses: 0 }, []);
  }
  if (s.step === 'account') {
    if (/\b(mogo|personne|humain|whatsapp)\b/.test(t)) return finish({ ...s, step: 'human', misses: 0 }, []);
    if (/\b(ban|annuler|stop)\b/.test(t)) return finish({ ...s, step: 'cancelled', misses: 0 }, []);
    if (/\b(compte kura|ouvrir|creer|inscription|register|nouveau compte|da compte)\b/.test(t)) {
      return finish({ ...s, step: 'account', misses: 0 },
        [phrase('openAccountGuide'), { type: 'navigate', to: '/register' }], { reprompt: false });
    }
    if (/\b(don|connecter|connexion|login|compte be|j ai un compte|se connecter)\b/.test(t)) {
      return finish({ ...s, step: 'account', misses: 0 },
        [phrase('connectGuide'), { type: 'navigate', to: '/login' }], { reprompt: false });
    }
    if (GREETING_REPLY.test(t)) return finish({ ...s, misses: 0 }, [phrase('wellbeingAsk'), phrase('accountChoice')], { reprompt: false });
    // Shopping inquiry while not connected: guide to account, do not answer
    // product inquiries yet (Issa corrected concept).
    return finish({ ...s, misses: s.misses + 1 }, [phrase('notConnected'), phrase('accountChoice')], { reprompt: false });
  }

  // --- Turn-taking: repeat slower, wait, barge-in style short commands ---
  if (/\b(segin|repete|repeter|redire|doucement|lentement|dooni dooni|pas compris|ma faamu|je n ai pas compris)\b/.test(t)
      && !/\b(nimoro|numero)\b/.test(t)) {
    const replay = (s.lastPrompt?.length ? s.lastPrompt : promptEffects(s))
      .map((e) => ({ ...e, rate: 0.68 }));
    return finish({ ...s, misses: 0 }, [phrase('repeatSlow'), ...replay], { reprompt: false });
  }
  if (/\b(makono|attends|attendez|un instant|une minute|doucement je reflechis)\b/.test(t)) {
    return finish({ ...s, misses: 0 }, [phrase('wait')], { reprompt: false });
  }

  if (/\b(qui es tu|tu es qui|ton nom|i togo|robot|intelligence artificielle|tu es humain)\b/.test(t)) {
    return finish({ ...s, misses: 0 }, [phrase('whoAmI')], { reprompt: true });
  }
  // --- Human handoff / cancel: reachable at every step ---
  if (/\b(mogo|personne|humain|agent|whatsapp|vendeur|responsable)\b/.test(t)) {
    return finish({ ...s, step: 'human', misses: 0 }, []);
  }
  if (/\b(ban|dabila|annuler|annule|arreter|stop|laisser tomber)\b/.test(t)
      && !/\b(bazin)\b/.test(t)) {
    return finish({ ...s, step: 'cancelled', misses: 0 }, []);
  }

  // --- Corrections with the value inline, from any step ---
  const corrQty = t.match(/\b(?:hake|quantite|nombre)\b[^0-9a-z]*([a-z]+|\d+)?/)
    || t.match(/\b(?:change|changer|yelema|corriger|pas)\b.*\b(?:hake|quantite)\b[^0-9a-z]*([a-z]+|\d+)?/);
  if (corrQty && s.product) {
    const n = parseNumber(raw.replace(/.*(?:hakɛ|hake|quantité|quantite)/i, ''));
    if (n && n >= 1 && n <= 99) {
      return afterSlot({ ...s, qty: n, lastQty: n, returnTo: s.step === 'summary' ? 'summary' : s.returnTo }, [ack()]);
    }
    return finish({ ...s, step: 'qty', returnTo: s.step === 'summary' ? 'summary' : s.returnTo, misses: 0 }, []);
  }
  if (/\b(nimoro|numero|telephone)\b/.test(t) && /\b(yelema|changer|change|corriger|faux|erreur|pas|autre)\b/.test(t)) {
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
  const instead = raw.match(/(?:au lieu de|pas|plutôt|plutot|yelema|changer|change)\b[^,]*?(?:,\s*|\s+)([a-zà-ÿɔɛɲ][a-zà-ÿɔɛɲ -]{2,})$/i);
  if ((/\b(fen were|autre produit|changer de produit|yelema fen)\b/.test(t) || (instead && s.step === 'summary' && /\b(produit|fen)\b/.test(t)))) {
    return finish({ ...s, step: 'seek', product: null, returnTo: 'summary', misses: 0 }, []);
  }

  // --- Session memory: same again / add one / remove one ---
  if (/\b(tuguni|meme chose|le meme|la meme|encore le meme|comme avant)\b/.test(t) && s.lastProduct) {
    if (['seek', 'results', 'done', 'bye'].includes(s.step)) {
      return pickProduct({ ...s, pendingQty: s.lastQty || s.pendingQty }, s.lastProduct, [ack()]);
    }
  }
  if (/\b(faran|ajoute|ajouter|un de plus|encore un)\b/.test(t) && s.product) {
    const n = Math.min(99, (s.qty || 1) + (parseNumber(t.replace(/\b(un|une|kelen)\b/g, '')) || 1));
    return afterSlot({ ...s, qty: n, lastQty: n, returnTo: s.step === 'summary' ? 'summary' : s.returnTo }, [ack()]);
  }
  if (/\b(retire|enleve|un de moins|dogo kelen)\b/.test(t) && s.product && s.qty > 1) {
    const n = s.qty - 1;
    return afterSlot({ ...s, qty: n, lastQty: n, returnTo: s.step === 'summary' ? 'summary' : s.returnTo }, [ack()]);
  }

  // --- Delivery / payment / returns questions, any step ---
  if (/\b(retour|rembours|echange|defectueux|casse)\b/.test(t)) {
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
  if (offer && (s.product || s.results.length) && s.step !== 'phone' && s.step !== 'quartier') {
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
  if (/\b(ca va|comment vas|comment allez|i ka kene|kene wa|la sante)\b/.test(t)) {
    return finish({ ...s, greeted: true, misses: 0 }, [phrase('smalltalk')], { reprompt: true });
  }
  if (/\b(merci|i ni ce|aw ni ce)\b/.test(t) && t.split(/\W+/).length < 6) {
    return finish({ ...s, misses: 0 }, [say('I ni ce fana.', 'Merci à vous aussi.', 'medium')], { reprompt: true });
  }
  if (/\b(au revoir|bonne journee|bonne nuit|kan ben|a bientot)\b/.test(t)) {
    if (['qty', 'phone', 'phoneCheck', 'quartier', 'summary'].includes(s.step)) {
      return finish({ ...s, misses: 0 },
        [say('I bɛ komandi ban wa, walima an bɛ taa ɲɛ?', 'Annuler la commande, ou continuer ?', 'low')],
        { reprompt: false });
    }
    return finish({ ...s, step: 'bye', misses: 0 }, []);
  }
  if (/\b(football|politique|meteo|blague|histoire|chanson|film|president)\b/.test(t)) {
    return finish({ ...s, misses: 0 }, [phrase('boundary')], { reprompt: true });
  }
  if (/\b(mun be|que vendez|qu est ce|presente|munnu be yan|produits|categories|sugandiliw)\b/.test(t) && s.step === 'seek') {
    // Grounded in the live catalogue: UI presents what is actually present.
    return finish({ ...s, misses: 0 }, [phrase('knowYobou'), { type: 'present' }], { reprompt: false });
  }
  if (/\b(aide|exemple|misali|aide moi)\b/.test(t) && s.step === 'seek') {
    return finish({ ...s, misses: 0 }, [phrase('help'), phrase('examples')], { reprompt: false });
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
      const { text } = expandQuery(raw);
      if (text.length < 2) return miss(s, raw);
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
      const n = parseNumber(t);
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
    case 'qty': {
      if (/\b(caman|beaucoup|plein)\b/.test(t)) {
        return finish({ ...s, misses: 0 }, [eitherOr(bmNumber(5), bmNumber(10))], { reprompt: false });
      }
      if ((OWO.test(t) || YES_FR.test(t)) && s.lastQty && s.lastProduct?.id === s.product?.id) {
        return afterSlot({ ...s, qty: s.lastQty }, [ack()]);
      }
      const n = parseNumber(t);
      if (!n || n < 1 || n > 99) {
        if (s.misses + 1 >= 3) return finish({ ...s, step: 'stuck', misses: 3 }, [phrase('qtyAgain'), phrase('help')], { reprompt: false });
        return finish({ ...s, misses: s.misses + 1 }, [phrase('qtyAgain'), eitherOr(bmNumber(1), bmNumber(2))], { reprompt: false });
      }
      return afterSlot({ ...s, qty: n, lastQty: n }, [ack()]);
    }
    case 'phone': {
      const v = parsePhone(raw);
      if (v.length < 8) {
        if (s.misses + 1 >= 3) return finish({ ...s, step: 'stuck', misses: 3 }, [phrase('phoneShort'), phrase('help')], { reprompt: false });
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
        if (s.misses + 1 >= 3) return finish({ ...s, step: 'stuck', misses: 3 }, [phrase('quartier'), phrase('help')], { reprompt: false });
        return finish({ ...s, misses: s.misses + 1 },
          [say('I ka karche tɔgɔ fɔ, ani yɔrɔ dɔ i ka so kɛrɛfɛ. Misali: Kalaban, sugu kɛrɛfɛ.',
            'Dites le quartier + un repère. Exemple : Kalaban, près du marché.', 'low')],
          { reprompt: false });
      }
      return afterSlot({ ...s, quartier: v }, [ack()]);
    }
    case 'summary': {
      if (/\b(hake|quantite)\b/.test(t)) return finish({ ...s, step: 'qty', returnTo: 'summary', misses: 0 }, []);
      if (/\b(nimoro|numero|telephone)\b/.test(t)) return finish({ ...s, step: 'phone', returnTo: 'summary', misses: 0 }, []);
      if (/\b(karche|quartier|adresse|yoro)\b/.test(t)) return finish({ ...s, step: 'quartier', returnTo: 'summary', misses: 0 }, []);
      if (OWO.test(t)) {
        return finish({ ...s, step: 'done', lastProduct: s.product, lastQty: s.qty, misses: 0 }, []);
      }
      if (YES_FR.test(t)) {
        // Heard, understood, but NOT an order: only explicit ɔwɔ confirms.
        return finish({ ...s, misses: 0 }, [phrase('confirmStrict')], { reprompt: false });
      }
      if (NO.test(t)) {
        return finish({ ...s, misses: 0 },
          [say('I bɛ min yɛlɛma: hakɛ, nimɔrɔ, karche, walima i bɛ komandi ban wa?',
            'Que changer : quantité, numéro, quartier — ou annuler ?', 'low')],
          { reprompt: false });
      }
      return miss(s, raw);
    }
    case 'stuck': {
      if (OWO.test(t) || YES_FR.test(t)) return finish({ ...s, step: 'seek', misses: 0 }, []);
      return finish(s, [phrase('help')], { reprompt: false });
    }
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
