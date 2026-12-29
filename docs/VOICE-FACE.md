# The person on the drum
Two versions of the same component (`src/components/kan/KanFace.jsx`).

**Drawn seller (default).** An invented character. Lips follow the sound of the voice, eyes blink, head tilts to listen.
Weighs nothing, works offline and on slow phones.

**Filmed real person.** Appears by itself when `APP_shopper_and_buyer/public/voice-face/manifest.json` exists:
```json
{ "name": "Awa", "idle": "idle.mp4", "talk": "talk.mp4", "sentences": ["44_greeting_issa", "02_what_seek"] }
```
- `idle.mp4` — 6–8 s, silent, looking at the camera, blinking, mouth closed.
- `talk.mp4` — 6–8 s, silent, mouth moving as if chatting. Shown while the computer voice says prices and product names;
  lips do not match exactly there.
- one file per sentence, named like its audio in `phrases.js` (`44_greeting_issa.mp3` → `44_greeting_issa.mp4`), **with sound**.
  These are perfectly real: the person's own lips and own Bambara.

Filming every sentence for real: same place, clothes, light and distance for every clip; face in the middle; square 480×480; H.264 + AAC; about 300 KB per
sentence. Start and end each clip with the mouth closed. Film the 20 most used sentences first.
People with "data saver" on keep the drawn seller, and so does everyone if a file is missing.

Rules: written contract with the person (what for, how long, how to stop). Never a celebrity, never someone's photo without
their agreement. The assistant keeps saying it is not a person (« Ne ye Yobou ka dɛmɛnan ye, mɔgɔ tɛ »).

## Short way: film once, MuseTalk does the rest
`training/face/Yobou_face.ipynb` (open it in Google Colab, choose a T4 GPU, press the steps in order) turns **one silent
30-second film** and the Bambara voice (Djelia or our own recordings) into all the clips. It checks the film first and says what to redo.

**Filming (phone is enough)**
1. Phone upright on something fixed, at eye height, one arm away. Never held by hand.
2. Window or lamp in front of the person, nothing bright behind. Plain wall. Quiet clothes, no logo, nothing covering the face.
3. The person looks at the camera, relaxed, a light smile, **mouth closed, says nothing**, for 30 seconds. Blinking and breathing are good.
4. Film three times and keep the best.

**Voice, if the same person records it:** quiet room, phone 20 cm from the mouth, one sound file per sentence, named as `audio` in
`phrases.js` (`44_greeting_issa.m4a`). The 20 to start with are `MOST_USED` in `training/face/make_face.py`.

**Written agreement** must say: full name; that a computer will make their face say sentences they did not say on camera; only
for Yobou's assistant; which countries and how long; how much they are paid; that Yobou removes the clips when asked. Have a lawyer read it.

**Rights to check before launch**
- MuseTalk's README allows commercial use of its model, but its NOTICE file asks businesses to contact the owners of the HDTF training
  data. Its authors have an open question about this (issue 431). Write to them, or use the clips for tests only until it is clear.
- Our script does not use the three helper models of the original (DWPose, S3FD, face parsing). The last was trained on data
  for non-commercial research.
- Tell customers it is a computer-made assistant. It already says so when asked.

Tested here with stand-in models: finding the face, cropping, mouth placement, sound, loops and the app showing the clips. **Not yet
run with the real models or a real person, and never with Bambara.** Step 4 makes one sentence so that you can judge the lips first.

**Live avatar service (later, optional).** A service can move a realistic face to any audio in real time, for about $0.01 to $0.50 a
minute depending on the provider (checked 2026-12-30). It needs a steady video connection for the whole conversation, which costs the
customer data. Not built.
