# Yobou Bambara-first voice assistant
Updated 2026-12-22 (Issa feedback: first sentence Bambara, rest French — fix: ALL spoken prompts Bambara; French only on screen).

## What is spoken now (Bambara only)
Greeting, advertising (riz/bazin/téléphones, paiement à la livraison), what-seek, searching, found + each choice with price in dɔrɔmɛ (Bambara numbers), choose/oui-non, quantity, phone + digit-by-digit read-back in Bambara numbers, quartier/repère, summary total in dɔrɔmɛ, delivery à confirmer, COD cash, confirm ɔwɔ/ayi, received, cancelled, human, not-understood/repeat, thanks. Sequential loud playback, hands-free listening every step, one start tap if autoplay blocked. Recognition keywords: ɔwɔ/awo (+ASR garbles awou/avoue/owo), ayi, ban (annuler), mɔgɔ (personne), Bambara number words (kelen…tan, mugan) + French fallback. Mic ASR still fr-FR — Bambara input not yet understood reliably.

## Translation table + confidence
Sources: Issa live phrases 2026-12-22 (meaning kept, spelling normalised ɛ/ɔ/ɲ); Bamadaba/An ka taa/Peace Corps patterns (toobi.africa, omniglot) via DRAFT-TRANSLATIONS.md research. High: ɔwɔ, ayi, hakɛto, i ni ce, i bisimila, numbers 1–10/tan/mugan, sugu, wari. Medium: greeting, what-seek (i bɛ mun ɲini), found (n ye nin sɔrɔ), price/total (a sɔngɔ ye dɔrɔmɛ … ye, Issa), how-many (i bɛ joli fɛ), phone (Issa), quartier (Issa), COD (Issa), not-understood (hakɛto, n m'a faamu…), received (komandi sɔrɔla, Issa), thanks (k'an bɛn). Low — Issa must correct: advertise sentence, choose sentence, searching, phone-check sentence, delivery-fee sentence, confirm sentence (i sɔnna wa?…), cancelled, human. Full strings: APP_shopper_and_buyer/src/pages/voice/phrases.js.

## Audio
Free AI sample MP3s generated at build for every prompt (French TTS voice reading Bambara text — pronunciation approximate, labelled in app). Meta MMS-TTS bam checked 2026-12-22: CC-BY-NC-4.0 non-commercial, NOT shipped commercially; usable only for non-commercial sample evaluation. Issa clean recordings in public/voice-prompts/<same filenames> take priority automatically.

## Training next steps
1. Issa records/corrects all 21 prompts clean (one file each, names in phrases.js), especially low-confidence lines + phrase 18 confirm.
2. Bake-off Bambara ASR (MALIBA-AI vs RobotsMali soloni vs MMS bam) on 50–100 Yobou shopping utterances; slot accuracy gate ≥90%.
3. Collect consented Yobou-domain Bambara utterances (products/quantities/phone/quartiers, multi-speaker), fine-tune LoRA Whisper/MMS free Colab/Kaggle; catalogue-constrained decoding.
4. TTS: recorded prompts first; Piper voice from Issa 1–3h clean audio (written consent, GPL check) or licensed Bambara TTS; never ship CC-BY-NC MMS in commercial build.
5. Then Pulaar, Songhai per MALI-LANGUAGES-TRAINING-PLAN.md. Honest resume claim only after measured results.
