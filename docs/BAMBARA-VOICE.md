# Yobou Bambara-first voice assistant
Updated 2026-12-22 v2 (Issa: refine conversational — first minutes AI reads
what is present on the platform, then customer talks; simulate scenarios).

## Conversational flow / scenario trees
1. Entry tour (once): greeting → "what is present today" → categories present
   → up to 5 real products + prices in dɔrɔmɛ (demo labelled if catalogue
   empty) → advertise/COD → spoken examples ("n bɛ malo ɲini…") → what-seek.
   Greeting/advertise no longer repeat on every search (v1 bug).
2. Seek intents: product (Bambara/French synonyms malo=riz, sukaro=sucre,
   tulu=huile, fini=tissu, sabara=chaussures, telefɔni…), help/examples,
   delivery/COD question, human (mɔgɔ), cancel (ban).
3. Results: choose by number/name/ɔwɔ; price question (sɔngɔ/joli) re-reads
   prices; too-expensive (gelen/cher) → honest no-discount line + cheapest
   first; autre/fɛn wɛrɛ → seek again; not-found → alternatives present.
4. Quantity (Bambara compounds tan ni kelen, mugan ni fila, bi saba; French),
   phone (Mali 8 digits, +223 stripped, digit-word parsing, read-back),
   quartier, summary with spoken change (hakɛ/nimɔrɔ/karche/fɛn wɛrɛ),
   explicit ɔwɔ confirm, COD, received/cancelled/human/thanks.
5. Error recovery: misses capped — 2nd miss help examples, 3rd miss stops to
   tap/text (v1 looped forever). norm() now folds ɛ/ɔ/ɲ (v1 bug: ɔwɔ/mɔgɔ
   never matched). TTS slower (0.88) loud; progress bar; example chips.

## Translation confidence
High: ɔwɔ/ayi/hakɛto/i ni ce/i bisimila/numbers/sugu/wari/malo/sukaro/tulu.
Medium: Issa phrases + greeting/seek/found/price/how-many/phone/quartier/COD.
Low — Issa must correct/record: presentIntro, presentDemo, examples,
notFound, tooExpensive, cheaper, qtyAgain, phoneShort, changeWhat, help,
advertise, choose, searching, phoneCheck, delivery, confirm, cancelled, human.
Full strings: APP_shopper_and_buyer/src/pages/voice/phrases.js (31 prompts).

## Audio / ASR limits
Free AI sample MP3s at build (French TTS reading Bambara, labelled).
MMS-TTS bam CC-BY-NC-4.0 not shipped commercially. Issa recordings in
public/voice-prompts/ take priority. Mic ASR still fr-FR: Bambara keywords
matched via folding/garbles, free Bambara speech not yet understood.

## Training next
1. Issa records/corrects 31 prompts clean, especially low-confidence.
2. ASR bake-off MALIBA-AI vs RobotsMali vs MMS, 50–100 Yobou utterances.
3. Consented dataset → LoRA fine-tune free Colab/Kaggle; Piper TTS from Issa.
4. Then Pulaar/Songhai. Honest resume claim only after measured results.

## v3 conversational dialogue (2026-12-22, PR after #43)
Pure testable engine: APP_shopper_and_buyer/src/pages/voice/dialogue.js +
dialogue.test.js (15 simulated-customer scenarios, `npm run test:unit`).
Spoken Bambara by default; French/English only small insertions (cash,
quartier/product names) and on screen. Every phrase carries
confidence: high|medium|low in phrases.js (45 prompts; 14 new v3 lines all
LOW — Issa correct/record: ack, repeatSlow, wait, smalltalk, whoAmI,
boundary, outOfStock, deliveryWhen, payOnly, corrected, readBackIntro,
confirmStrict, demoDone, cartNext).
- Turn-taking: short ack, wait (« makɔnɔ »), repeat slower (« segin dɔɔnin
  dɔɔnin », replays last prompt at 0.68 rate), skip-tour barge-in button,
  silence != wrong answer.
- Either/or clarification: vague « nin » with 2+ results asks
  « X walima Y? » (v2 silently picked the first); first miss = targeted
  either/or, 2nd = examples, 3rd = tap/human (stuck), never loops.
- Session memory: last product/qty/query; « tuguni » same again,
  « faran kelen » add one, qty in same breath (« malo fila ») skips qty step.
- Corrections any step, value inline: hakɛ/nimɔrɔ/karche/product; corrected
  slot returns to full read-back before confirmation.
- Greetings/smalltalk bounded; assistant says it is not a person (whoAmI);
  off-topic politely redirected to the market.
- Haggling honest: no discount invented, price restated, cheaper
  alternative either/or. Stock: out-of-stock never sold, alternatives
  offered; unknown stock never claimed as in-stock.
- Delivery/COD/returns any step: fee/time « à confirmer » (never invented),
  COD cash only (mobile money/card paused), returns -> human.
- Confirmation: full read-back (qty, product, unit price, total, phone,
  quartier, delivery à confirmer, COD) then ONLY explicit spoken « ɔwɔ »
  confirms — French « oui/je confirme » by voice does NOT order (tap button
  remains explicit). « ayi » at summary asks change-or-cancel.
- Human « mɔgɔ » / cancel « ban » any step; « aide » is help, not human.

## Self-criticism — how human-like is this really?
Not very, yet. The dialogue *logic* is conversational, but fr-FR ASR does
not understand free Bambara speech: it only matches folded keywords/garbles
(ɔwɔ->awo/avoue, mɔgɔ->mogo), so natural sentences, tone, and words outside
the synonym list will miss. Spoken output is French TTS reading Bambara
(approximate pronunciation) until Issa's recordings; dynamic product names
are read as written (French names sound French). No barge-in while speaking
(browser TTS/ASR cannot overlap reliably here) — only a skip button.
Real human-like needs: Issa correcting/recording the 45 prompts, a Bambara
ASR bake-off + fine-tune, and snippet/Piper TTS (TRAINING-PREPARATION.md).
Until then this is a safe constrained conversation, labelled as such.

Audit fixes in v3: spoken « done » no longer falsely claims order received
(demo labelled demo, real product finishes in cart); ASR transcript rebuilt
per event (v2 duplicated finals); TTS/audio timeouts cancel/pause so speech
never overlaps the mic turn; qty/phone/quartier misses cap to stuck/human;
tap corrections return to read-back; tap-confirm guarded by
product+phone+quartier. Literate users: « Couper la voix » toggle, typing,
tap choices and photo search (/search/photo) — voice is for non-readers/
non-writers/gadget-struggling users first.

## v4 corrected concept (Issa, 2026-12-22 evening)
Issa corrected the concept: not a tour script, a real conversation between
AI and human, embedded from launch (floating 🎤 Bambara on every customer
page + /assistant-vocal, greeting attempted on open, one tap if autoplay
blocked). AI is grounded/trained on Yobou: live catalogue/products via API
+ Yobou rules (COD only, delivery à confirmer, returns -> human); it
listens and answers inquiries once the human is connected to the customer
platform. If not connected (no account or guest), it guides them to
connect (« don » -> /login) or open an account (« compte kura » ->
/register); password typed on screen, never spoken. Shopping inquiries
are gated until connected.
Opening exactly as Issa gave it (spelling preserved, TO CONFIRM):
AI: « Asalameliekum. I bissimillah Yobou Sugu Kan. »
Human may answer: waleikum Salam / Ça va / Salut / ini Yan tuma /
ani Sogoma / Ani kile / Ani wula / Ani shu (time greetings).
AI: « ABAA, I bee mungninina? » (variant « imago be Djuman Dela »).
Then wellbeing answer -> connected: catalogue presentation + inquiries;
not connected: account guidance. Direct inquiry without greeting is
answered if connected, guided to account if not — no forced script.
Remaining scenarios (seek/results/price/haggle/qty/phone/quartier/
read-back/ɔwɔ/cancel/human) keep the interactive conversational design.
54 prompts now; v4 account/connected lines LOW confidence, Issa
greeting/wellbeing medium (his wording, spelling to confirm/record).
Honest limits unchanged: fr-FR ASR keyword/garble matching, French TTS
reading Bambara sample, catalogue empty/demo, no invented price/stock/
delivery, explicit ɔwɔ only. Not yet a trained Bambara LLM/ASR.

## v5 — it acts, asks and answers (2026-12-30)
Files: `dialogue.js` (decides), `speech.js` (hears and speaks), `shop.js` (real basket and orders),
`useVoiceShop.js` (runs it), `VoiceScreen.jsx` + `components/kan` (what you see, see DESIGN-KAN.md).
- **Acts**: add, change, remove, read the basket, send the order, cancel it. No account: a silent guest
  session, phone and place are enough. This replaces the v4 rule "must be connected".
- **Order**: only « ɔwɔ » as the whole answer (or the green button) at the read-back. "oui" is not enough. If a price
  changed since the read-back, it reads the basket again. A lost connection never creates two orders.
- **Cancel** (« ban »): before the order, undoes what the voice added; after it, asks once more, then cancels.
- **Asks first**: the product bought last time, what goes with a product (`TOGETHER` in dialogue.js), an idea after a silence.
  At most three proposals, none after a « ayi ».
- **Answers free questions** in Bambara (needs ANTHROPIC_API_KEY). An answer containing an amount is thrown away:
  prices come only from the database.
- **Services**: `DJELIA_API_KEY` is the short way; see BAMBARA-MODEL.md.
- City is sent as Bamako for voice orders until the launch cities are decided.
- The 17 new lines (audio 53 and up, plus the proposals in `promptEffects`) are drafts: Issa corrects them.

## v8 — for real people (2026-12-30)
- **Final read-back in three short questions**: the goods and total → the place and phone → cash on delivery, "send it?".
  Only « ɔwɔ » at the last one orders, and only when she said it to the end.
- **Corrections in one breath**: « ayi, saba » · « fila tɛ, saba don » · « n ko tulu, sukaro tɛ » (wrong product out, right one searched).
- **Not understood**: she takes the blame and asks more simply → proposes the pictures → proposes a person. Nearly understood: « sabara wa? ».
- **Hearing** (`vad.js`): follows the noise of the place, waits longer for slow speakers and for phone and place, and on Android the
  customer can talk over her. After two false alarms she stops listening while she talks. iPhones: touch her to cut.
- **Passwords**: never listened to, kept or sent to the AI; she says to type it.
- **Memory** (`memory.js`): two hours, on the phone; prices always come from today's catalogue.

### Test with ten people
Open `…/assistant-vocal/?test` on the phone. It checks sound and microphone, gives ten tasks, writes a diary, and makes one file per person.
Nothing is ordered. No phone number or password is written; voices are kept only if the person agrees.
`node training/brain/learn.mjs <folder>` → scoreboard and `to-label.csv`; a Bambara speaker fills « really_said » and « wanted »;
`learn.mjs <folder> --learn`, then `train.mjs`, then `school.mjs --real`. Every fifth person is kept for the exam, never for learning.

## Giving a voice: `/accent.html`
One page and one file for both jobs. **Words** (36 × 3) and **Customer** (41 situations, said their own way) teach listening;
**Seller** (the lines, numbers and pieces) makes the app speak with that voice; **Test** finds a word among the person's own recordings,
on the phone, without a server (`wordear.js`). `python training/voice/install.py <file>.zip` sorts everything: a man's voice goes to
`public/voice-prompts-man`, a woman's to `public/voice-prompts`, listening clips to `training/bambara/recordings` (never in git).
One person teaches one voice: with computer voices the word ear found 72 of 72 words of the voice it knew and 10–19 of 72 of another.
Two people at least are needed to train and check a Bambara listening model, many more for all accents.

## Kan makes her own sentences
- `training/voice/ways.json`: several ways to say the same thing (drafts, or taught by a person).
- `improvise.js`: she never says the same one twice in a row, and learns on the phone which ones customers follow.
  Prices, totals, the last question, payment and passwords are never improvised.
- `training/brain/imagine.mjs <Bambara text>`: crosses taught sentences into new ones and keeps those whose words are heard side by side
  in real Bambara (Bayelemabaga, CC-BY-SA 4.0, used only to measure, not shipped). They wait in `imagined.json`.
- `accent.html` → Improvise: a speaker says the good ones, presses Wrong on the others, and adds their own.
  `install.py` puts approved ones in the app and the refused word groups are not tried again.
- Free answers (server, `understand`) imitate the same sentences; they need `ANTHROPIC_API_KEY` and `DJELIA_API_KEY`.
- A cloned voice that can say ANY sentence needs about 30–60 minutes of one person and a GPU. Until then she speaks with recorded sentences and pieces.
