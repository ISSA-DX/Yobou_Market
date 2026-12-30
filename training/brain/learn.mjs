// What Kan gets wrong with real people, and how she learns from it.
//   node training/brain/learn.mjs <folder with the testers' files>
//       → scoreboard, and to-label.csv: every sentence she missed
//   A Bambara speaker fills the columns « really_said » and « wanted ».
//   node training/brain/learn.mjs <folder> --learn
//       → 4 of 5 people teach her (heard.json → train), 1 of 5 examines her.
//   Then: node training/brain/train.mjs && node training/brain/school.mjs --real
// Voices kept with consent go to <folder>/voices (never into git): the start of
// the recordings for a Bambara listening model (training/bambara).
import fs from 'node:fs';
import path from 'node:path';
import { TRAIN } from './sentences.mjs';

const [dir, mode] = process.argv.slice(2);
if (!dir) { console.log('node training/brain/learn.mjs <folder> [--learn]'); process.exit(1); }
const { score } = await import(new URL('../../APP_shopper_and_buyer/src/pages/voice/diary.js', import.meta.url));
const csv = path.join(dir, 'to-label.csv');
const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const read = (text) => [...text.matchAll(/("(?:[^"]|"")*"|[^,\n]*)(,|\n|$)/g)].reduce((rows, [, v, end]) => { rows.at(-1).push(v.replace(/^"|"$/g, '').replace(/""/g, '"')); if (end === '\n') rows.push([]); return rows; }, [[]]).filter((r) => r.length > 5);

if (mode === '--learn') {
  const rows = read(fs.readFileSync(csv, 'utf8')).slice(1).map(([file, tester, turn, step, heard, really, wanted]) => ({ file, tester, heard, really, wanted: wanted.trim() })).filter((r) => r.wanted);
  const unknown = rows.filter((r) => !TRAIN[r.wanted]);
  if (unknown.length) { console.log('Unknown « wanted »:', [...new Set(unknown.map((r) => r.wanted))].join(', '), '\nUse one of:', Object.keys(TRAIN).join(', ')); process.exit(1); }
  const people = [...new Set(rows.map((r) => r.file))].sort();
  const out = { train: [], exam: [] };
  // By person, not by sentence: the exam must be a voice she never met.
  for (const r of rows) for (const t of new Set([r.heard, r.really].filter(Boolean))) out[people.indexOf(r.file) % 5 === 4 ? 'exam' : 'train'].push([t, r.wanted]);
  fs.writeFileSync(new URL('heard.json', import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
  console.log(`${out.train.length} sentences to learn, ${out.exam.length} for the exam. Now: node training/brain/train.mjs && node training/brain/school.mjs --real`);
} else {
  const files = fs.readdirSync(dir).filter((f) => /^kan-test-.*\.(txt|json)$/.test(f)).sort();
  const books = files.map((f) => ({ file: f, ...JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) }));
  if (!books.length) { console.log('No kan-test-*.txt in', dir); process.exit(1); }
  const line = (name, s) => console.log(name.padEnd(8), `${s.bought ? 'bought' : '  —   '}`.padEnd(8), `${s.understood}/${s.turns}`.padEnd(9), String(s.wrong).padEnd(7), String(s.cuts).padEnd(6), s.waitMs ? `${(s.waitMs / 1000).toFixed(1)} s` : '');
  console.log('person   result   understood wrong cut in  wait');
  for (const b of books) line(b.tester, score([b]));
  const all = score(books);
  console.log(`\n${all.bought} of ${all.people} finished the purchase. ${Math.round((100 * all.understood) / Math.max(1, all.turns))} % of ${all.turns} sentences understood.`);
  console.log('Worst moments:', all.worstSteps.map(([k, n]) => `${k} ${n}`).join(' · ') || 'none');
  const rows = [['file', 'tester', 'turn', 'step', 'heard', 'really_said', 'wanted', 'she_did', 'note']];
  fs.mkdirSync(path.join(dir, 'voices'), { recursive: true });
  for (const b of books) {
    for (const [n, a] of Object.entries(b.audio || {})) if (/^\d+$/.test(n)) fs.writeFileSync(path.join(dir, 'voices', `${path.basename(b.file).replace(/\W+/g, '-')}-${n}.${/mp4/.test(a.type) ? 'm4a' : /ogg/.test(a.type) ? 'ogg' : 'webm'}`), Buffer.from(a.data, 'base64'));
    for (const t of b.turns) if ((t.wrong || t.missed) && t.heard && !t.heard.startsWith('(')) rows.push([b.file, b.tester, t.n, t.step, t.heard, '', '', [t.act, t.next].filter(Boolean).join(' → '), [t.note, b.note].filter(Boolean).join(' / ')]);
  }
  if (fs.existsSync(csv)) console.log('\nto-label.csv already exists: not overwritten.');
  else { fs.writeFileSync(csv, `${rows.map((r) => r.map(cell).join(',')).join('\n')}\n`); console.log(`\n${rows.length - 1} sentences to label in ${csv}`); }
}
