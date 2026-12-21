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
