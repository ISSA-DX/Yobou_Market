# Bambara speech: what exists, what we use, how we train ours
Checked 2026-12-30.

## Short way (use this first)
Djelia (https://docs.djelia.cloud) sells a Bambara API: speech → text, text → speech, translation
Bambara/French/English. Create a key, set `DJELIA_API_KEY` on the API server, done. Its site lists
$0.07 per minute of listening, $0.06 per 1,000 characters spoken, $0.05 per 1,000 translated.
Its recognition ranked first of 37 in the February 2026 benchmark below. Before launch: confirm
commercial terms, that recordings are not kept, and test with `training/bambara/evaluate.py`.

## The state of the art
Benchmark of 37 systems, formal speech, no French mixed in (https://arxiv.org/html/2602.09785v1):

| Model | Words wrong | Letters wrong | Licence |
|---|---|---|---|
| djelia/asr-v2 | 47.5 % | 13.6 % | paid API |
| RobotsMali/soloba-ctc-0.6b-v3 | 46.8 % | 16.0 % | CC-BY-4.0 |
| Meta MMS-1b-all | 61.1 % | 14.7 % | non-commercial |
| Meta Omnilingual ASR 7B | 62.6 % | 15.1 % | Apache-2.0 |
| OpenAI Whisper large-v3 | 121 % | 75 % | — |

- **Meta**: Omnilingual ASR is free for business and can be fine-tuned. Its Bambara voice (`mms-tts-bam`)
  is CC-BY-NC: not for a shop, and neither is anything fine-tuned from it.
- **Google**: Google Translate and the SMOL text set include Bambara. The parts of the Cloud speech
  language list we could read have no Bambara. The WAXAL speech corpus paper and its Hugging Face list do not
  include Bambara. A set called `djelia/bambara-tts-waxal` (16 h, 8 voices) exists; ask Djelia for its licence.
- **RobotsMali (Bamako)**: 423 h of segmented speech, about 159 h human-corrected
  (`RobotsMali/afvoices`, CC-BY-4.0). This is the data that matters most.

No model is perfect today: about one word in two is wrong in that test. The app is built for this:
short questions, limited answers, everything read back, and only « ɔwɔ » places an order.

## Our own model
Start from **soloba-ctc-0.6b-v3**: lowest word error among the open models, licence allows business use.
Keep Omnilingual ASR as the challenger. What nobody has is *market* speech, and that is what we record.

1. Correct `training/bambara/sentences.csv` (53 sentences).
2. Record 30+ people (women, men, young, old, several regions), each reading it once, on ordinary phones, partly in a real
   market. Written consent: what it is for, that it trains a model, how to withdraw. Files: `recordings/<person>/<id>.m4a`.
3. `python prepare.py recordings out` — makes train/test sets; test voices are never trained on.
4. Fine-tune with NVIDIA NeMo on a rented GPU (24 GB), mixing afvoices human-corrected with ours:
   ```
   python examples/asr/speech_to_text_finetune.py \
     --config-path=conf/asr_finetune --config-name=speech_to_text_finetune \
     +init_from_pretrained_model=RobotsMali/soloba-ctc-0.6b-v3 \
     model.train_ds.manifest_filepath=[afvoices_train.jsonl,out/train.jsonl] \
     model.validation_ds.manifest_filepath=out/test.jsonl \
     model.optim.lr=1e-4 trainer.max_epochs=20
   ```
   Not run yet; option names follow NeMo's fine-tuning example and may need adjusting to the installed version.
5. `python evaluate.py out/test.jsonl …` for Djelia, soloba and ours. Go live only if ours wins **and FALSE YES is 0**.
6. `serve.py` puts it online; set `VOICE_ASR_URL`. The app does not change.

**Voice.** Fastest good voice: Issa (or a hired speaker, with a contract) records the 71 fixed phrases in `phrases.js`
into `public/voice-prompts/`. A trained voice needs 5–10 h of one speaker and a base model whose licence allows business use.
Check that licence before starting.
