import { fold } from '../../APP_shopper_and_buyer/src/pages/voice/brain.js';

let seed = 20261230;
export const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
// What speech recognition does to a sentence: lost, doubled, wrong letters
// and swallowed small words.
const SWAP = { e: 'ai', o: 'uo', i: 'ey', u: 'ou', b: 'pv', d: 't', g: 'k', k: 'gc', s: 'z', n: 'm', f: 'v', j: 'y', w: 'ou', l: 'r', r: 'l' };
export function noise(text, amount, r = rnd) {
  const words = fold(text).split(/\s+/).filter((w, i, all) => !(all.length > 3 && w.length <= 2 && r() < amount));
  return words.map((w) => [...w].map((c) => {
    if (r() > amount * 0.6 || !/[a-z]/.test(c)) return c;
    const x = r();
    if (x < 0.35) return ''; if (x < 0.5) return c + c;
    const s = SWAP[c]; return s ? s[Math.floor(r() * s.length)] : c;
  }).join('')).join(' ');
}
