// Ears and voice of the assistant.
//
// Listening   1. our server (Bambara recognition) when it is configured
//             2. the phone browser's own recognition (French; single words)
//             3. nothing → the screen's pictures and buttons still work
// Speaking    1. Issa's recordings  2. server Bambara voice  3. AI sample
//             4. the phone's own French voice reading Bambara
// Prices, numbers and phone numbers are put together from recorded words when
// voice-prompts/words.json exists (training/voice): a real voice there too.
//
// `onLevel(0…1, shape)` follows the sound in real time; the drum and the lips
// draw it. shape: -1 rounded mouth (o, u) … 1 wide mouth (i, e).
import { spoken } from './phrases.js';
import { utteranceFor, hear, saysOwo, norm, stockState } from './dialogue.js';

const BASE = import.meta.env?.BASE_URL || '/';
const API = import.meta.env?.VITE_API_BASE || '';
const LISTEN_MS = 12000; const SILENCE_MS = 1100; const NO_SPEECH_MS = 7000;
const recognition = () => window.SpeechRecognition || window.webkitSpeechRecognition;
const isNative = () => Boolean(window.Capacitor?.isNativePlatform?.());

// The phone's French voice says Bambara letters it knows.
export const sayable = (t) => String(t || '').replace(/ɛ/g, 'è').replace(/Ɛ/g, 'È').replace(/ɔ/g, 'o').replace(/Ɔ/g, 'O').replace(/ɲ/gi, 'gn').replace(/ŋ/gi, 'ng');

export function createSpeech({ api, apiForm, getToken, onLevel = () => {}, onHeard = () => {} }) {
  let services = { listen: false, speak: false, understand: false };
  let stopCurrent = null; let ctx = null;
  const missing = new Set(); // recordings that do not exist: ask only once
  const clips = new Map(); // server audio already fetched

  const audioContext = () => {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  };

  /** Resolves when `run` finishes or stop() is called; always cleans up. */
  function interruptible(run) {
    stopCurrent?.();
    return new Promise((resolve) => {
      let cleanup = () => {};
      const done = (v) => {
        if (stopCurrent !== stop) return;
        stopCurrent = null; cleanup(); onLevel(0); resolve(v);
      };
      const stop = () => done(undefined);
      stopCurrent = stop;
      cleanup = run(done) || cleanup;
    });
  }
  // No access to the phone's voice output level: a speech-like rhythm.
  function speakingLevel() {
    const t0 = performance.now();
    const id = setInterval(() => {
      const t = (performance.now() - t0) / 1000;
      onLevel(0.9 * Math.abs(Math.sin(t * 7.3)) * (0.55 + 0.45 * Math.sin(t * 2.3 + 1)), Math.sin(t * 5.1));
    }, 60);
    return () => clearInterval(id);
  }

  /** Lips from the clip itself: loudness opens them, tone shapes them. */
  function clipLevel(a) {
    // A sleeping audio engine would swallow the sound: only tap a running one.
    if (ctx?.state !== 'running') return speakingLevel();
    const source = ctx.createMediaElementSource(a); const meter = ctx.createAnalyser(); meter.fftSize = 1024; meter.smoothingTimeConstant = 0.5;
    source.connect(meter); meter.connect(ctx.destination);
    const bins = new Uint8Array(meter.frequencyBinCount); const hz = ctx.sampleRate / meter.fftSize;
    const id = setInterval(() => {
      meter.getByteFrequencyData(bins);
      let sum = 0; let weighted = 0; let n = 0;
      for (let i = Math.ceil(150 / hz); i * hz < 3500; i++) { sum += bins[i]; weighted += bins[i] * i * hz; n += 1; }
      const tone = sum ? weighted / sum : 900;
      onLevel(Math.min(1, Math.max(0, sum / n / 95 - 0.12)), Math.max(-1, Math.min(1, (tone - 1150) / 450)));
    }, 45);
    return () => { clearInterval(id); source.disconnect(); meter.disconnect(); };
  }

  const play = (src, rate = 1) => interruptible((done) => {
    const a = new Audio(src); a.playbackRate = rate;
    const quiet = clipLevel(a);
    const t = setTimeout(() => done(false), 25000);
    a.onended = () => done(true); a.onerror = () => done(false);
    a.play().catch((e) => done(e?.name === 'NotAllowedError' ? 'blocked' : false));
    return () => { clearTimeout(t); quiet(); a.onended = a.onerror = null; a.pause(); };
  });

  async function deviceVoice(text, rate = 0.88) {
    const words = sayable(text);
    if (!words.trim()) return true;
    if (isNative()) {
      try {
        const { TextToSpeech } = await import('@capacitor-community/text-to-speech');
        return await interruptible((done) => {
          const quiet = speakingLevel();
          TextToSpeech.speak({ text: words, lang: 'fr-FR', rate, volume: 1 }).then(() => done(true), () => done(false));
          return () => { quiet(); TextToSpeech.stop().catch(() => {}); };
        });
      } catch { return false; }
    }
    if (!('speechSynthesis' in window)) return false;
    return interruptible((done) => {
      const u = new SpeechSynthesisUtterance(words);
      u.lang = 'fr-FR'; u.rate = rate;
      const v = speechSynthesis.getVoices().find((x) => x.lang?.startsWith('fr')); if (v) u.voice = v;
      const quiet = speakingLevel();
      const t = setTimeout(() => done(true), 2500 + (words.length * 110) / rate);
      u.onend = () => done(true);
      u.onerror = (e) => done(e.error === 'not-allowed' ? 'blocked' : false);
      speechSynthesis.speak(u);
      return () => { clearTimeout(t); quiet(); u.onend = u.onerror = null; speechSynthesis.cancel(); };
    });
  }

  // One request per sentence, shared by whoever asks first.
  function serverClip(bm) {
    const text = spoken(bm);
    if (!clips.has(text)) {
      const clip = fetch(`${API}/api/voice/speak`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` }, body: JSON.stringify({ text }),
      }).then((res) => (res.ok ? res.blob() : Promise.reject(new Error(String(res.status))))).then((b) => URL.createObjectURL(b));
      clips.set(text, clip);
      clip.catch(() => clips.delete(text));
    }
    return clips.get(text);
  }
  async function serverVoice(text, rate) {
    if (!services.speak) return false;
    try { return await play(await serverClip(text), rate ? rate / 0.88 : 1); } catch { return false; }
  }

  // --- Recorded words, put together: « a sɔngɔ ye dɔrɔmɛ » + « kɛmɛ » + … ---
  let words = null; // Map: folded words → file
  async function loadWords() {
    try {
      const res = await fetch(`${BASE}voice-prompts/words.json`);
      if (res.ok && /json/.test(res.headers.get('content-type') || '')) words = new Map(Object.entries(await res.json()).map(([w, f]) => [norm(w), f]));
    } catch { /* not recorded yet */ }
  }
  /** Files that say this whole sentence, longest pieces first, or null. */
  function pieces(sentence) {
    const w = norm(sentence).split(/[^a-z0-9]+/).filter(Boolean); const out = [];
    for (let i = 0; i < w.length;) {
      let n = Math.min(8, w.length - i);
      while (n && !words.has(w.slice(i, i + n).join(' '))) n -= 1;
      if (!n) return null;
      out.push(words.get(w.slice(i, i + n).join(' '))); i += n;
    }
    return out.length ? out : null;
  }
  async function recorded(bm, rate) {
    const files = words && pieces(spoken(bm));
    if (!files) return false;
    for (const f of files) { const ok = await play(`${BASE}voice-prompts/${f}`, rate ? rate / 0.88 : 1); if (ok !== true) return ok; }
    return true;
  }

  /** Say one line. `blocked` = the browser wants a tap first. */
  async function say({ bm, audio, rate }) {
    const clip = async (dir) => {
      const src = `${BASE}${dir}/${audio}`;
      if (!audio || missing.has(src)) return false;
      const ok = await play(src, rate ? rate / 0.88 : 1);
      if (ok === false) missing.add(src);
      return ok;
    };
    // « Riz 25 kg. A sɔngɔ ye … »: the name by the computer voice, the price
    // by the recorded one.
    if (words && !audio) {
      const parts = bm.match(/[^.?!]+[.?!]*/g) || [bm];
      if (parts.length > 1 && parts.some((p) => pieces(spoken(p)))) {
        for (const p of parts) { const ok = p.trim() ? await say({ bm: p.trim(), rate }) : true; if (ok !== true) return ok; }
        return true;
      }
    }
    for (const attempt of [() => clip('voice-prompts'), () => recorded(bm, rate), () => serverVoice(bm, rate), () => clip('voice-prompts-sample'), () => deviceVoice(bm, rate)]) {
      const ok = await attempt();
      if (ok !== false) return ok === undefined ? 'stopped' : ok;
    }
    return false;
  }
  /** Fetch the next lines early (only those the computer voice will say). */
  function prepare(lines) {
    if (!services.speak) return;
    for (const { bm, audio } of lines) if ((!audio || missing.has(`${BASE}voice-prompts/${audio}`)) && !(words && pieces(spoken(bm)))) serverClip(bm).catch(() => {});
  }

  /** Short sounds that need no words: your turn · done · trouble. */
  function chime(kind) {
    try {
      const ac = audioContext();
      const notes = { turn: [[523, 0], [784, 0.11]], done: [[523, 0], [659, 0.1], [784, 0.2], [1047, 0.32]], trouble: [[392, 0], [294, 0.16]], drop: [[330, 0], [220, 0.07]] }[kind] || [];
      for (const [hz, at] of notes) {
        const o = ac.createOscillator(); const g = ac.createGain(); const t = ac.currentTime + at;
        o.type = 'triangle'; o.frequency.value = hz;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
        o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.26);
      }
    } catch { /* silent phone */ }
    try { navigator.vibrate?.({ turn: 35, done: [40, 60, 90], trouble: [90, 50, 90], drop: 20 }[kind] || 0); } catch { /* noop */ }
  }

  // Record until the customer stops talking. null = no microphone, '' = silence.
  async function record() {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch { return null; }
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
    const rec = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
    const chunks = []; rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const ac = audioContext(); const source = ac.createMediaStreamSource(stream);
    const meter = ac.createAnalyser(); meter.fftSize = 512; source.connect(meter);
    const buf = new Uint8Array(meter.fftSize);
    let floor = 0.01; let loudAt = 0; const t0 = performance.now(); let finish;
    const heard = await interruptible((done) => {
      finish = () => done(Boolean(loudAt));
      const id = setInterval(() => {
        meter.getByteTimeDomainData(buf);
        const rms = Math.sqrt(buf.reduce((s, v) => s + ((v - 128) / 128) ** 2, 0) / buf.length);
        const now = performance.now();
        if (!loudAt) floor = Math.min(0.05, floor * 0.95 + rms * 0.05); // the market around them
        if (rms > Math.max(0.02, floor * 2.5)) loudAt = now;
        onLevel(Math.min(1, rms * 7));
        if ((loudAt && now - loudAt > SILENCE_MS) || (!loudAt && now - t0 > NO_SPEECH_MS) || now - t0 > LISTEN_MS) finish();
      }, 60);
      rec.start(250);
      finishEarly = finish;
      return () => { clearInterval(id); finishEarly = null; };
    });
    const blob = await new Promise((r) => { rec.onstop = () => r(new Blob(chunks, { type: (type || rec.mimeType || 'audio/webm').split(';')[0] })); if (rec.state === 'inactive') r(null); else rec.stop(); });
    stream.getTracks().forEach((t) => t.stop()); source.disconnect();
    if (heard === undefined) return undefined; // interrupted
    return heard && blob?.size ? blob : '';
  }
  let finishEarly = null;

  function browserListen() {
    const R = recognition();
    if (!R) return Promise.resolve(null);
    return interruptible((done) => {
      const r = new R(); r.lang = 'fr-FR'; r.interimResults = true;
      let text = ''; let bump = 0;
      const id = setInterval(() => { bump *= 0.86; onLevel(bump); }, 60);
      const t = setTimeout(() => r.stop(), LISTEN_MS);
      r.onsoundstart = () => { bump = 0.5; };
      r.onresult = (e) => { text = [...e.results].map((x) => x[0].transcript).join(' ').trim(); bump = 0.9; onHeard(text); };
      r.onerror = (e) => done(['not-allowed', 'service-not-allowed', 'audio-capture'].includes(e.error) ? null : text);
      r.onend = () => done(text);
      try { r.start(); } catch { done(null); }
      finishEarly = () => r.stop();
      return () => { clearInterval(id); clearTimeout(t); finishEarly = null; r.onend = r.onerror = r.onresult = null; try { r.abort(); } catch { /* noop */ } };
    });
  }

  /**
   * One customer turn → { text, hint? } | null (no microphone) | undefined
   * (interrupted). text '' = silence. `onThinking` fires when they finished.
   */
  async function listen(session, { onThinking = () => {}, talk = [], products = [] } = {}) {
    const context = { onThinking, talk, products };
    if (!services.listen || !window.MediaRecorder) {
      const text = await browserListen();
      if (text === null || text === undefined) return text;
      return text ? interpret({ bm: text }, session, context) : { text: '' };
    }
    const blob = await record();
    if (blob === null || blob === undefined) return blob;
    if (!blob) return { text: '' };
    onThinking();
    try {
      const body = new FormData(); body.append('audio', blob, 'turn');
      const said = await apiForm('/api/voice/listen', { body });
      onHeard(said.bm || said.fr || '');
      if (!said.bm && !said.fr) return { text: '' };
      return interpret(said, session, context);
    } catch { return { text: '', trouble: true }; }
  }

  // The local rules know the assistant's own words; the AI reads the rest.
  async function interpret({ bm, fr }, session, { onThinking, talk, products }) {
    const raw = bm || fr;
    const t = norm(raw);
    const names = new Set(products.flatMap((p) => norm(p.name).split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !/^\d+$/.test(w))));
    const own = () => ({ text: hear(raw, session, names), hint: fr ? { fr } : undefined });
    const strict = ['summary', 'cancelOrderAsk'].includes(session.step);
    if ((strict && saysOwo(t)) || /^(ban|ayi|owo|awo|san|mogo|segin)$/.test(t) || !services.understand) {
      return own();
    }
    onThinking();
    try {
      const name = (x) => String(x.name).slice(0, 120);
      const options = (session.step === 'variant' ? [] : session.step === 'results' ? session.results : session.basket).slice(0, 10).map(name);
      // What the assistant may talk about: only what is really on sale.
      const about = [session.product, session.suggestion?.product, ...session.results, ...products].filter(Boolean);
      const facts = [...new Map(about.map((p) => [p.id, p])).values()].slice(0, 20)
        .map((p) => ({ name: name(p), about: String(p.description || '').replace(/\s+/g, ' ').slice(0, 200), inStock: stockState(p) !== 'out' }));
      const u = await api('/api/voice/understand', { method: 'POST', body: { text: raw, french: fr || undefined, step: session.step, options, facts, talk } });
      if (u.intent === 'question' && u.reply) return { text: raw, reply: u.reply };
      return { text: utteranceFor(u, session) || raw, hint: { fr: u.query || fr, en: u.queryEn } };
    } catch { return own(); }
  }

  return {
    say, listen, chime, prepare,
    stop() { stopCurrent?.(); },
    /** The customer tapped while talking: take what was said so far. */
    finishTurn() { finishEarly?.(); },
    unlock() { try { audioContext(); } catch { /* noop */ } },
    canHear: () => services.listen || Boolean(recognition()),
    async connect() { loadWords(); try { services = await api('/api/voice/status'); } catch { /* keep phone services */ } },
  };
}
