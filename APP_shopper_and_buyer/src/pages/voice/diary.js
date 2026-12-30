// The test diary: what a tester said, what Kan understood and what she did.
// Only in test mode, only on this phone, until the tester shares the file.
// Phone numbers and anything said with a password are never written.
import { norm, parsePhone, SECRET } from './dialogue.js';

const KEY = 'yobou:kan-test';
export const TESTERS = [
  { id: 'T01', who: 'Woman, 18–30, Bamako', place: 'quiet room', task: 'Buy two bags of rice.' },
  { id: 'T02', who: 'Man, 18–40, mixes Bambara and French', place: 'quiet room', task: 'Buy cooking oil, mixing French words.' },
  { id: 'T03', who: 'Woman, 60 or older', place: 'at home', task: 'Buy sugar. Take your time. Ask Kan to repeat once.' },
  { id: 'T04', who: 'Man, 40–60', place: 'at home', task: 'Buy rice, then change the quantity: “no, three”.' },
  { id: 'T05', who: 'Woman who sells in a market', place: 'busy market', task: 'Buy bazin with people talking around you.' },
  { id: 'T06', who: 'Young man, 18–25', place: 'street, traffic', task: 'Say product, quantity and place in one sentence.' },
  { id: 'T07', who: 'Woman, 40–60, Ségou or Sikasso accent', place: 'at home', task: 'Say your budget and ask for something cheaper.' },
  { id: 'T08', who: 'Man, 60 or older, Kayes or Mopti accent', place: 'at home', task: 'Name one product, then say you meant another.' },
  { id: 'T09', who: 'Woman, 25–45, two products', place: 'family around', task: 'Buy two products, remove one, then finish.' },
  { id: 'T10', who: 'Man or woman new to smartphones', place: 'your choice', task: 'Talk over Kan while she speaks, then buy anything.' },
];

/** What may be written down of a sentence. */
export function safe(text, step) {
  const t = norm(text);
  if (SECRET.test(t)) return '(secret)';
  if (step === 'phone' || step === 'phoneCheck' || parsePhone(text).length >= 6) return '(phone)';
  return String(text || '').slice(0, 200);
}
export const mayKeepSound = (text, step) => !safe(text, step).startsWith('(');

export function createDiary({ tester, sound = false, store = globalThis.localStorage, now = () => Date.now(), about = {} }) {
  const t0 = now();
  const book = { format: 1, tester, startedAt: new Date(t0).toISOString(), about, turns: [], end: null };
  const clips = {};
  const save = () => { try { store?.setItem(KEY, JSON.stringify(book)); } catch { /* full */ } };
  return {
    book,
    turn({ before, after, heard, understood, act, blob, ...more }) {
      const n = book.turns.length + 1;
      const hidden = !mayKeepSound(heard, before.step);
      book.turns.push({ n, at: now() - t0, step: before.step, ...(before.step === 'summary' ? { part: before.part } : {}),
        heard: safe(heard, before.step), understood: hidden ? '(hidden)' : understood === heard ? undefined : safe(understood, before.step),
        next: after.step, act, missed: after.misses > 0 || ['stuck', 'guess'].includes(after.step) || !String(understood || '').trim() || undefined, ...more });
      if (sound && blob && !hidden) clips[n] = blob;
      save();
      return n;
    },
    /** « She was wrong »: the tester says so, on the turn just before. */
    wrong(note = '') { const t = book.turns.at(-1); if (t) { t.wrong = true; if (note) t.note = note; save(); } return Boolean(t); },
    finish(result) { book.end = { at: now() - t0, ...result }; save(); },
    async file() {
      const audio = {};
      for (const [n, b] of Object.entries(clips)) audio[n] = { type: b.type, data: await new Promise((r) => { const f = new FileReader(); f.onload = () => r(String(f.result).split(',')[1]); f.readAsDataURL(b); }) };
      return { ...book, audio };
    },
  };
}

/** Numbers of one or many diaries (same function for the phone and learn.mjs). */
export function score(books) {
  const turns = books.flatMap((b) => b.turns);
  const bought = books.filter((b) => b.end?.step === 'done' || b.end?.step === 'ordered').length;
  const bad = turns.filter((t) => t.wrong || t.missed);
  const by = (k) => Object.entries(bad.reduce((o, t) => ({ ...o, [t[k]]: (o[t[k]] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const thinking = turns.map((t) => t.thinkMs).filter(Boolean).sort((a, b) => a - b);
  return { people: books.length, bought, turns: turns.length, understood: turns.length - bad.length, wrong: turns.filter((t) => t.wrong).length, cuts: turns.filter((t) => t.cut).length, worstSteps: by('step').slice(0, 5), waitMs: thinking[Math.floor(thinking.length / 2)] || null };
}

export async function shareFile(name, data) {
  const file = new File([JSON.stringify(data)], name, { type: 'text/plain' });
  try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: name }); return 'shared'; } } catch (e) { if (e?.name === 'AbortError') return 'cancelled'; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
  return 'saved';
}
