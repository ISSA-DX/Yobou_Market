# KAN — the voice assistant in the Yobou design system
2026-12-30. "Kan" is Bambara for voice / language (name proposed by Claude; Issa confirms).

**Idea.** One living drum stands for the voice everywhere in the customer app. Someone who
cannot read always knows whose turn it is and what is happening, from movement, colour and sound.

| State | Movement | Colour | Sound / touch |
|---|---|---|---|
| idle | breathes | gold | touch to start |
| listening | waves travel **inward**, bars follow the customer's voice | green | two rising notes + short buzz = "your turn" |
| thinking | the woven ring turns | gold | — |
| speaking | waves travel **outward** | gold | the voice |
| acting | a gold thread runs round | gold | soft drop when something enters the basket |
| success | green check, one burst | green | rising melody |
| trouble | small shake | orange | two falling notes |

The outer ring has five parts that light up on the way to the order: product, basket, phone, place, ordered.

**Face.** On the voice screen a drawn market seller appears on the drum skin (`face`, KanFace.jsx). She is the only face of the assistant (Issa, 2026-12-30).
She looks up when thinking, raises her brows when listening, smiles when it is done.

**Pieces**
- `src/components/kan/KanVoice.jsx` — `state`, `size` (`hero`, `stage`, `mini`), `progress`, `onClick`, `ref.setLevel(0…1)`.
- `src/styles/kan.css` — tokens (`--kan-*`, taken from the app palette) and the voice screen's
  parts: `.kan-world`, `.kan-card`, `.kan-key` (`is-yes`, `is-no`, `is-gold`), `.kan-panel`, `.kan-dock`, `.kan-entry`.
- `src/pages/voice/VoiceScreen.jsx` — how they combine.

**Rules**
1. Photo or icon first, one Bambara word second, French caption last.
2. The product being spoken about lifts and glows; the others dim.
3. Yes is green + check on the right; no is outlined red + cross on the left. Never colour alone.
4. Touch targets are at least 48 px; answers are 64 px.
5. Basket, person (mɔgɔ) and cancel (ban) stay at the bottom at every step.
6. Touching the drum interrupts the voice; touching it again ends your turn.
7. Everything works by touch without a microphone, and with reduced motion.
8. Indigo is the voice world; the normal shop stays ivory. The mini drum is the only voice mark there.
