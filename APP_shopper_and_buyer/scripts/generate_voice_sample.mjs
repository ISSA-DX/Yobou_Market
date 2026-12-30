// FREE AI voice sample — Bambara text for every prompt, generated at build
// time (French TTS voice reading Bambara, sample only, labelled in app).
// MMS-TTS bam is CC-BY-NC-4.0 (non-commercial) so not shipped. Issa clean
// recordings in public/voice-prompts/ take priority. Non-fatal on failure.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PHRASES as BANK } from '../src/pages/voice/phrases.js';
// One source of truth: every phrase the assistant can say.
const PHRASES = Object.fromEntries(Object.values(BANK).map((p) => [p.audio, p.bm]));
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'voice-prompts-sample');
const sayable = (t) => t.replace(/ɛ/g, 'e').replace(/ɔ/g, 'o').replace(/ɲ/g, 'ny');
const djeliaKey = process.env.DJELIA_API_KEY;
// With a Djelia key the build makes real Bambara audio; without it, a French
// voice reading Bambara.
const fetchClip = (text) => (djeliaKey
  ? fetch('https://api.djelia.cloud/openai/v1/audio/speech', {
    method: 'POST', headers: { Authorization: `Bearer ${djeliaKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'jifili-1', input: text, voice: process.env.DJELIA_VOICE || 'moussa' }),
  })
  : fetch(`https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=fr&q=${encodeURIComponent(sayable(text))}`, { headers: { 'User-Agent': 'Mozilla/5.0' } }));
try {
  await mkdir(out, { recursive: true });
  for (const [fn, text] of Object.entries(PHRASES)) {
    const r = await fetchClip(text);
    if (!r.ok) throw new Error(`${fn} HTTP ${r.status}`);
    await writeFile(path.join(out, fn), Buffer.from(await r.arrayBuffer()));
    console.log('voice sample', fn);
  }
} catch (e) {
  console.warn('voice sample generation skipped (browser TTS fallback):', e.message);
}
