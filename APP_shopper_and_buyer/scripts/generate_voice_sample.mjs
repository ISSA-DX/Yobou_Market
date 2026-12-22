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
  "30_ack.mp3": "Ɔwɔ, n y'a faamu.",
  "31_repeat_slow.mp3": "Hakɛto, n bɛna a fɔ tuguni dɔɔnin dɔɔnin.",
  "32_wait.mp3": "Ɔwɔ, n bɛ makɔnɔ. I ka miiri dɔɔnin.",
  "33_smalltalk.mp3": "I ni ce. N ka kɛnɛ. An bɛ se ka sugu baara daminɛ wa?",
  "34_who_am_i.mp3": "Ne ye Yobou ka dɛmɛnan ye, mɔgɔ tɛ. N bɛ i dɛmɛ sugu la.",
  "35_boundary.mp3": "Hakɛto, ne bɛ sugu baara dɔrɔn dɛmɛ yan. I bɛ mun ɲini bi?",
  "36_out_of_stock.mp3": "Hakɛto, nin banna yan bi. N bɛ fɛn wɛrɛ jira i la.",
  "37_delivery_when.mp3": "Minɛn dili waati bɛna fɔ i ye kɔfɛ. A tɛ fɔ yan sisan.",
  "38_pay_only.mp3": "Yobou la, wari bɛ sara cash la ni minɛn sera i ma. Dɔ wɛrɛ tɛ yan sisan.",
  "39_corrected.mp3": "A yɛlɛmana. N bɛna komandi segin k'a fɔ.",
  "40_readback.mp3": "N bɛ i ka komandi segin k'a fɔ, i ka lamɛn.",
  "41_confirm_owo.mp3": "Ka komandi dafa, a fɔ ɔwɔ dɔrɔn. Ni i ma sɔn, a fɔ ayi.",
  "42_demo_done.mp3": "Misali dɔrɔn don. Komandi yɛrɛ ma dafa, wari tɛ sara. I ni ce.",
  "44_greeting_issa.mp3": "Asalameliekum. I bissimillah Yobou Sugu Kan.",
  "45_wellbeing_ask.mp3": "ABAA, I bee mungninina?",
  "45b_wellbeing_alt.mp3": "ABAA, imago be Djuman Dela?",
  "46_wellbeing_good.mp3": "I ni ce. An bɛ se ka daminɛ sisan.",
  "47_connected.mp3": "I donna Yobou la. N bɛ i lamɛn, i ka ɲininkaliw bɛɛ jaabi.",
  "48_not_connected.mp3": "I ma don Yobou compte la fɔlɔ. Ka daminɛ, i ka don i ka compte la, walima i ka compte kura da.",
  "49_account_choice.mp3": "A fɔ: don, ni compte bɛ i bolo. Walima a fɔ: compte kura, ni compte tɛ i bolo.",
  "50_connect_guide.mp3": "Ɔwɔ. N bɛna i bila don yɔrɔ la. I ka i ka nimɔrɔ ani mot de passe don ekran kan. A kana fɔ kan na.",
  "51_open_account.mp3": "Ɔwɔ. N bɛna i bila compte kura da yɔrɔ la. I ka i tɔgɔ, nimɔrɔ ani mot de passe don ekran kan. A kana fɔ kan na.",
  "52_know_yobou.mp3": "N bɛ Yobou sugu ani minɛn minnu bɛ yan bi dɔn. I ka ɲininkali fɔ, n bɛna jaabi di ni min bɛ yan ye.",
  "43_cart_next.mp3": "A sɔnna. I ka komandi dafa Yobou panier la. Wari bɛ sara ni minɛn sera i ma.",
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
