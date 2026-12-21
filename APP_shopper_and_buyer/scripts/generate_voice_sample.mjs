// FREE AI voice sample for Bambara assistant — generated at build time.
// French TTS voice reading Issa's Bambara ASR transcripts (sample only,
// approved 2026-12-22, no paid service/card). Issa clean recordings in
// public/voice-prompts/ take priority in the app. Non-fatal on failure:
// app falls back to browser TTS.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PHRASES = {
  '01_greeting.mp3': 'Assalamualaikum. Idanse yobu sukuka.',
  '02_what_seek.mp3': 'Ibemuninina.',
  '04_found.mp3': 'Nyenin soro.',
  '05_price_is.mp3': 'Asongo ye drome biduru ye.',
  '06_want_buy.mp3': 'Ibe feka asanwa.',
  '11_how_many.mp3': 'Iba denjolife.',
  '12_phone.mp3': 'Ega telefon nimero ye juman ye?',
  '14_quartier.mp3': 'Iba fe anga ti ka minan diima yoro jumen na. Ika karche.',
  '17_total_cod.mp3': 'Iga minan sanen belajele ye ni drome biduru ye.',
  '17b_cod.mp3': 'Niga minantara dima wakati mina ibe soro ka wari sara cash la.',
  '18_confirm.mp3': 'Iko chogo diola. Ibata wa.',
  '19_order_received.mp3': 'Awo. Komandi sorola.',
  '20_not_understood.mp3': 'Haketo mafamiya itesegakan tukuni wa doni doni wa.',
};
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'voice-prompts-sample');
try {
  await mkdir(out, { recursive: true });
  for (const [fn, text] of Object.entries(PHRASES)) {
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=fr&q=${encodeURIComponent(text)}`;
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) throw new Error(`${fn} HTTP ${r.status}`);
    await writeFile(path.join(out, fn), Buffer.from(await r.arrayBuffer()));
    console.log('voice sample', fn);
  }
} catch (e) {
  console.warn('voice sample generation skipped (browser TTS fallback):', e.message);
}
