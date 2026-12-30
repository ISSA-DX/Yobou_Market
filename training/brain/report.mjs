// The numbers of the voice training dashboard, always counted, never typed.
//   node training/brain/report.mjs <folder>   → people, tests, skills, mistakes, own, voices .json
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TRAIN } from './sentences.mjs';
import { WORDS, SENTENCES } from '../voice/accent.mjs';

const at = (p) => fileURLToPath(new URL(p, import.meta.url)); const out = process.argv[2] || '.';
const files = (d) => { try { return fs.readdirSync(at(d)); } catch { return []; } };
const json = (p) => JSON.parse(fs.readFileSync(at(p), 'utf8'));
const seller = Number(fs.readFileSync(at('../../APP_shopper_and_buyer/public/accent.html'), 'utf8').match(/KAN=(\[.*?\]),PARTS=(\[.*?\]),WAYS=/s).slice(1).reduce((n, l) => n + JSON.parse(l).length, 0));
// The two sellers first, then everybody else who sent a file.
const PLAN = [{ person: 'Issa', voice: 'man', id: 'Issa', speak: 'voice-prompts-man' }, { person: 'Sister', voice: 'woman', id: 'Sister', speak: 'voice-prompts' }];
const others = files('../bambara/recordings').filter((d) => !PLAN.some((p) => p.id === d)).map((id) => ({ person: id, voice: '', id, speak: null }));
const people = [...PLAN, ...others].map(({ person, voice, id, speak }) => {
  const clips = files(`../bambara/recordings/${id}`);
  return { person, voice, words: clips.filter((f) => /^w\d+_\d\.wav$/.test(f)).length, words_goal: WORDS.length * 3, customer: clips.filter((f) => /^s\d+\.wav$/.test(f)).length, customer_goal: SENTENCES.length,
    seller: speak ? files(`../../APP_shopper_and_buyer/public/${speak}`).filter((f) => f.endsWith('.mp3')).length : 0, seller_goal: speak ? seller : 0 };
});
const code = fs.readFileSync(at('report.mjs'), 'utf8');
const NAMES = { yes: 'Yes', no: 'No', more: 'Something else', buy: 'Buy now', basket: 'What is in my basket', remove: 'Take it out', cancel: 'Cancel', price: 'The price', too_expensive: 'Too expensive', cheaper: 'Something cheaper', delivery: 'Delivery', delivery_when: 'When will it come', payment: 'How to pay', look: 'Look at it first', order_status: 'Where is my order', returns: 'It is broken', repeat: 'Say it again', wait: 'Wait', human: 'Talk to a person', catalogue: 'What do you sell', help: 'Help me', thanks: 'Thank you', bye: 'Goodbye', hello: 'Greetings', who: 'Who are you', quality: 'Is it good quality', search: 'Look for a product', choose: 'Choose one', other: 'Not about shopping' };
const run = JSON.parse(execFileSync('node', [at('school.mjs'), '--json'], { maxBuffer: 1e8 })); const heard = json('heard.json');
const skills = Object.keys(TRAIN).map((k) => { const a = run.answers.filter((x) => x.wanted === k); return { skill: NAMES[k], right: a.filter((x) => x.ok).length, of: a.length, learned: TRAIN[k].length, real: heard.train.filter((x) => x[1] === k).length }; });
const mistakes = run.answers.filter((x) => !x.ok).map((x, i) => ({ nr: i + 1, sentence: x.sentence, wanted: NAMES[x.wanted], did: x.did, test: x.exam }));
const lessons = json('../voice/ways.json'); const idea = json('../voice/imagined.json'); const ofMean = (l, k) => l.filter((x) => x.mean === k).length;
const own = Object.entries(lessons).map(([k, m]) => ({ meaning: m.en, drafts: m.ways.filter((w) => w[1] === 'draft').length, people: m.ways.filter((w) => w[1] !== 'draft').length, waiting: ofMean(idea.wait, k), refused: ofMean(idea.refused, k) }));
for (const [name, rows] of Object.entries({ people, tests: run.exams, skills, mistakes, own, voices: json('../voice/ear-check.json') })) fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify({ rows, meta: [{ label: 'report.mjs', value: code, type: 'code', lang: 'javascript' }] }));
console.log(people, run.exams.length, skills.length, mistakes.length);
