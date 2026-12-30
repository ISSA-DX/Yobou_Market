// Yobou Bambara-first phrase bank v4 (Issa 2026-12-22: conversational,
// catalogue tour first, then customer talks; scenario dialogue trees).
// Sources: Issa's live phrases (spelling normalised ɛ/ɔ/ɲ), dictionary
// research. Confidence in docs/BAMBARA-VOICE.md — low lines MUST be
// corrected by Issa's clean recordings (public/voice-prompts/, priority).
// Free AI sample audio generated at build; MMS bam CC-BY-NC not shipped.
export const PHRASES = {
  greeting: { bm: "Assalamu alaikum. I bisimila Yobou sugu kan.", fr: "Bonjour, bienvenue sur le marché Yobou", audio: "01_greeting.mp3", confidence: "medium" },
  advertise: { bm: "An bɛ malo, bazin, telefɔni ani fɛn caman wɛrɛ feere yan. I bɛ wari sara ni minɛn sera i ma.", fr: "Nous vendons riz, bazin, téléphones… Paiement à la livraison.", audio: "01b_advertise.mp3", confidence: "low" },
  presentIntro: { bm: "N bɛna a fɔ i ye fɛn minnu bɛ yan bi.", fr: "Je vous dis ce qu'il y a ici aujourd'hui.", audio: "01c_present.mp3", confidence: "low" },
  presentDemo: { bm: "Bi, misali fila dɔrɔn bɛ yan: malo ani bazin. Sugu bɛna fa dɔɔni dɔɔni.", fr: "Aujourd'hui, deux exemples seulement : riz et bazin (démo).", audio: "01d_present_demo.mp3", confidence: "low" },
  examples: { bm: "Misali la, i bɛ se k'a fɔ: n bɛ malo ɲini. Walima: n bɛ bazin ɲini. Walima: telefɔni sɔngɔ ye joli ye?", fr: "Par exemple dites : je cherche du riz / du bazin / quel est le prix du téléphone ?", audio: "01e_examples.mp3", confidence: "low" },
  whatSeek: { bm: "I bɛ mun ɲini bi? A fɔ n ye, i bɛ min ɲini.", fr: "Que cherchez-vous aujourd'hui ? Dites-le-moi.", audio: "02_what_seek.mp3", confidence: "medium" },
  searching: { bm: "N bɛ ɲini i ye, dɔɔnin.", fr: "Je cherche pour vous, un instant.", audio: "03_searching.mp3", confidence: "low" },
  found: { bm: "N ye nin sɔrɔ.", fr: "J'ai trouvé ceci.", audio: "04_found.mp3", confidence: "medium" },
  notFound: { bm: "Hakɛto, n ma nin sɔrɔ yan bi. N bɛ fɛn wɛrɛw jira i la, walima i ka fɛn wɛrɛ tɔgɔ fɔ.", fr: "Pardon, introuvable aujourd'hui. Voici des alternatives, ou dites autre chose.", audio: "04c_not_found.mp3", confidence: "low" },
  choose: { bm: "A fɔ ɔwɔ ni i b'a fɛ ka san, walima sugandi tɔgɔ fɔ. Ni i bɛ fɛn wɛrɛ ɲini, a fɔ: fɛn wɛrɛ.", fr: "Dites oui pour acheter, ou le numéro, ou « autre chose ».", audio: "04b_choose.mp3", confidence: "low" },
  price: { bm: "A sɔngɔ ye dɔrɔmɛ biduru ye.", fr: "Le prix est de … (dɔrɔmɛ biduru = 250 FCFA)", audio: "05_price_is.mp3", confidence: "medium" },
  tooExpensive: { bm: "N y'a faamu, sɔngɔ ka gelen i ye. Yobou la, sɔngɔ tɛ dɔgɔya n fɛ yan, nka n bɛ se ka fɛn dɔgɔman wɛrɛ jira i la.", fr: "Je comprends, c'est cher. Pas de remise ici, mais je peux montrer moins cher.", audio: "05b_expensive.mp3", confidence: "low" },
  cheaper: { bm: "N bɛ fɛn dɔgɔman fɔlɔ jira i la.", fr: "Voici d'abord le moins cher.", audio: "05c_cheaper.mp3", confidence: "low" },
  wantBuy: { bm: "I b'a fɛ ka nin san wa? A fɔ ɔwɔ walima ayi.", fr: "Voulez-vous acheter ? Oui ou non.", audio: "06_want_buy.mp3", confidence: "medium" },
  howMany: { bm: "I bɛ joli fɛ? A fɔ hakɛ.", fr: "Combien en voulez-vous ? Dites le nombre.", audio: "11_how_many.mp3", confidence: "medium" },
  qtyAgain: { bm: "Hakɛ ma faamu. A fɔ kelen, fila, saba, walima hakɛ wɛrɛ.", fr: "Quantité non comprise. Dites un, deux, trois…", audio: "11b_qty_again.mp3", confidence: "low" },
  phone: { bm: "I ka telefɔni nimɔrɔ ye jumɛn ye? A fɔ dɔɔni dɔɔni.", fr: "Quel est votre numéro ? Lentement.", audio: "12_phone.mp3", confidence: "medium" },
  phoneShort: { bm: "Nimɔrɔ ka surun. Mali nimɔrɔ ye sigiyɔrɔ segin ye. A segin k'a fɔ dɔɔni dɔɔni.", fr: "Numéro trop court : 8 chiffres au Mali. Répétez lentement.", audio: "12b_phone_short.mp3", confidence: "low" },
  phoneCheck: { bm: "A fɔ ɔwɔ ni nimɔrɔ ka ɲɛ, ayi ni a ma ɲɛ.", fr: "Oui si correct, non pour corriger.", audio: "13_phone_check.mp3", confidence: "low" },
  quartier: { bm: "I b'a fɛ an ka minɛn di i ma yɔrɔ jumɛn na? I ka karche tɔgɔ fɔ, ani yɔrɔ dɔ i ka so kɛrɛfɛ.", fr: "Quel quartier ? Dites quartier + repère.", audio: "14_quartier.mp3", confidence: "medium" },
  total: { bm: "I ka minɛn sanen bɛɛ lajɛlen ye dɔrɔmɛ biduru ye.", fr: "Le total est de …", audio: "17_total_cod.mp3", confidence: "medium" },
  delivery: { bm: "Minɛn dili sɔngɔ bɛna fɔ i ye kɔfɛ.", fr: "Frais de livraison : à confirmer.", audio: "17c_delivery.mp3", confidence: "low" },
  cod: { bm: "Ni minɛn tara i ma, i bɛ se ka wari sara cash la.", fr: "Paiement cash à la livraison.", audio: "17b_cod.mp3", confidence: "medium" },
  changeWhat: { bm: "Ni i bɛ fɛn dɔ yɛlɛma, a fɔ: hakɛ, nimɔrɔ, karche, walima fɛn wɛrɛ.", fr: "Pour changer dites : quantité, numéro, quartier, ou autre produit.", audio: "17d_change.mp3", confidence: "low" },
  confirm: { bm: "I sɔnna wa? A fɔ ɔwɔ ka komandi dafa, ayi ka ban.", fr: "Confirmez-vous ? Oui / non.", audio: "18_confirm.mp3", confidence: "low" },
  received: { bm: "Ɔwɔ, komandi sɔrɔla. I ni ce.", fr: "Commande reçue, merci.", audio: "19_order_received.mp3", confidence: "medium" },
  cancelled: { bm: "Komandi banna. Wari tɛ sara. I ni ce.", fr: "Annulée. Aucun paiement. Merci.", audio: "23_cancelled.mp3", confidence: "low" },
  human: { bm: "Dɔɔnin, Yobou mɔgɔ dɔ bɛna i dɛmɛ.", fr: "Une personne Yobou va vous aider.", audio: "27_human.mp3", confidence: "low" },
  notUnderstood: { bm: "Hakɛto, n m'a faamu. I ka segin k'a fɔ dɔɔni dɔɔni.", fr: "Pardon, répétez lentement.", audio: "20_not_understood.mp3", confidence: "medium" },
  help: { bm: "I bɛ se k'a fɔ: malo, bazin, telefɔni, sukaro, tulu, fini, sabara. Walima a fɔ: mɔgɔ, ni i bɛ mɔgɔ fɛ.", fr: "Dites : riz, bazin, téléphone, sucre, huile, tissu, chaussures… ou « une personne ».", audio: "20b_help.mp3", confidence: "low" },
  thanks: { bm: "I ni ce. K'an bɛn Yobou la.", fr: "Merci, à bientôt sur Yobou.", audio: "29_thanks.mp3", confidence: "high" },
  // v3 conversation lines — ALL low confidence until Issa corrects/records
  // them. Composed from validated words where possible; never presented as
  // validated Bambara. Spoken Bambara by default; French/English only as
  // small insertions (cash, quartier names, product names) and on screen.
  ack: { bm: "Ɔwɔ, n y'a faamu.", fr: "Oui, j'ai compris.", audio: "30_ack.mp3", confidence: "low" },
  repeatSlow: { bm: "Hakɛto, n bɛna a fɔ tuguni dɔɔnin dɔɔnin.", fr: "Pardon, je répète lentement.", audio: "31_repeat_slow.mp3", confidence: "low" },
  wait: { bm: "Ɔwɔ, n bɛ makɔnɔ. I ka miiri dɔɔnin.", fr: "D'accord, je vous attends. Réfléchissez.", audio: "32_wait.mp3", confidence: "low" },
  smalltalk: { bm: "I ni ce. N ka kɛnɛ. An bɛ se ka sugu baara daminɛ wa?", fr: "Merci, je vais bien. On commence les achats ?", audio: "33_smalltalk.mp3", confidence: "low" },
  whoAmI: { bm: "Ne ye Yobou ka dɛmɛnan ye, mɔgɔ tɛ. N bɛ i dɛmɛ sugu la.", fr: "Je suis l'assistant Yobou, pas une personne. Je vous aide au marché.", audio: "34_who_am_i.mp3", confidence: "low" },
  boundary: { bm: "Hakɛto, ne bɛ sugu baara dɔrɔn dɛmɛ yan. I bɛ mun ɲini bi?", fr: "Pardon, ici je n'aide que pour le marché. Que cherchez-vous ?", audio: "35_boundary.mp3", confidence: "low" },
  outOfStock: { bm: "Hakɛto, nin banna yan bi. N bɛ fɛn wɛrɛ jira i la.", fr: "Pardon, ceci est fini aujourd'hui. Voici autre chose.", audio: "36_out_of_stock.mp3", confidence: "low" },
  deliveryWhen: { bm: "Minɛn dili waati bɛna fɔ i ye kɔfɛ. A tɛ fɔ yan sisan.", fr: "L'heure de livraison vous sera dite ensuite. Pas annoncée ici.", audio: "37_delivery_when.mp3", confidence: "low" },
  payOnly: { bm: "Yobou la, wari bɛ sara cash la ni minɛn sera i ma. Dɔ wɛrɛ tɛ yan sisan.", fr: "Sur Yobou, paiement cash à la livraison seulement pour l'instant.", audio: "38_pay_only.mp3", confidence: "low" },
  corrected: { bm: "A yɛlɛmana. N bɛna komandi segin k'a fɔ.", fr: "C'est corrigé. Je répète la commande.", audio: "39_corrected.mp3", confidence: "low" },
  readBackIntro: { bm: "N bɛ i ka komandi segin k'a fɔ, i ka lamɛn.", fr: "Je répète votre commande, écoutez.", audio: "40_readback.mp3", confidence: "low" },
  demoDone: { bm: "Misali dɔrɔn don. Komandi yɛrɛ ma dafa, wari tɛ sara. I ni ce.", fr: "Ceci est un exemple seulement. Aucune vraie commande, aucun paiement. Merci.", audio: "42_demo_done.mp3", confidence: "low" },
  cartNext: { bm: "A sɔnna. I ka komandi dafa Yobou panier la. Wari bɛ sara ni minɛn sera i ma.", fr: "Confirmé. Terminez dans le panier Yobou. Paiement à la livraison.", audio: "43_cart_next.mp3", confidence: "low" },
  // v4 Issa corrected concept (2026-12-22): conversation first, embedded
  // from launch. Issa wording preserved verbatim; spelling to confirm.
  greetingIssa: { bm: "Asalameliekum. I bissimillah Yobou Sugu Kan.", fr: "Assalamu alaikum, bienvenue au marché Yobou. (orthographe d'Issa, à confirmer)", audio: "44_greeting_issa.mp3", confidence: "medium" },
  wellbeingAsk: { bm: "ABAA, I bee mungninina?", fr: "Et vous, comment allez-vous ? (formulation d'Issa, à confirmer ; variante : imago be Djuman Dela)", audio: "45_wellbeing_ask.mp3", confidence: "medium" },
  wellbeingAskAlt: { bm: "ABAA, imago be Djuman Dela?", fr: "Variante d'Issa : comment allez-vous ? (à confirmer)", audio: "45b_wellbeing_alt.mp3", confidence: "medium" },
  wellbeingGood: { bm: "I ni ce. An bɛ se ka daminɛ sisan.", fr: "Merci. Nous pouvons commencer maintenant.", audio: "46_wellbeing_good.mp3", confidence: "low" },
  connectedWelcome: { bm: "I donna Yobou la. N bɛ i lamɛn, i ka ɲininkaliw bɛɛ jaabi.", fr: "Vous êtes connecté à Yobou. Je vous écoute et je réponds à vos questions.", audio: "47_connected.mp3", confidence: "low" },
  notConnected: { bm: "I ma don Yobou compte la fɔlɔ. Ka daminɛ, i ka don i ka compte la, walima i ka compte kura da.", fr: "Vous n'êtes pas encore connecté. Connectez-vous ou ouvrez un compte Yobou pour commencer.", audio: "48_not_connected.mp3", confidence: "low" },
  accountChoice: { bm: "A fɔ: don, ni compte bɛ i bolo. Walima a fɔ: compte kura, ni compte tɛ i bolo.", fr: "Dites « don » si vous avez un compte, ou « compte kura » pour en ouvrir un.", audio: "49_account_choice.mp3", confidence: "low" },
  connectGuide: { bm: "Ɔwɔ. N bɛna i bila don yɔrɔ la. I ka i ka nimɔrɔ ani mot de passe don ekran kan. A kana fɔ kan na.", fr: "Je vous guide vers la connexion. Entrez vos identifiants à l'écran, ne dites jamais votre mot de passe à voix haute.", audio: "50_connect_guide.mp3", confidence: "low" },
  openAccountGuide: { bm: "Ɔwɔ. N bɛna i bila compte kura da yɔrɔ la. I ka i tɔgɔ, nimɔrɔ ani mot de passe don ekran kan. A kana fɔ kan na.", fr: "Je vous guide pour ouvrir un compte. Entrez nom, numéro et mot de passe à l'écran, jamais à voix haute.", audio: "51_open_account.mp3", confidence: "low" },
  knowYobou: { bm: "N bɛ Yobou sugu ani minɛn minnu bɛ yan bi dɔn. I ka ɲininkali fɔ, n bɛna jaabi di ni min bɛ yan ye.", fr: "Je connais le marché Yobou et les produits présents aujourd'hui. Posez votre question, je réponds avec ce qui est réellement présent.", audio: "52_know_yobou.mp3", confidence: "low" },
  confirmStrict: { bm: "Ka komandi dafa, a fɔ ɔwɔ dɔrɔn. Ni i ma sɔn, a fɔ ayi.", fr: "Pour confirmer, dites seulement ɔwɔ. Sinon, dites ayi.", audio: "41_confirm_owo.mp3", confidence: "low" },
  // v5 (2026-12-30): the assistant acts — basket, real order, cancel.
  // ALL composed, ALL low confidence: Issa corrects and records them.
  addedAsk: { bm: "N y'a don i ka panier kɔnɔ. I bɛ fɛn wɛrɛ fɛ wa, walima i b'a fɛ ka san sisan? A fɔ: fɛn wɛrɛ, walima: san.", fr: "C'est dans votre panier. Autre chose, ou acheter maintenant ? Dites « fɛn wɛrɛ » ou « san ».", audio: "53_added_ask.mp3", confidence: "low" },
  basketIntro: { bm: "Fɛn minnu bɛ i ka panier kɔnɔ, olu filɛ nin ye.", fr: "Voici ce qu'il y a dans votre panier.", audio: "54_basket_intro.mp3", confidence: "low" },
  basketEmpty: { bm: "Foyi tɛ i ka panier kɔnɔ fɔlɔ. I bɛ mun ɲini?", fr: "Votre panier est vide. Que cherchez-vous ?", audio: "55_basket_empty.mp3", confidence: "low" },
  basketAsk: { bm: "I b'a fɛ ka san sisan wa? A fɔ: san. Walima a fɔ: fɛn wɛrɛ. Ka fɛn dɔ bɔ, a fɔ: a bɔ.", fr: "Acheter maintenant ? Dites « san », « fɛn wɛrɛ » (autre chose) ou « a bɔ » (enlever).", audio: "56_basket_ask.mp3", confidence: "low" },
  removed: { bm: "N y'a bɔ i ka panier kɔnɔ.", fr: "Je l'ai enlevé de votre panier.", audio: "57_removed.mp3", confidence: "low" },
  whichRemove: { bm: "I bɛ jumɛn bɔ? A tɔgɔ fɔ.", fr: "Lequel enlever ? Dites son nom.", audio: "58_which_remove.mp3", confidence: "low" },
  chooseVariant: { bm: "Suguya caman bɛ yan. I bɛ jumɛn fɛ? A nimɔrɔ fɔ.", fr: "Il existe plusieurs modèles. Lequel ? Dites le numéro.", audio: "59_choose_variant.mp3", confidence: "low" },
  notEnough: { bm: "Hakɛto, o hakɛ tɛ yan. Min bɛ yan, o ye nin ye:", fr: "Pardon, il n'y en a pas autant. Il reste :", audio: "60_not_enough.mp3", confidence: "low" },
  placing: { bm: "Dɔɔnin, n bɛ komandi ci.", fr: "Un instant, j'envoie la commande.", audio: "61_placing.mp3", confidence: "low" },
  ordered: { bm: "I ka komandi tara. Yobou bɛna i wele telefɔni na. Wari bɛ sara ni minɛn sera i ma dɔrɔn.", fr: "Votre commande est envoyée. Yobou va vous appeler. Vous payez seulement à la réception.", audio: "62_ordered.mp3", confidence: "low" },
  afterOrder: { bm: "Ni i bɛ komandi ban, a fɔ: ban. Ni i bɛ fɛn wɛrɛ ɲini, a fɔ: fɛn wɛrɛ.", fr: "Pour annuler dites « ban ». Pour autre chose dites « fɛn wɛrɛ ».", audio: "63_after_order.mp3", confidence: "low" },
  cancelOrderAsk: { bm: "I b'a fɛ ka komandi ban tiɲɛ na wa? A fɔ ɔwɔ walima ayi.", fr: "Voulez-vous vraiment annuler la commande ? ɔwɔ ou ayi.", audio: "64_cancel_order_ask.mp3", confidence: "low" },
  keptOrder: { bm: "Basi tɛ. I ka komandi bɛ yen hali bi.", fr: "D'accord, votre commande est conservée.", audio: "65_kept_order.mp3", confidence: "low" },
  problem: { bm: "Hakɛto, gɛlɛya dɔ bɛ yen. Foyi ma san, wari ma sara.", fr: "Pardon, il y a un problème. Rien n'a été acheté ni payé.", audio: "66_problem.mp3", confidence: "low" },
  ordersPaused: { bm: "Hakɛto, Yobou tɛ komandi ta sisan. I segin kɔfɛ.", fr: "Pardon, Yobou ne prend pas de commandes en ce moment. Revenez plus tard.", audio: "67_orders_paused.mp3", confidence: "low" },
  // v6 (2026-12-30): needs customers really have. ALL composed, ALL low.
  ackOk: { bm: "Ayiwa.", fr: "D'accord.", audio: "69_ack_ok.mp3", confidence: "low" },
  ackFine: { bm: "Basi tɛ.", fr: "Pas de problème.", audio: "70_ack_fine.mp3", confidence: "low" },
  addedShort: { bm: "A donna panier kɔnɔ. Fɛn wɛrɛ, walima san?", fr: "C'est ajouté. Autre chose, ou acheter ?", audio: "71_added_short.mp3", confidence: "low" },
  lookFirst: { bm: "Ɔwɔ. I bɛ minɛn lajɛ fɔlɔ. Ni a diyara i ye, i bɛ wari sara o kɔfɛ.", fr: "Oui. Vous regardez d'abord le produit. S'il vous plaît, vous payez ensuite.", audio: "72_look_first.mp3", confidence: "low" },
  askQuality: { bm: "I bɛna a lajɛ i yɛrɛ ye sani i ka sara. Ni i bɛ ɲininkali wɛrɛ kɛ, a fɔ: mɔgɔ.", fr: "Vous le vérifiez vous-même avant de payer. Pour une question précise, dites « mɔgɔ » (une personne).", audio: "73_ask_quality.mp3", confidence: "low" },
  overBudget: { bm: "Hakɛto, foyi tɛ yan o wari la. Min da ka nɔgɔn, o filɛ.", fr: "Pardon, rien à ce prix aujourd'hui. Voici le moins cher.", audio: "74_over_budget.mp3", confidence: "low" },
  statusPlaced: { bm: "An ye i ka komandi sɔrɔ. An b'a labɛn.", fr: "Nous avons reçu votre commande. Nous la préparons.", audio: "75_status_placed.mp3", confidence: "low" },
  statusShipped: { bm: "I ka komandi bɛ sira kan. A bɛ na i ma.", fr: "Votre commande est en route.", audio: "76_status_shipped.mp3", confidence: "low" },
  statusDelivered: { bm: "I ka komandi sera i ma kaban.", fr: "Votre commande a déjà été livrée.", audio: "77_status_delivered.mp3", confidence: "low" },
  statusCancelled: { bm: "O komandi banna. A tɛ na.", fr: "Cette commande a été annulée.", audio: "78_status_cancelled.mp3", confidence: "low" },
  noOrder: { bm: "Komandi tɛ i tɔgɔ la fɔlɔ.", fr: "Vous n'avez pas encore de commande.", audio: "79_no_order.mp3", confidence: "low" },
  // v7 (2026-12-30): Kan thinks ahead. ALL composed, ALL low.
  resume: { bm: "I ka panier bɛ yen hali bi. An ka taa ɲɛ.", fr: "Votre panier est toujours là. Continuons.", audio: "80_resume.mp3", confidence: "low" },
  quietResults: { bm: "A fɔ: kelen, walima fila. Ni i bɛ min da ka nɔgɔn fɛ, a fɔ: da nɔgɔnman.", fr: "Dites « un » ou « deux ». Pour le moins cher, dites « da nɔgɔnman ».", audio: "81_quiet_results.mp3", confidence: "low" },
  quietOne: { bm: "Nin ka di i ye wa? A fɔ ɔwɔ, walima fɛn wɛrɛ.", fr: "Celui-ci vous plaît ? Dites oui, ou « autre chose ».", audio: "82_quiet_one.mp3", confidence: "low" },
  quietQty: { bm: "A fɔ ɔwɔ, walima hakɛ wɛrɛ fɔ.", fr: "Dites oui, ou un autre nombre.", audio: "83_quiet_qty.mp3", confidence: "low" },
  quietBasket: { bm: "I b'a fɛ ka san sisan wa? A fɔ ɔwɔ.", fr: "Voulez-vous acheter maintenant ? Dites oui.", audio: "84_quiet_basket.mp3", confidence: "low" },
  quietPhone: { bm: "Nimɔrɔ fɔ fila fila. Misali: bi wolonwula, tan ni fila.", fr: "Dites le numéro deux par deux. Exemple : 70, 12.", audio: "85_quiet_phone.mp3", confidence: "low" },
  quietPlace: { bm: "Mun bɛ i ka so kɛrɛfɛ? Misiri wa, lekɔli wa, walima sugu?", fr: "Qu'y a-t-il près de chez vous ? Une mosquée, une école, un marché ?", audio: "86_quiet_place.mp3", confidence: "low" },
  quietSummary: { bm: "I tɛ wari sara sisan. I bɛ minɛn lajɛ fɔlɔ. Ni i sɔnna, a fɔ ɔwɔ.", fr: "Vous ne payez rien maintenant. Vous regardez d'abord. Si vous êtes d'accord, dites ɔwɔ.", audio: "87_quiet_summary.mp3", confidence: "low" },
  // v8 (2026-12-30): one short question at a time; the longer help comes only
  // when they stay silent. ALL composed, ALL low.
  whichOne: { bm: "I bɛ jumɛn fɛ?", fr: "Lequel voulez-vous ?", audio: "88_which_one.mp3", confidence: "low" },
  howManyShort: { bm: "I bɛ joli fɛ?", fr: "Combien en voulez-vous ?", audio: "89_how_many_short.mp3", confidence: "low" },
  buyNow: { bm: "I b'a fɛ ka san sisan wa?", fr: "Acheter maintenant ?", audio: "90_buy_now.mp3", confidence: "low" },
  phoneAsk: { bm: "I ka telefɔni nimɔrɔ fɔ.", fr: "Dites votre numéro de téléphone.", audio: "91_phone_ask.mp3", confidence: "low" },
  placeAsk: { bm: "An bɛ na ni minɛn ye karche jumɛn na?", fr: "Dans quel quartier livrer ?", audio: "92_place_ask.mp3", confidence: "low" },
  isRight: { bm: "O ka ɲi wa?", fr: "C'est bien ça ?", audio: "93_is_right.mp3", confidence: "low" },
  sendIt: { bm: "N ka komandi ci wa? A fɔ ɔwɔ.", fr: "J'envoie la commande ? Dites ɔwɔ.", audio: "94_send_it.mp3", confidence: "low" },
  changeOne: { bm: "I b'a fɛ ka mun yɛlɛma?", fr: "Que voulez-vous changer ?", audio: "95_change_one.mp3", confidence: "low" },
  notHeard: { bm: "Hakɛto, n ma i kan mɛn ka ɲɛ.", fr: "Pardon, je vous ai mal entendu.", audio: "96_not_heard.mp3", confidence: "low" },
  touchPicture: { bm: "I bɛ se ka ja dɔ digi ekran kan.", fr: "Vous pouvez aussi toucher une image.", audio: "97_touch_picture.mp3", confidence: "low" },
  callPerson: { bm: "N ka mɔgɔ dɔ wele i ye wa?", fr: "Voulez-vous parler à une personne ?", audio: "98_call_person.mp3", confidence: "low" },
  noisy: { bm: "Mankan ka ca. Telefɔni surunya i da la.", fr: "Il y a du bruit. Approchez le téléphone de votre bouche.", audio: "99_noisy.mp3", confidence: "low" },
  neverSecret: { bm: "I ka mot de passe kana fɔ kan na. A sɛbɛn ekran kan dɔrɔn.", fr: "Ne dites jamais votre mot de passe. Écrivez-le seulement à l'écran.", audio: "100_never_secret.mp3", confidence: "low" },
  inBasket: { bm: "N y'a don i ka panier kɔnɔ.", fr: "C'est dans votre panier.", audio: "101_in_basket.mp3", confidence: "low" },
  wantAgain: { bm: "I b'a fɛ tuguni wa?", fr: "Encore ?", audio: "102_want_again.mp3", confidence: "low" },
  wantAlso: { bm: "I bɛ o fana fɛ wa?", fr: "Vous le voulez aussi ?", audio: "103_want_also.mp3", confidence: "low" },
  wantThis: { bm: "I b'a fɛ wa?", fr: "Vous le voulez ?", audio: "104_want_this.mp3", confidence: "low" },
  sameAddress: { bm: "N bɛ i ka nimɔrɔ ni i ka karche dɔn kaban.", fr: "Je connais déjà votre numéro et votre quartier.", audio: "68_same_address.mp3", confidence: "low" },
};
export const ASR_NOTE = "Bamanankan fɔlɔ : kan bɛɛ bamanankan na (voix IA échantillon gratuite, à corriger par les enregistrements d'Issa). Français à l'écran seulement.";

// Bambara <-> French product synonyms for search + intent (market words).
// Keys are written folded (ɔ→o, ɛ→e, ɲ→ny), as norm() returns them.
export const SYNONYMS = {
  malo: 'riz', sukaro: 'sucre', tulu: 'huile', jaba: 'oignon', kogo: 'sel', buru: 'pain', kafe: 'café', te: 'thé', nono: 'lait',
  sogo: 'viande', jege: 'poisson', kaba: 'maïs', nyo: 'mil', tiga: 'arachide', sho: 'haricot', ku: 'igname', woso: 'patate',
  tamati: 'tomate', foronto: 'piment', mangoro: 'mangue', namasa: 'banane', lemuru: 'orange', sefan: 'oeuf', shefan: 'oeuf', gan: 'gombo',
  fini: 'tissu', finiw: 'vêtements', bogolan: 'bogolan', duloki: 'chemise', doloki: 'chemise', kulusi: 'pantalon', kurusi: 'pantalon',
  taafe: 'pagne', musoro: 'foulard', fugula: 'chapeau', sabara: 'chaussures', boro: 'sac', monturu: 'montre',
  safune: 'savon', safine: 'savon', situlu: 'karité', latikolon: 'parfum', daga: 'marmite', barama: 'marmite', tasa: 'bassine', muru: 'couteau',
  dilan: 'lit', tabali: 'table', sigilan: 'chaise', lanpan: 'lampe', telefoni: 'téléphone', portable: 'téléphone', arajo: 'radio',
  telewison: 'télévision', tele: 'télévision', mobili: 'voiture', moto: 'moto', neegeso: 'vélo', negeso: 'vélo', velo: 'vélo',
  sigareti: 'cigarette', climatiseur: 'climatiseur', ventilateur: 'ventilateur', frigo: 'réfrigérateur', ordinater: 'ordinateur',
  sac: 'sac', montre: 'montre', lunettes: 'lunettes', parfum: 'parfum', riz: 'riz', bazin: 'bazin', huile: 'huile', huiles: 'huile', sucre: 'sucre',
  savon: 'savon', pagne: 'pagne', chaussure: 'chaussures', chaussures: 'chaussures', chemise: 'chemise', pantalon: 'pantalon', telephone: 'téléphone',
};

// Products are registered in French or English: when the French word finds
// nothing, the English one is tried.
export const FR_TO_EN = {
  riz: 'rice', sucre: 'sugar', huile: 'oil', oignon: 'onion', tissu: 'fabric', 'vêtements': 'clothes',
  chaussures: 'shoes', viande: 'meat', poisson: 'fish', lait: 'milk', pain: 'bread', 'café': 'coffee',
  'thé': 'tea', savon: 'soap', 'téléphone': 'phone', 'vélo': 'bike', climatiseur: 'air conditioner',
  ventilateur: 'fan', 'réfrigérateur': 'fridge', 'télévision': 'tv', ordinateur: 'laptop', sac: 'bag',
  montre: 'watch', lunettes: 'glasses', parfum: 'perfume', sel: 'salt', oeuf: 'egg', tomate: 'tomato', pagne: 'wrapper', chapeau: 'hat', foulard: 'scarf', marmite: 'pot', table: 'table', chaise: 'chair', lit: 'bed', radio: 'radio', lampe: 'lamp', voiture: 'car', chemise: 'shirt', pantalon: 'trousers',
  'crème': 'cream', oreiller: 'pillow', 'écouteurs': 'earbuds',
};

const ONES = ['', 'kelen', 'fila', 'saba', 'naani', 'duuru', 'wɔɔrɔ', 'wolonwula', 'segin', 'kɔnɔntɔn'];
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
const UNITS = { kg: 'kilo', kilos: 'kilo', kilo: 'kilo', l: 'litiri', litres: 'litiri', litre: 'litiri', g: 'garamu', cm: 'santimɛtɛrɛ', m: 'mɛtɛrɛ' };
/** « Riz 25 kg » → « Riz kilo mugan ni duuru »: what a Bambara voice must read. */
export const spoken = (text) => String(text || '')
  .replace(/\((démo|orthographe|formulation)[^)]*\)/gi, '')
  .replace(/(\d+)\s*(kilos?|kg|litres?|cm|l|g|m)\b/gi, (_, n, u) => `${UNITS[u.toLowerCase()]} ${bmNumber(n)}`)
  .replace(/\d+/g, (n) => (n.length > 6 ? bmDigits(n) : bmNumber(n)))
  .replace(/\s+/g, ' ').trim();

// A phone number is said two by two: 76 12 → « bi wolonwula ni wɔɔrɔ, tan ni fila ».
export const bmDigits = (s) => (String(s).match(/..?/g) || [])
  .map((d) => (d[0] === '0' ? [...d].map((x) => bmNumber(+x)).join(' ') : bmNumber(+d))).join(', ');
