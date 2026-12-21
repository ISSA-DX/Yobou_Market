// Yobou Bambara-first phrase bank (Issa feedback 2026-12-22: everything
// spoken must be Bambara, not French after the first sentence).
// Sources: Issa's own live phrases 2026-12-22 (meaning preserved, spelling
// normalised to standard Bambara orthography ɛ/ɔ/ɲ), DRAFT-TRANSLATIONS.md
// research (Bamadaba / An ka taa / Peace Corps phrase patterns via toobi /
// omniglot). Confidence per phrase in docs/BAMBARA-VOICE.md — medium/low
// lines MUST be corrected by Issa's clean recordings, which take priority
// (public/voice-prompts/). Until then free AI sample audio (French TTS
// voice reading Bambara text, labelled) is generated at build time.
// MMS-TTS bam exists but is CC-BY-NC-4.0 (non-commercial) — not shipped.
export const PHRASES = {
  greeting: { bm: "Assalamu alaikum. I bisimila Yobou sugu kan.", fr: "Bonjour, bienvenue sur le marché Yobou", audio: "01_greeting.mp3" },
  advertise: { bm: "An bɛ malo, bazin, telefɔni ani fɛn caman wɛrɛ feere yan. I bɛ wari sara ni minɛn sera i ma.", fr: "Nous vendons riz, bazin, téléphones et beaucoup d'autres produits. Paiement à la livraison.", audio: "01b_advertise.mp3" },
  whatSeek: { bm: "I bɛ mun ɲini bi? A fɔ n ye, i bɛ min ɲini.", fr: "Que cherchez-vous aujourd'hui ? Dites-le-moi.", audio: "02_what_seek.mp3" },
  searching: { bm: "N bɛ ɲini i ye, dɔɔnin.", fr: "Je cherche pour vous, un instant.", audio: "03_searching.mp3" },
  found: { bm: "N ye nin sɔrɔ.", fr: "J'ai trouvé ceci.", audio: "04_found.mp3" },
  choose: { bm: "A fɔ ɔwɔ ni i b'a fɛ ka san, walima sugandi tɔgɔ fɔ. Ni i bɛ fɛn wɛrɛ ɲini, a fɔ: fɛn wɛrɛ.", fr: "Dites oui pour acheter, ou le numéro du choix, ou « autre chose ».", audio: "04b_choose.mp3" },
  price: { bm: "A sɔngɔ ye dɔrɔmɛ biduru ye.", fr: "Le prix est de … (ex. dɔrɔmɛ biduru = 250 FCFA)", audio: "05_price_is.mp3" },
  wantBuy: { bm: "I b'a fɛ ka nin san wa? A fɔ ɔwɔ walima ayi.", fr: "Voulez-vous acheter ? Dites oui ou non.", audio: "06_want_buy.mp3" },
  howMany: { bm: "I bɛ joli fɛ? A fɔ hakɛ.", fr: "Combien en voulez-vous ? Dites le nombre.", audio: "11_how_many.mp3" },
  phone: { bm: "I ka telefɔni nimɔrɔ ye jumɛn ye? A fɔ dɔɔni dɔɔni.", fr: "Quel est votre numéro ? Dites-le lentement.", audio: "12_phone.mp3" },
  phoneCheck: { bm: "A fɔ ɔwɔ ni nimɔrɔ ka ɲɛ, ayi ni a ma ɲɛ.", fr: "Dites oui si le numéro est correct, non pour corriger.", audio: "13_phone_check.mp3" },
  quartier: { bm: "I b'a fɛ an ka minɛn di i ma yɔrɔ jumɛn na? I ka karche tɔgɔ fɔ, ani yɔrɔ dɔ i ka so kɛrɛfɛ.", fr: "Dans quel quartier livrer ? Dites le quartier et un repère.", audio: "14_quartier.mp3" },
  total: { bm: "I ka minɛn sanen bɛɛ lajɛlen ye dɔrɔmɛ biduru ye.", fr: "Le total est de …", audio: "17_total_cod.mp3" },
  delivery: { bm: "Minɛn dili sɔngɔ bɛna fɔ i ye kɔfɛ.", fr: "Frais de livraison : à confirmer.", audio: "17c_delivery.mp3" },
  cod: { bm: "Ni minɛn tara i ma, i bɛ se ka wari sara cash la.", fr: "Paiement cash à la livraison.", audio: "17b_cod.mp3" },
  confirm: { bm: "I sɔnna wa? A fɔ ɔwɔ ka komandi dafa, ayi ka ban.", fr: "Confirmez-vous ? Dites oui pour confirmer, non pour annuler.", audio: "18_confirm.mp3" },
  received: { bm: "Ɔwɔ, komandi sɔrɔla. I ni ce.", fr: "Commande reçue, merci.", audio: "19_order_received.mp3" },
  cancelled: { bm: "Komandi banna. Wari tɛ sara. I ni ce.", fr: "Commande annulée. Aucun paiement. Merci.", audio: "23_cancelled.mp3" },
  human: { bm: "Dɔɔnin, Yobou mɔgɔ dɔ bɛna i dɛmɛ.", fr: "Un instant, une personne Yobou va vous aider.", audio: "27_human.mp3" },
  notUnderstood: { bm: "Hakɛto, n m'a faamu. I ka segin k'a fɔ dɔɔni dɔɔni.", fr: "Pardon, je n'ai pas compris. Répétez lentement.", audio: "20_not_understood.mp3" },
  thanks: { bm: "I ni ce. K'an bɛn Yobou la.", fr: "Merci, à bientôt sur Yobou.", audio: "29_thanks.mp3" },
};
export const ASR_NOTE = "Bamanankan fɔlɔ : kan bɛɛ bamanankan na (voix IA échantillon gratuite, à corriger par les enregistrements d'Issa). Français à l'écran seulement.";

// Bambara numbers (attested: kelen fila saba naani duuru wɔɔrɔ wolonfila
// segin kɔnɔntɔn tan; mugan=20, bi saba=30 … kɛmɛ=100, waa=1000).
const ONES = ['', 'kelen', 'fila', 'saba', 'naani', 'duuru', 'wɔɔrɔ', 'wolonfila', 'segin', 'kɔnɔntɔn'];
export function bmNumber(n) {
  n = Math.round(Math.abs(n));
  if (n === 0) return 'fu';
  if (n < 10) return ONES[n];
  if (n === 10) return 'tan';
  if (n < 20) return `tan ni ${ONES[n - 10]}`;
  if (n < 100) {
    const t = Math.floor(n / 10), r = n % 10;
    const tens = t === 2 ? 'mugan' : `bi ${ONES[t]}`;
    return r ? `${tens} ni ${ONES[r]}` : tens;
  }
  if (n < 1000) {
    const h = Math.floor(n / 100), r = n % 100;
    const head = h === 1 ? 'kɛmɛ' : `kɛmɛ ${ONES[h]}`;
    return r ? `${head} ni ${bmNumber(r)}` : head;
  }
  const th = Math.floor(n / 1000), r = n % 1000;
  const head = th === 1 ? 'waa kelen' : `waa ${bmNumber(th)}`;
  return r ? `${head} ni ${bmNumber(r)}` : head;
}
// Money spoken in dɔrɔmɛ (1 dɔrɔmɛ = 5 FCFA), Issa's own usage.
export const bmPrice = (fcfa) => `A sɔngɔ ye dɔrɔmɛ ${bmNumber(Math.round(fcfa / 5))} ye.`;
export const bmTotal = (fcfa) => `I ka minɛn sanen bɛɛ lajɛlen ye dɔrɔmɛ ${bmNumber(Math.round(fcfa / 5))} ye.`;
export const bmDigits = (s) => String(s).split('').map((d) => (d === '0' ? 'fu' : ONES[Number(d)])).join(', ');
