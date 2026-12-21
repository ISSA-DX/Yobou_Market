// FREE AI voice sample — Bambara text for every prompt, generated at build
// time (French TTS voice reading Bambara, sample only, labelled in app).
// MMS-TTS bam is CC-BY-NC-4.0 (non-commercial) so not shipped. Issa clean
// recordings in public/voice-prompts/ take priority. Non-fatal on failure.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const PHRASES = {
  "01_greeting.mp3": "Assalamu alaikum. I bisimila Yobou sugu kan.",
  "01b_advertise.mp3": "An bɛ malo, bazin, telefɔni ani fɛn caman wɛrɛ feere yan. I bɛ wari sara ni minɛn sera i ma.",
  "01c_present.mp3": "N bɛna a fɔ i ye fɛn minnu bɛ yan bi.",
  "01d_present_demo.mp3": "Bi, misali fila dɔrɔn bɛ yan: malo ani bazin. Sugu bɛna fa dɔɔni dɔɔni.",
  "01e_examples.mp3": "Misali la, i bɛ se k'a fɔ: n bɛ malo ɲini. Walima: n bɛ bazin ɲini. Walima: telefɔni sɔngɔ ye joli ye?",
  "02_what_seek.mp3": "I bɛ mun ɲini bi? A fɔ n ye, i bɛ min ɲini.",
  "03_searching.mp3": "N bɛ ɲini i ye, dɔɔnin.",
  "04_found.mp3": "N ye nin sɔrɔ.",
  "04b_choose.mp3": "A fɔ ɔwɔ ni i b'a fɛ ka san, walima sugandi tɔgɔ fɔ. Ni i bɛ fɛn wɛrɛ ɲini, a fɔ: fɛn wɛrɛ.",
  "04c_not_found.mp3": "Hakɛto, n ma nin sɔrɔ yan bi. N bɛ fɛn wɛrɛw jira i la, walima i ka fɛn wɛrɛ tɔgɔ fɔ.",
  "05_price_is.mp3": "A sɔngɔ ye dɔrɔmɛ biduru ye.",
  "05b_expensive.mp3": "N y'a faamu, sɔngɔ ka gelen i ye. Yobou la, sɔngɔ tɛ dɔgɔya n fɛ yan, nka n bɛ se ka fɛn dɔgɔman wɛrɛ jira i la.",
  "05c_cheaper.mp3": "N bɛ fɛn dɔgɔman fɔlɔ jira i la.",
  "06_want_buy.mp3": "I b'a fɛ ka nin san wa? A fɔ ɔwɔ walima ayi.",
  "11_how_many.mp3": "I bɛ joli fɛ? A fɔ hakɛ.",
  "11b_qty_again.mp3": "Hakɛ ma faamu. A fɔ kelen, fila, saba, walima hakɛ wɛrɛ.",
  "12_phone.mp3": "I ka telefɔni nimɔrɔ ye jumɛn ye? A fɔ dɔɔni dɔɔni.",
  "12b_phone_short.mp3": "Nimɔrɔ ka surun. Mali nimɔrɔ ye sigiyɔrɔ segin ye. A segin k'a fɔ dɔɔni dɔɔni.",
  "13_phone_check.mp3": "A fɔ ɔwɔ ni nimɔrɔ ka ɲɛ, ayi ni a ma ɲɛ.",
  "14_quartier.mp3": "I b'a fɛ an ka minɛn di i ma yɔrɔ jumɛn na? I ka karche tɔgɔ fɔ, ani yɔrɔ dɔ i ka so kɛrɛfɛ.",
  "17_total_cod.mp3": "I ka minɛn sanen bɛɛ lajɛlen ye dɔrɔmɛ biduru ye.",
  "17b_cod.mp3": "Ni minɛn tara i ma, i bɛ se ka wari sara cash la.",
  "17c_delivery.mp3": "Minɛn dili sɔngɔ bɛna fɔ i ye kɔfɛ.",
  "17d_change.mp3": "Ni i bɛ fɛn dɔ yɛlɛma, a fɔ: hakɛ, nimɔrɔ, karche, walima fɛn wɛrɛ.",
  "18_confirm.mp3": "I sɔnna wa? A fɔ ɔwɔ ka komandi dafa, ayi ka ban.",
  "19_order_received.mp3": "Ɔwɔ, komandi sɔrɔla. I ni ce.",
  "20_not_understood.mp3": "Hakɛto, n m'a faamu. I ka segin k'a fɔ dɔɔni dɔɔni.",
  "20b_help.mp3": "I bɛ se k'a fɔ: malo, bazin, telefɔni, sukaro, tulu, fini, sabara. Walima a fɔ: mɔgɔ, ni i bɛ mɔgɔ fɛ.",
  "23_cancelled.mp3": "Komandi banna. Wari tɛ sara. I ni ce.",
  "27_human.mp3": "Dɔɔnin, Yobou mɔgɔ dɔ bɛna i dɛmɛ.",
  "29_thanks.mp3": "I ni ce. K'an bɛn Yobou la.",
};
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'voice-prompts-sample');
const sayable = (t) => t.replace(/ɛ/g, 'e').replace(/ɔ/g, 'o').replace(/ɲ/g, 'ny');
try {
  await mkdir(out, { recursive: true });
  for (const [fn, text] of Object.entries(PHRASES)) {
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=fr&q=${encodeURIComponent(sayable(text))}`;
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) throw new Error(`${fn} HTTP ${r.status}`);
    await writeFile(path.join(out, fn), Buffer.from(await r.arrayBuffer()));
    console.log('voice sample', fn);
  }
} catch (e) {
  console.warn('voice sample generation skipped (browser TTS fallback):', e.message);
}
