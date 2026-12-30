// Kan makes her OWN sentences from what she was taught.
//   node training/brain/imagine.mjs [bambara text, one sentence per line]
// 1. She crosses two sentences of the same meaning at a word they share.
// 2. A small language model (words in threes) keeps what sounds like Bambara:
//    every pair of neighbouring words must exist in real text or in a lesson.
// 3. What a judge refused before is not tried again.
// 4. The best ones wait in imagined.json. Kan says them to customers only
//    after a Bambara speaker said « good » (accent.html → install.py).
import fs from 'node:fs';
const url = (p) => new URL(p, import.meta.url);
const lessons = JSON.parse(fs.readFileSync(url('../voice/ways.json'), 'utf8'));
const old = JSON.parse(fs.existsSync(url('../voice/imagined.json')) ? fs.readFileSync(url('../voice/imagined.json'), 'utf8') : '{"wait":[],"refused":[]}');
const words = (t) => t.toLowerCase().replace(/ny/g, 'ɲ').replace(/([a-zɛɔɲŋ])['’]\s*/g, "$1' ").replace(/[^a-zɛɔɲŋà-ü' ]+/g, ' | ').split(/\s+/).filter(Boolean);
const two = new Map(); const three = new Map(); const one = new Map(); let n = 0;
const read = (t, w = 1) => { const x = ['<', ...words(t), '>']; for (let i = 0; i < x.length; i++) { const add = (m, k) => m.set(k, (m.get(k) || 0) + w); add(one, x[i]); n += w; if (i) add(two, `${x[i - 1]} ${x[i]}`); if (i > 1) add(three, `${x[i - 2]} ${x[i - 1]} ${x[i]}`); } };
const file = process.argv[2]; if (file) for (const l of fs.readFileSync(file, 'utf8').split('\n')) read(l);
for (const m of Object.values(lessons)) for (const [bm, by] of m.ways) read(bm, by === 'draft' ? 2 : 20); // a real person's words weigh more
// She learns from « wrong »: three words in a row that a judge refused, and
// that nobody ever approved, are not used again.
const threes = (t) => { const x = ['<', ...words(t), '>']; return x.slice(2).map((_, i) => x.slice(i, i + 3).join(' ')); };
const good = new Set(Object.values(lessons).flatMap((m) => m.ways.flatMap(([t]) => threes(t))));
const bad = new Set(old.refused.flatMap((r) => threes(r.bm)).filter((k) => !good.has(k)));
export function fluent(t) {
  if (threes(t).some((k) => bad.has(k))) return -99;
  const x = ['<', ...words(t), '>']; let s = 0;
  for (let i = 1; i < x.length; i++) {
    const p2 = two.get(`${x[i - 1]} ${x[i]}`); if (!p2) return -99; // never heard side by side
    const p3 = i > 1 && three.get(`${x[i - 2]} ${x[i - 1]} ${x[i]}`);
    s += Math.log10(p3 ? p3 / two.get(`${x[i - 2]} ${x[i - 1]}`) : 0.4 * (p2 / one.get(x[i - 1])));
  }
  return s / (x.length - 1);
}
const key = (t) => words(t).join(' ');
const made = [];
for (const [mean, m] of Object.entries(lessons)) {
  const known = new Set([...m.ways.map(([t]) => key(t)), ...old.refused.map((r) => key(r.bm))]); const mine = new Map();
  for (const [a] of m.ways) for (const [b] of m.ways) if (a !== b) {
    const A = a.split(' '); const B = b.split(' ');
    A.forEach((w, i) => B.forEach((v, j) => {
      if (key(w) !== key(v)) return;
      const t = [...A.slice(0, i), ...(i && !j ? [v[0].toLowerCase() + v.slice(1), ...B.slice(1)] : B.slice(j))].join(' '); const l = words(t);
      if (known.has(key(t)) || mine.has(key(t)) || l.length < 4 || l.length > 12 || new Set(l.filter((x) => x.length > 2)).size < l.filter((x) => x.length > 2).length) return;
      if (m.keep && !l.includes(m.keep.toLowerCase())) return;
      const f = fluent(t); if (f > -1.6) mine.set(key(t), { mean, bm: t[0].toUpperCase() + t.slice(1), from: [a, b], score: +f.toFixed(2) });
    }));
  }
  made.push(...[...mine.values()].sort((a, b) => b.score - a.score).slice(0, 3));
}
fs.writeFileSync(url('../voice/imagined.json'), `${JSON.stringify({ wait: made, refused: old.refused }, null, 1)}\n`);
console.log(`${made.length} new sentences wait for a judge`); for (const x of made) console.log(`  ${x.mean}: ${x.bm}   (${x.score})`);
if (file) { console.log('\nlessons, same measure:'); for (const [k, m] of Object.entries(lessons)) for (const [t] of m.ways) { const f = fluent(t); console.log(`  ${k}: ${t}  ${f.toFixed(2)}`); } }
