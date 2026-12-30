// When is somebody talking? Pure functions (tested without a microphone).
// `rms` = loudness 0…1 of the voice band, about every 60 ms.
const sorted = (a) => [...a].sort((x, y) => x - y);
const at = (a, q) => sorted(a)[Math.floor((a.length - 1) * q)] ?? 0;

/** How long a silence ends the turn. Slow speakers are given time: the pauses
 *  they make inside a sentence are measured and the limit follows them. */
export const patienceFor = (step, learned = 0, slow = 0) => {
  const base = ['phone', 'quartier'].includes(step) ? 2000 : step === 'seek' ? 1400 : 1100;
  return Math.min(3000, Math.max(base, learned * 1.5) + (slow > 1 ? 500 : 0));
};

/**
 * @param floor    background of the last turn (0 = not known)
 * @param patience ms of silence that end the turn
 * push(rms, now) → 'wait' | 'talk' | 'end' | 'silence'
 */
export function createVad({ floor = 0, patience = 1100, noSpeech = 7000, longest = 15000, talking = false } = {}) {
  const recent = floor ? Array(12).fill(floor) : [];
  let t0 = null; let loudAt = talking ? -1 : 0; let run = 0; let started = talking; let pause = 0;
  return {
    push(rms, now) {
      t0 ??= now; if (loudAt === -1) loudAt = now;
      recent.push(rms); if (recent.length > 60) recent.shift();
      // The quiet moments of the last seconds are the market around them;
      // speech always has some, a generator or a radio does not.
      const back = Math.min(0.06, at(recent, 0.2));
      const loud = recent.length > 3 && rms > Math.max(0.014, back * 2.2);
      run = loud ? run + 1 : 0;
      if (run >= 2) { // one click or a door is not a word
        if (started && now - loudAt > 250) pause = Math.max(pause, now - loudAt);
        loudAt = now; started = true;
      }
      if (now - t0 > longest) return started ? 'end' : 'silence';
      if (!started) return now - t0 > noSpeech ? 'silence' : 'wait';
      return now - loudAt > patience ? 'end' : 'talk';
    },
    get floor() { return Math.min(0.06, at(recent, 0.2)); },
    get pause() { return pause; },
    get started() { return started; },
  };
}

/** The customer talks while Kan talks. The phone removes most of her own voice
 *  from the microphone; what is left is measured first, and only something
 *  clearly louder, for a third of a second, cuts her. */
export function createInterrupt(echo = 0) {
  const heard = echo ? Array(20).fill(echo) : []; let run = 0; let n = 0;
  return {
    push(rms) {
      n += 1;
      const limit = Math.max(0.035, at(heard, 0.9) * 2.2);
      const loud = heard.length >= 10 && n > 3 && rms > limit;
      run = loud ? run + 1 : Math.max(0, run - 2);
      if (!loud) { heard.push(rms); if (heard.length > 80) heard.shift(); }
      return run >= 5 ? 'cut' : run === 1 ? 'maybe' : run ? 'more' : 'no';
    },
    get echo() { return at(heard, 0.9); },
  };
}
