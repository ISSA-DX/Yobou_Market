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

Filming: same place, clothes, light and distance for every clip; face in the middle; square 480×480; H.264 + AAC; about 300 KB per
sentence. Start and end each clip with the mouth closed. Film the 20 most used sentences first.
People with "data saver" on keep the drawn seller, and so does everyone if a file is missing.

Rules: written contract with the person (what for, how long, how to stop). Never a celebrity, never someone's photo without
their agreement. The assistant keeps saying it is not a person (« Ne ye Yobou ka dɛmɛnan ye, mɔgɔ tɛ »).

**Live avatar service (later, optional).** A service can move a realistic face to any audio in real time, for about $0.01 to $0.50 a
minute depending on the provider (checked 2026-12-30). It needs a steady video connection for the whole conversation, which costs the
customer data. Not built.
