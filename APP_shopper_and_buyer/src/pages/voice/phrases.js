// Bambara phrases spoken by Issa live on 2026-12-22.
// IMPORTANT: spelling is ASR transcription from the voice call, NOT yet
// confirmed by Issa. Audio files (public/voice-prompts/<id>.mp3) do not
// exist yet — call audio was not extractable. Until Issa confirms spelling
// and supplies recordings, UI shows Bambara (ASR) + French, TTS speaks French.
export const PHRASES = {
  greeting: { bm: "Assalamualaikum. Idanse yobu sukuka.", fr: "Bonjour, bienvenue sur Yobou", audio: "01_greeting.mp3" },
  whatSeek: { bm: "Ibemuninina.", fr: "Que cherchez-vous aujourd'hui ?", audio: "02_what_seek.mp3" },
  found: { bm: "Nyenin soro.", fr: "J'ai trouvé ceci", audio: "04_found.mp3" },
  price: { bm: "Asongo ye drome biduru ye.", fr: "Le prix est de … (ex. drome biduru = 250 FCFA)", audio: "05_price_is.mp3" },
  wantBuy: { bm: "Ibe feka munsa. / Ibe feka asanwa.", fr: "Voulez-vous acheter ?", audio: "06_want_buy.mp3" },
  howMany: { bm: "Iba denjolife.", fr: "Combien en voulez-vous ?", audio: "11_how_many.mp3" },
  phone: { bm: "Ega telefon nimero ye juman ye?", fr: "Quel est votre numéro de téléphone ?", audio: "12_phone.mp3" },
  quartier: { bm: "Iba fe anga ti ka minan diima yoro jumen na. Ika karche.", fr: "Dans quel quartier faut-il livrer ?", audio: "14_quartier.mp3" },
  total: { bm: "Iga minan sanen belajele ye ni drome biduru ye.", fr: "Le total est de … Livraison à confirmer.", audio: "17_total_cod.mp3" },
  cod: { bm: "Niga minantara dima wakati mina ibe soro ka wari sara cash la.", fr: "Paiement à la livraison (cash).", audio: "17b_cod.mp3" },
  confirm: { bm: "Iko chogo diola. Ibata wa.", fr: "Confirmez-vous la commande ?", audio: "18_confirm.mp3", note: "Phrase 18 ASR garbled in middle — re-record/confirm." },
  received: { bm: "Awo. Komandi sorola.", fr: "Commande reçue, merci", audio: "19_order_received.mp3" },
  notUnderstood: { bm: "Haketo mafamiya itesegakan tukuni wa doni doni wa.", fr: "Je n'ai pas compris. Répétez lentement, s'il vous plaît.", audio: "20_not_understood.mp3" },
};
export const ASR_NOTE = "Bambara : transcription automatique de la voix d'Issa (22/12/2026), orthographe à confirmer. Audio à venir.";
