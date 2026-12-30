// Kan does not say the same sentence every time, and she learns which one
// works. For each thing she wants to say she knows several ways (ways.js,
// taught or approved by Bambara speakers). When the customer answers well the
// way she used gets a point; when they are lost it loses one. Good ways come
// back more often, and new ones still get a chance (Thompson sampling).
// Never improvised: prices, totals, the last question, payment, passwords.
import { WAYS } from './ways.js';

const KEY = 'yobou:kan-ways';
// Uncertain ways vary a lot, well-known ones little.
const chance = (right, wrong, rnd) => { const mean = (right + 1) / (right + wrong + 2); const spread = Math.sqrt((mean * (1 - mean)) / (right + wrong + 3)); return mean + spread * (rnd() + rnd() + rnd() - 1.5) * 1.6; };

export function createImproviser({ ways = WAYS, store = globalThis.localStorage, rnd = Math.random } = {}) {
  let book = {}; try { book = JSON.parse(store?.getItem(KEY) || '{}'); } catch { /* new phone */ }
  const save = () => { try { store?.setItem(KEY, JSON.stringify(book)); } catch { /* full */ } };
  const last = {}; let used = []; // said since the customer last spoke
  return {
    /** Another way to say PHRASES[key], or null when it must not change. */
    say(key) {
      const list = ways[key]; if (!list?.length) return null;
      const free = list.length > 1 ? list.filter((w) => w.id !== last[key]) : list;
      const best = free.map((w) => [chance(...(book[w.id] || [0, 0]), rnd), w]).sort((a, b) => b[0] - a[0])[0][1];
      last[key] = best.id; used.push(best.id);
      return best;
    },
    /** The customer's turn: did they understand her? → the ways it was about. */
    learn(understood) {
      const about = used; used = [];
      for (const id of about) { const [r, w] = book[id] || [0, 0]; book[id] = understood ? [Math.min(50, r + 1), w] : [r, Math.min(50, w + 1)]; }
      if (about.length) save();
      return about;
    },
    score: (id) => book[id] || [0, 0],
  };
}
