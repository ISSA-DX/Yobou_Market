// Kan thinks one step ahead (pure, tested in foresee.test.js):
//   habits(orders)      what this customer buys, how much, how often
//   opening(…)          the most useful first sentence for them today
//   silenceHelp(s)      what to say when they hesitate, by step
//   likelyNext(s)       the answer most people give here: its button glows
//   comingLines(s)      sentences probably needed next: loaded in advance
//   slotsIn(raw)        phone and neighbourhood said early, kept for later
// She only ever PROPOSES. Nothing is added without a yes, nothing is ordered
// without the read-back and « ɔwɔ », and one « no » stops the proposals.
import { bmNumber } from './phrases.js';
import { fold, productWord } from './brain.js';

const DAY = 86400000;
const speak = (key) => ({ type: 'speak', key, confidence: 'low' });
const alive = (o) => !['CANCELLED', 'REFUNDED'].includes(o.status);

/** Learns from the customer's own orders, newest first. Nothing leaves the phone. */
export function habits(orders = [], now = Date.now()) {
  const good = orders.filter(alive);
  const items = new Map(); const together = new Map();
  for (const o of good) {
    const ids = [...new Set((o.items || []).map((i) => i.productId))];
    for (const i of o.items || []) {
      const h = items.get(i.productId) || { id: i.productId, dates: [], qty: [] };
      h.dates.push(Date.parse(o.createdAt)); h.qty.push(i.quantity || i.qty || 1); items.set(i.productId, h);
    }
    for (const a of ids) for (const b of ids) if (a !== b) { const m = together.get(a) || new Map(); m.set(b, (m.get(b) || 0) + 1); together.set(a, m); }
  }
  const scored = [...items.values()].map((h) => {
    const dates = [...new Set(h.dates)].sort((a, b) => b - a);
    const gaps = dates.slice(1).map((d, i) => dates[i] - d).filter((g) => g > DAY / 2).sort((a, b) => a - b);
    const every = gaps.length ? gaps[Math.floor(gaps.length / 2)] : null;
    const since = now - dates[0];
    return { id: h.id, times: dates.length, qty: h.qty[0], every, due: every ? since / every : 0, since };
  });
  // Running out now: bought at a rhythm, and the time has come. Long past
  // it (3 times the rhythm) they have probably stopped buying it.
  const due = scored.filter((h) => h.times >= 2 && h.due >= 0.8 && h.due <= 3).sort((a, b) => b.times - a.times || b.due - a.due)[0];
  const favourite = scored.filter((h) => h.since > 2 * DAY || h.times >= 2).sort((a, b) => b.times - a.times || a.since - b.since)[0];
  return {
    usual: due || favourite || scored[0] || null, isDue: Boolean(due),
    with: (id) => [...(together.get(id) || [])].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([other]) => other),
    onTheWay: good.find((o) => o.status === 'SHIPPED') || null,
  };
}

/** What to open with: an unfinished basket, then a delivery coming, then the usual. */
export function opening({ basket = [], onTheWay = null, usual = null, declined = false }) {
  return { news: onTheWay ? ['statusShipped'] : [], next: basket.length ? 'resume' : usual && !declined ? 'usual' : 'tour' };
}

/** They hesitate. Offer the easiest next answer instead of the same question. */
export function silenceHelp(s) {
  switch (s.step) {
    case 'results': return { session: s, effects: [speak(s.results.length > 1 ? 'quietResults' : 'quietOne')] };
    case 'qty': return { session: { ...s, offerQty: s.lastProduct?.id === s.product?.id && s.lastQty ? s.lastQty : 1 }, effects: [{ type: 'say', bm: `${bmNumber(s.lastProduct?.id === s.product?.id && s.lastQty ? s.lastQty : 1)} wa?`, fr: 'Cette quantité ?', confidence: 'low' }, speak('quietQty')] };
    case 'basket': case 'basketReview': return s.basket.length ? { session: s, effects: [speak('quietBasket')] } : null;
    case 'phone': return { session: s, effects: [speak('quietPhone')] };
    case 'quartier': return { session: s, effects: [speak('quietPlace')] };
    case 'summary': return { session: s, effects: [speak('quietSummary')] };
    default: return null;
  }
}

/** yes · buy · more · null: only to guide the eye, never to act. */
export function likelyNext(s) {
  if (['suggest', 'phoneCheck', 'summary'].includes(s.step)) return 'yes';
  if (['basket', 'basketReview'].includes(s.step) && s.basket.length) return s.basket.length > 1 || s.declined ? 'buy' : 'more';
  return null;
}

const COMING = {
  greeting: ['wellbeingAsk', 'wellbeingGood', 'knowYobou'], wellbeing: ['wellbeingGood', 'knowYobou', 'presentIntro', 'cod', 'whatSeek'],
  seek: ['ack', 'ackOk', 'ackFine', 'searching', 'found', 'choose'], results: ['howMany', 'notUnderstood', 'cheaper'], variant: ['howMany'],
  qty: ['addedAsk', 'addedShort'], suggest: ['addedAsk', 'addedShort'], basket: ['phone', 'readBackIntro'], basketReview: ['phone', 'readBackIntro'],
  phone: ['phoneCheck', 'phoneShort'], phoneCheck: ['quartier', 'readBackIntro'], quartier: ['readBackIntro', 'delivery', 'cod', 'changeWhat', 'confirm'], summary: ['placing', 'ordered', 'afterOrder'],
};
export const comingLines = (s) => COMING[s.step] || [];

// Neighbourhoods of Bamako and around, as they sound.
const PLACES = /\b(kalaban(?: k?c?oura| kura)?|badalabougou|badalabugu|hamdallaye|hamdalayi|lafiabougou|lafiabugu|magnambougou|manyambugu|faladie|sogoniko|niamakoro|nyamakoro|daoudabougou|missira|medina coura|djicoroni|jikoroni|sebenikoro|yirimadio|yirimajo|banankabougou|boulkassoumbougou|korofina|banconi|bankoni|sirakoro|torokorobougou|quinzambougou|garantiguibougou|djelibougou|jelibugu|sotuba|senou|niarela|bozola|hippodrome)\b/;
/** Things said before we ask: { phone?, place?, rest }. */
export function slotsIn(raw) {
  let rest = String(raw); const out = {};
  const tel = rest.match(/(?:\+?223[ .-]?)?(?<!\d)([5-9]\d(?:[ .-]?\d\d){3})(?!\d)/);
  if (tel) { out.phone = tel[1].replace(/\D/g, ''); rest = rest.replace(tel[0], ' '); }
  const parts = rest.split(/([,.;?!]+)/);
  const at = parts.findIndex((p) => PLACES.test(fold(p)));
  if (at >= 0) {
    const words = parts[at].trim().split(/\s+/); const name = fold(parts[at]).match(PLACES)[0].split(' ');
    const i = words.findIndex((w) => fold(w) === name[0]);
    const tail = words.slice(i); const clean = tail.some((w, k) => k >= name.length && productWord(w)) ? tail.slice(0, name.length) : tail;
    const landmark = /^\s*(\S+\s+){0,3}(kɛrɛfɛ|kerefe|ɲɛfɛ|nyefe|près|devant|derrière|à côté)/i.test(`${(parts[at + 2] || '').trim()}`) || /(kɛrɛfɛ|kerefe|ɲɛfɛ)\s*$/i.test(parts[at + 2] || '') ? parts[at + 2].trim() : '';
    out.place = [clean.join(' ').replace(/\s+(wa|la|na)$/i, ''), landmark].filter(Boolean).join(', ');
    parts[at] = [...words.slice(0, i), ...tail.slice(clean.length)].join(' '); if (landmark) parts[at + 2] = '';
    rest = parts.join(' ');
  }
  return { ...out, rest: rest.replace(/[\s,.;]+/g, ' ').trim() };
}
