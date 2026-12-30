// Makes the recording studio from the sentences the app really says.
//   node training/voice/build.mjs   → APP_shopper_and_buyer/public/voix.html
import fs from 'node:fs';
const here = (p) => new URL(p, import.meta.url);
const APP = '../../APP_shopper_and_buyer/';
const { PHRASES, bmNumber } = await import(here(`${APP}src/pages/voice/phrases.js`));
const code = ['dialogue.js', 'useVoiceShop.js', 'VoiceAssistant.jsx', 'foresee.js'].map((f) => fs.readFileSync(here(`${APP}src/pages/voice/${f}`), 'utf8')).join('\n');

// Only sentences the assistant still uses; the ones everybody hears first.
const FIRST = ['greetingIssa', 'wellbeingAsk', 'wellbeingGood', 'knowYobou', 'presentIntro', 'cod', 'whatSeek', 'searching', 'found', 'choose', 'howMany', 'addedAsk', 'phone', 'phoneCheck', 'quartier',
  'readBackIntro', 'delivery', 'changeWhat', 'confirm', 'placing', 'ordered', 'afterOrder', 'ack', 'ackOk', 'ackFine', 'notUnderstood', 'human', 'cancelled'];
const used = Object.keys(PHRASES).filter((k) => new RegExp(`['"]${k}['"]`).test(code));
const order = [...FIRST.filter((k) => used.includes(k)), ...used.filter((k) => !FIRST.includes(k))];
const kan = order.map((k) => ({ file: PHRASES[k].audio.replace(/\.\w+$/, ''), bm: PHRASES[k].bm, fr: PHRASES[k].fr.replace(/\s*\((orthographe|formulation)[^)]*\)/, '') }));

// Words that build every price, quantity and phone number.
const slug = (s) => s.toLowerCase().replace(/ɔ/g, 'o').replace(/ɛ/g, 'e').replace(/ɲ/g, 'ny').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const numbers = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 200, 300, 400, 500, 600, 700, 800, 900];
// Fixed lines written inside dialogue.js: say('…', '…').
const text = (x) => x.replace(/\\'/g, "'");
const inline = [...code.matchAll(/say\(\s*'((?:[^'\\]|\\.)*)',\s*'((?:[^'\\]|\\.)*)'/g)].flatMap(([, bm, fr]) => (text(bm).match(/[^.?!]+[.?!]*/g) || []).map((x) => [x.trim(), text(fr)]));
const words = [...new Map([['A sɔngɔ ye dɔrɔmɛ', 'Son prix est de … (la suite est un nombre)'], ['I ka minɛn sanen bɛɛ lajɛlen ye dɔrɔmɛ', 'Le total est de …'], ['Nimɔrɔ', 'Numéro'], ['ye', 'fin de la phrase du prix'], ['ni', 'et'], ['waa', 'mille'],
  ["N bɛ i ka nimɔrɔ segin k'a fɔ", 'Je répète votre numéro : …'], ['Tuma tɛmɛnen, i ye', 'La dernière fois, vous avez pris …'], ['ta', '(fin : pris)'], ['I bɛ', 'Voulez-vous …'], ['fɛ wa', '… ? (fin de « voulez-vous »)'], ['fana fɛ wa', '… aussi ? (fin de « voulez-vous »)'], ['walima', 'ou'], ['san', '(fin : acheté)'], ["I b'a fɛ tuguni wa", 'Encore ?'], ["N y'a don i ka panier kɔnɔ", 'C’est dans votre panier'], ['wa', '… ? (fin de question)'], ['A fɔ kelen tɔgɔ', 'Dites un nom'], ['Karche', 'Quartier'],
  ...numbers.map((n) => [bmNumber(n), String(n)]), ['kilo', 'kilo'], ['litiri', 'litre'], ['Sugandi', 'Choix'], ...inline].map(([bm, fr]) => [slug(bm), { file: `w-${slug(bm).slice(0, 50)}`, bm, fr }])).values()];

if (process.argv.includes('--lines')) { // for sample.py
  // --man: the man's stand-in voice
  const voice = process.argv.includes('--man') ? { voice: 'am_michael' } : {};
  console.log(JSON.stringify([...kan, ...words.map((w) => ({ ...w, joined: true }))].map((l) => ({ ...l, ...voice }))));
  process.exit();
}
const rows = fs.readFileSync(here('../bambara/sentences.csv'), 'utf8').trim().split('\n').slice(1).map((l) => [...l.matchAll(/("([^"]*)"|[^,]*)(,|$)/g)].map((m) => m[2] ?? m[1]));
const customers = rows.map(([id, , bm, fr]) => ({ file: id, bm, fr }));
// The stand-in voice's word list (sample.py makes its files).
for (const d of ['voice-prompts-sample', 'voice-prompts-man-sample']) fs.writeFileSync(here(`${APP}public/${d}/words.json`), JSON.stringify(Object.fromEntries(words.map((w) => [w.bm, `${w.file}.mp3`])), null, 1));
const data = JSON.stringify([{ name: 'Kan parle', folder: 'kan', items: kan }, { name: 'Nombres', folder: 'words', items: words }, { name: 'Clients', folder: 'customers', items: customers }]).replace(/</g, '\\u003c');
fs.writeFileSync(here(`${APP}public/voix.html`), fs.readFileSync(here('studio.src.html'), 'utf8').replace('/*DATA*/[]', () => data));
console.log(`voix.html: ${kan.length} sentences, ${words.length} words, ${customers.length} customer sentences`);

// The accent page: anybody teaches Kan how THEY say it.
const { WORDS, SENTENCES } = await import('./accent.mjs');
const safe = (x) => JSON.stringify(x).replace(/</g, '\\u003c');
const ear = fs.readFileSync(here(`${APP}src/pages/voice/wordear.js`), 'utf8').replace(/^export /gm, '');
fs.writeFileSync(here(`${APP}public/accent.html`), fs.readFileSync(here('accent.src.html'), 'utf8').replace('/*EAR*/', () => ear).replace('/*WORDS*/[]', () => safe(WORDS)).replace('/*SENTENCES*/[]', () => safe(SENTENCES)).replace('/*KAN*/[]', () => safe(kan)).replace('/*PARTS*/[]', () => safe(words)));
console.log(`accent.html: ${WORDS.length} words, ${SENTENCES.length} sentences`);
