// Kan's own small brain: what does this sentence mean? Trained from
// training/brain (node training/brain/train.mjs), it runs on the phone with no
// network and no paid key. It only names an intent; dialogue.js decides, and
// an order still needs the customer's own « ɔwɔ ».
import { SYNONYMS } from './phrases.js';
import { MODEL, COMMON } from './brain.model.js';

// Bambara letters become their closest plain ones: ɔwɔ → owo, ɲini → nyini.
export const fold = (s) => (s || '').toLowerCase()
  .replace(/ɛ/g, 'e').replace(/ɔ/g, 'o').replace(/ɲ/g, 'ny').replace(/ŋ/g, 'ng')
  .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/['’]/g, ' ');

// One spelling for the ways people and recognisers write the same sound:
// ou/u, sh/s, dj/j, tch/c, gn/ny, doubled letters, a swallowed g (sɔgɔ → sɔɔ).
export const plain = (w) => w.replace(/ou/g, 'u').replace(/tch|ch/g, 'c').replace(/dj/g, 'j').replace(/gn/g, 'ny').replace(/sh/g, 's').replace(/z/g, 's').replace(/([a-z])\1+/g, '$1');

export function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1])));
    prev = cur;
  }
  return prev[b.length];
}
const common = new Set(COMMON);
/** The market word this is, even slightly misheard (« bazen » → bazin), or null. */
export function productWord(word) {
  const w = fold(word);
  if (w === 'te') return null; // also « not » in Bambara
  if (Object.hasOwn(SYNONYMS, w)) return w;
  if (/[ws]$/.test(w) && w.length > 4 && Object.hasOwn(SYNONYMS, w.slice(0, -1))) return w.slice(0, -1); // plural
  if (common.has(w)) return null;
  if (w.length > 3 && plainKeys.has(plain(w))) return plainKeys.get(plain(w));
  if (w.length < 5) return null;
  let best = null; let near = w.length >= 8 ? 2 : 1;
  for (const k of Object.keys(SYNONYMS)) {
    if (k.length < 4 || k[0] !== w[0] || Math.abs(k.length - w.length) > near) continue;
    const d = distance(w, k);
    if (d <= near) { best = k; near = d - 1; if (near < 0) break; }
  }
  return best;
}

const NUMBERS = /^(\d+|kelen|fila|fla|saba|naani|nani|duuru|duru|wooro|woro|wolonwula|wolonfila|segin|kononton|tan|mugan|keme|waa|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|vingt|mille)$/;
const plainKeys = new Map(Object.keys(SYNONYMS).filter((k) => k.length > 3).map((k) => [plain(k), k]));
/** A word that is only NEAR a market word: worth asking about, not deciding. */
export function guessWord(text) {
  let best = null; let near = 3;
  for (const w of fold(text).split(/[^a-z]+/)) {
    if (w.length < 4 || common.has(w) || NUMBERS.test(w)) continue;
    const p = plain(w);
    for (const [k, word] of plainKeys) {
      if (k.length < 4 || Math.abs(k.length - p.length) > 2) continue;
      const d = distance(p, k);
      if (d < near && d / Math.max(k.length, p.length) <= 0.4) { near = d; best = word; }
    }
  }
  return best;
}

/** Words, with products and numbers replaced by one sign each. */
export function tokens(text, names = null) {
  return fold(text).split(/[^a-z0-9]+/).filter(Boolean)
    .map((w) => (NUMBERS.test(w) ? '#' : productWord(w) || names?.has(w) ? '$' : plain(w)))
    .filter((w, i, all) => !(w === all[i - 1] && (w === '#' || w === '$')));
}
const hash = (s, size) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) % size; };
/** Words, pairs of words and pieces of words → sparse vector of length 1. */
export function features(text, size, names) {
  const w = tokens(text, names); const f = new Map();
  const add = (k, v) => { const i = hash(k, size); f.set(i, (f.get(i) || 0) + v); };
  w.forEach((x, i) => {
    add(`w${x}`, 1.4); add(`b${w[i - 1] || '<'} ${x}`, 1);
    const p = `<${x}>`;
    for (let n = 3; n <= 4; n++) for (let j = 0; j + n <= p.length; j++) add(`c${p.slice(j, j + n)}`, 0.5);
  });
  if (w.length) add(`b${w.at(-1)} >`, 1);
  add(`n${Math.min(w.length, 9)}`, 0.8);
  const len = Math.sqrt([...f.values()].reduce((s, v) => s + v * v, 0)) || 1;
  return [...f].map(([i, v]) => [i, v / len]);
}

let weights = null;
function load() {
  if (weights) return weights;
  const bytes = Uint8Array.from(atob(MODEL.weights), (c) => c.charCodeAt(0));
  weights = new Int8Array(bytes.buffer);
  return weights;
}
/** → { intent, p } : the most likely meaning and how sure (0…1). */
export function meaning(text, names) {
  const w = load(); const K = MODEL.intents.length;
  const score = MODEL.bias.slice();
  for (const [i, v] of features(text, MODEL.size, names)) for (let k = 0; k < K; k++) score[k] += w[i * K + k] * MODEL.scale * v;
  const top = Math.max(...score); const e = score.map((x) => Math.exp(x - top)); const sum = e.reduce((a, b) => a + b, 0);
  const k = score.indexOf(top);
  return { intent: MODEL.intents[k], p: 1 / sum };
}
