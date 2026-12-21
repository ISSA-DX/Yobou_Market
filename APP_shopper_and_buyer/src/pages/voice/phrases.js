// Yobou Bambara-first phrase bank v2 (Issa 2026-12-22: conversational,
// catalogue tour first, then customer talks; scenario dialogue trees).
// Sources: Issa's live phrases (spelling normalised ɛ/ɔ/ɲ), dictionary
// research. Confidence in docs/BAMBARA-VOICE.md — low lines MUST be
// corrected by Issa's clean recordings (public/voice-prompts/, priority).
// Free AI sample audio generated at build; MMS bam CC-BY-NC not shipped.
export const PHRASES = {
  greeting: { bm: "Assalamu alaikum. I bisimila Yobou sugu kan.", fr: "Bonjour, bienvenue sur le marché Yobou", audio: "01_greeting.mp3" },
  advertise: { bm: "An bɛ malo, bazin, telefɔni ani fɛn caman wɛrɛ feere yan. I bɛ wari sara ni minɛn sera i ma.", fr: "Nous vendons riz, bazin, téléphones… Paiement à la livraison.", audio: "01b_advertise.mp3" },
  presentIntro: { bm: "N bɛna a fɔ i ye fɛn minnu bɛ yan bi.", fr: "Je vous dis ce qu'il y a ici aujourd'hui.", audio: "01c_present.mp3" },
  presentDemo: { bm: "Bi, misali fila dɔrɔn bɛ yan: malo ani bazin. Sugu bɛna fa dɔɔni dɔɔni.", fr: "Aujourd'hui, deux exemples seulement : riz et bazin (démo).", audio: "01d_present_demo.mp3" },
  examples: { bm: "Misali la, i bɛ se k'a fɔ: n bɛ malo ɲini. Walima: n bɛ bazin ɲini. Walima: telefɔni sɔngɔ ye joli ye?", fr: "Par exemple dites : je cherche du riz / du bazin / quel est le prix du téléphone ?", audio: "01e_examples.mp3" },
  whatSeek: { bm: "I bɛ mun ɲini bi? A fɔ n ye, i bɛ min ɲini.", fr: "Que cherchez-vous aujourd'hui ? Dites-le-moi.", audio: "02_what_seek.mp3" },
  searching: { bm: "N bɛ ɲini i ye, dɔɔnin.", fr: "Je cherche pour vous, un instant.", audio: "03_searching.mp3" },
  found: { bm: "N ye nin sɔrɔ.", fr: "J'ai trouvé ceci.", audio: "04_found.mp3" },
  notFound: { bm: "Hakɛto, n ma nin sɔrɔ yan bi. N bɛ fɛn wɛrɛw jira i la, walima i ka fɛn wɛrɛ tɔgɔ fɔ.", fr: "Pardon, introuvable aujourd'hui. Voici des alternatives, ou dites autre chose.", audio: "04c_not_found.mp3" },
  choose: { bm: "A fɔ ɔwɔ ni i b'a fɛ ka san, walima sugandi tɔgɔ fɔ. Ni i bɛ fɛn wɛrɛ ɲini, a fɔ: fɛn wɛrɛ.", fr: "Dites oui pour acheter, ou le numéro, ou « autre chose ».", audio: "04b_choose.mp3" },
  price: { bm: "A sɔngɔ ye dɔrɔmɛ biduru ye.", fr: "Le prix est de … (dɔrɔmɛ biduru = 250 FCFA)", audio: "05_price_is.mp3" },
  tooExpensive: { bm: "N y'a faamu, sɔngɔ ka gelen i ye. Yobou la, sɔngɔ tɛ dɔgɔya n fɛ yan, nka n bɛ se ka fɛn dɔgɔman wɛrɛ jira i la.", fr: "Je comprends, c'est cher. Pas de remise ici, mais je peux montrer moins cher.", audio: "05b_expensive.mp3" },
  cheaper: { bm: "N bɛ fɛn dɔgɔman fɔlɔ jira i la.", fr: "Voici d'abord le moins cher.", audio: "05c_cheaper.mp3" },
  wantBuy: { bm: "I b'a fɛ ka nin san wa? A fɔ ɔwɔ walima ayi.", fr: "Voulez-vous acheter ? Oui ou non.", audio: "06_want_buy.mp3" },
  howMany: { bm: "I bɛ joli fɛ? A fɔ hakɛ.", fr: "Combien en voulez-vous ? Dites le nombre.", audio: "11_how_many.mp3" },
  qtyAgain: { bm: "Hakɛ ma faamu. A fɔ kelen, fila, saba, walima hakɛ wɛrɛ.", fr: "Quantité non comprise. Dites un, deux, trois…", audio: "11b_qty_again.mp3" },
  phone: { bm: "I ka telefɔni nimɔrɔ ye jumɛn ye? A fɔ dɔɔni dɔɔni.", fr: "Quel est votre numéro ? Lentement.", audio: "12_phone.mp3" },
  phoneShort: { bm: "Nimɔrɔ ka surun. Mali nimɔrɔ ye sigiyɔrɔ segin ye. A segin k'a fɔ dɔɔni dɔɔni.", fr: "Numéro trop court : 8 chiffres au Mali. Répétez lentement.", audio: "12b_phone_short.mp3" },
  phoneCheck: { bm: "A fɔ ɔwɔ ni nimɔrɔ ka ɲɛ, ayi ni a ma ɲɛ.", fr: "Oui si correct, non pour corriger.", audio: "13_phone_check.mp3" },
  quartier: { bm: "I b'a fɛ an ka minɛn di i ma yɔrɔ jumɛn na? I ka karche tɔgɔ fɔ, ani yɔrɔ dɔ i ka so kɛrɛfɛ.", fr: "Quel quartier ? Dites quartier + repère.", audio: "14_quartier.mp3" },
  total: { bm: "I ka minɛn sanen bɛɛ lajɛlen ye dɔrɔmɛ biduru ye.", fr: "Le total est de …", audio: "17_total_cod.mp3" },
  delivery: { bm: "Minɛn dili sɔngɔ bɛna fɔ i ye kɔfɛ.", fr: "Frais de livraison : à confirmer.", audio: "17c_delivery.mp3" },
  cod: { bm: "Ni minɛn tara i ma, i bɛ se ka wari sara cash la.", fr: "Paiement cash à la livraison.", audio: "17b_cod.mp3" },
  changeWhat: { bm: "Ni i bɛ fɛn dɔ yɛlɛma, a fɔ: hakɛ, nimɔrɔ, karche, walima fɛn wɛrɛ.", fr: "Pour changer dites : quantité, numéro, quartier, ou autre produit.", audio: "17d_change.mp3" },
  confirm: { bm: "I sɔnna wa? A fɔ ɔwɔ ka komandi dafa, ayi ka ban.", fr: "Confirmez-vous ? Oui / non.", audio: "18_confirm.mp3" },
  received: { bm: "Ɔwɔ, komandi sɔrɔla. I ni ce.", fr: "Commande reçue, merci.", audio: "19_order_received.mp3" },
  cancelled: { bm: "Komandi banna. Wari tɛ sara. I ni ce.", fr: "Annulée. Aucun paiement. Merci.", audio: "23_cancelled.mp3" },
  human: { bm: "Dɔɔnin, Yobou mɔgɔ dɔ bɛna i dɛmɛ.", fr: "Une personne Yobou va vous aider.", audio: "27_human.mp3" },
  notUnderstood: { bm: "Hakɛto, n m'a faamu. I ka segin k'a fɔ dɔɔni dɔɔni.", fr: "Pardon, répétez lentement.", audio: "20_not_understood.mp3" },
  help: { bm: "I bɛ se k'a fɔ: malo, bazin, telefɔni, sukaro, tulu, fini, sabara. Walima a fɔ: mɔgɔ, ni i bɛ mɔgɔ fɛ.", fr: "Dites : riz, bazin, téléphone, sucre, huile, tissu, chaussures… ou « une personne ».", audio: "20b_help.mp3" },
  thanks: { bm: "I ni ce. K'an bɛn Yobou la.", fr: "Merci, à bientôt sur Yobou.", audio: "29_thanks.mp3" },
};
export const ASR_NOTE = "Bamanankan fɔlɔ : kan bɛɛ bamanankan na (voix IA échantillon gratuite, à corriger par les enregistrements d'Issa). Français à l'écran seulement.";

// Bambara <-> French product synonyms for search + intent (market words).
export const SYNONYMS = {
  malo: 'riz', sukaro: 'sucre', tulu: 'huile', jaba: 'oignon', fini: 'tissu',
  finiw: 'vêtements', sabara: 'chaussures', sogo: 'viande', jege: 'poisson',
  nono: 'lait', buru: 'pain', kafe: 'café', te: 'thé', safune: 'savon',
  telefoni: 'téléphone', mobili: 'téléphone', moto: 'moto', velo: 'vélo',
  sigareti: 'cigarette', nene: 'climatiseur', ventilateur: 'ventilateur',
  frigo: 'réfrigérateur', tele: 'télévision', ordinater: 'ordinateur',
  sac: 'sac', montre: 'montre', lunettes: 'lunettes', parfum: 'parfum',
  riz: 'riz', bazin: 'bazin', huile: 'huile', sucre: 'sucre',
};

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
export const bmPrice = (fcfa) => `A sɔngɔ ye dɔrɔmɛ ${bmNumber(Math.round(fcfa / 5))} ye.`;
export const bmTotal = (fcfa) => `I ka minɛn sanen bɛɛ lajɛlen ye dɔrɔmɛ ${bmNumber(Math.round(fcfa / 5))} ye.`;
export const bmDigits = (s) => String(s).split('').map((d) => (d === '0' ? 'fu' : ONES[Number(d)])).join(', ');
