// Ears and voice of the assistant.
//
// Listening   1. our server (Bambara recognition) when it is configured
//             2. the phone browser's own recognition (French; single words)
//             3. nothing → the screen's pictures and buttons still work
// Speaking    1. a real woman's recordings (voice-prompts)  2. server Bambara
//             voice  3. Kan's stand-in voice, shipped with the app
//             (voice-prompts-sample)  4. the phone's own French voice
// Prices, numbers and phone numbers are put together from recorded words when
// words.json lists them (training/voice).
//
// `onLevel(0…1, shape)` follows the sound in real time; the drum and the lips
// draw it. shape: -1 rounded mouth (o, u) … 1 wide mouth (i, e).
import { spoken } from './phrases.js';
import { createVad, createInterrupt, patienceFor } from './vad.js';
import { utteranceFor, hear, saysOwo, SECRET, correction, norm, stockState } from './dialogue.js';

const BASE = import.meta.env?.BASE_URL || '/';
const API = import.meta.env?.VITE_API_BASE || '';
const LISTEN_MS = 12000;
const recognition = () => window.SpeechRecognition || window.webkitSpeechRecognition;
const isNative = () => Boolean(window.Capacitor?.isNativePlatform?.());

// The phone's French voice says Bambara letters it knows.
export const sayable = (t) => String(t || '').replace(/ɛ/g, 'è').replace(/Ɛ/g, 'È').replace(/ɔ/g, 'o').replace(/Ɔ/g, 'O').replace(/ɲ/gi, 'gn').replace(/ŋ/gi, 'ng');

export function createSpeech({ api, apiForm, getToken, onLevel = () => {}, onHeard = () => {}, onSound = () => {}, fileUrl = (path) => `${BASE}${path}`, wordLists = null, voice = 'woman' }) {
  let services = { listen: false, speak: false, understand: false };
  let stopCurrent = null; let ctx = null;
  // Two sellers, each with real recordings and a stand-in computer voice.
  const FOLDERS = { woman: ['voice-prompts', 'voice-prompts-sample'], man: ['voice-prompts-man', 'voice-prompts-man-sample'] };
  let who = voice; let [REAL, STANDIN] = FOLDERS[who];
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

  // One player for everything: iPhones only let a player speak that was
  // started once by a touch, so unlock() starts this one and we keep it.
  const player = new Audio(); let unlocked = false;
  const SILENCE = 'data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQgAAACAgICAgICAgA==';
  // With the side switch on silent, an iPhone plays « playback » sound only.
  const soundMode = (type) => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* other phones */ } };

  const shapes = new Map(); // clip → [open, shape] every 50 ms
  /** Lips from the clip itself: loudness opens them, tone shapes them. */
  async function lipsOf(src) {
    const d = await audioContext().decodeAudioData(await (await fetch(src)).arrayBuffer());
    const x = d.getChannelData(0); const n = Math.floor(d.sampleRate / 20); const out = [];
    for (let i = 0; i + n <= x.length; i += n) {
      let sum = 0; let turns = 0;
      for (let k = i; k < i + n; k++) { sum += x[k] * x[k]; if (k && x[k] * x[k - 1] < 0) turns += 1; }
      out.push([Math.min(1, Math.sqrt(sum / n) * 5), Math.max(-1, Math.min(1, (turns / n * d.sampleRate / 2 - 900) / 600))]);
    }
    return out;
  }
  // Clips kept in memory: instant, and still there when the network drops.
  const kept = new Map(); // address → blob address
  function keep(src) {
    if (kept.has(src) || !/^(https?:|\/)/.test(src)) return;
    kept.set(src, src);
    fetch(src).then((r) => (r.ok && /audio/.test(r.headers.get('content-type') || '') ? r.blob() : null)).then((b) => { if (b) kept.set(src, URL.createObjectURL(b)); else kept.delete(src); }, () => kept.delete(src));
  }
  /** Second way to make sound, for phones that refuse the first. */
  const playAnother = (src, rate) => interruptible((done) => {
    let node = null; let gone = false; let id;
    (async () => {
      const ac = audioContext(); await ac.resume?.();
      const buffer = await ac.decodeAudioData(await (await fetch(src)).arrayBuffer());
      if (gone) return;
      if (ac.state !== 'running') { done('blocked'); return; }
      node = ac.createBufferSource(); node.buffer = buffer; node.playbackRate.value = rate; node.connect(ac.destination); node.onended = () => done(true); node.start();
      const t0 = ac.currentTime; id = setInterval(() => onLevel(0.5 * Math.abs(Math.sin((ac.currentTime - t0) * 8)), 0), 45);
    })().catch(() => done(false));
    return () => { gone = true; clearInterval(id); if (node) { node.onended = null; try { node.stop(); } catch { /* not started */ } } };
  });
  /** true = heard to the end. onSound tells the screen whether sound works. */
  async function play(file, rate = 1) {
    const src = kept.get(file) || file;
    let ok = await playFirst(src, rate);
    if (ok === 'blocked' || ok === 'stuck') ok = await playAnother(src, rate);
    if (ok === true) onSound(true); else if (ok === 'blocked') onSound(false);
    return ok;
  }
  const playFirst = (src, rate = 1) => interruptible((done) => {
    const a = player; a.src = src; a.playbackRate = rate; soundMode('playback');
    let shape = shapes.get(src);
    if (!shape) lipsOf(src).then((s) => { shape = s; shapes.set(src, s); }, () => {});
    const id = setInterval(() => {
      const [open, wide] = shape?.[Math.floor(a.currentTime * 20)] || [0.5 * Math.abs(Math.sin(a.currentTime * 8)), 0];
      onLevel(a.paused ? 0 : open, wide);
    }, 45);
    const t = setTimeout(() => done(false), 25000);
    // Accepted but nothing moves: some phones do this instead of refusing.
    const still = setTimeout(() => { if (a.readyState >= 2 && a.currentTime === 0) done('stuck'); }, 2500);
    a.onended = () => done(true); a.onerror = () => done(false);
    a.play().catch((e) => done(e?.name === 'NotAllowedError' ? 'blocked' : false));
    return () => { clearTimeout(t); clearTimeout(still); clearInterval(id); a.onended = a.onerror = null; a.pause(); };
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
  const words = Object.fromEntries(Object.values(FOLDERS).flat().map((d) => [d, null])); // folded words → file
  const asMap = (list) => new Map(Object.entries(list).map(([w, f]) => [norm(w), f]));
  if (wordLists) for (const [dir, list] of Object.entries(wordLists)) words[dir] = asMap(list);
  const loadWords = () => Promise.all([REAL, STANDIN].filter((d) => !words[d]).map(async (dir) => {
    try {
      const res = await fetch(fileUrl(`${dir}/words.json`));
      if (res.ok && /json/.test(res.headers.get('content-type') || '')) words[dir] = asMap(await res.json());
    } catch { /* not recorded yet */ }
  }));
  /** Files that say this whole sentence, longest pieces first, or null. */
  function pieces(sentence, dir) {
    if (!words[dir]) return null;
    const w = norm(spoken(sentence)).split(/[^a-z0-9]+/).filter(Boolean); const out = [];
    for (let i = 0; i < w.length;) {
      let n = Math.min(24, w.length - i);
      while (n && !words[dir].has(w.slice(i, i + n).join(' '))) n -= 1;
      if (!n) return null;
      out.push(words[dir].get(w.slice(i, i + n).join(' '))); i += n;
    }
    return out.length ? out : null;
  }
  async function recorded(bm, dir, rate) {
    const files = pieces(bm, dir);
    if (!files) return false;
    for (const f of files) { const ok = await play(fileUrl(`${dir}/${f}`), rate ? rate / 0.88 : 1); if (ok !== true) return ok; }
    return true;
  }

  /** Kan says what she knows and the phone says the rest (a product name).
   *  A phone with no voice skips only the name, not the whole question. */
  async function mixed(bm, rate) {
    const known = words[STANDIN];
    if (!known) return false;
    const raw = spoken(bm).split(/[\s,.?!:]+/).filter(Boolean); const w = raw.map((x) => norm(x).trim());
    const runs = []; let sure = 0;
    for (let i = 0; i < w.length;) {
      let n = Math.min(24, w.length - i);
      while (n && !known.has(w.slice(i, i + n).join(' '))) n -= 1;
      if (n) { runs.push({ file: known.get(w.slice(i, i + n).join(' ')) }); sure += n; i += n; } else {
        if (runs.at(-1)?.name) runs.at(-1).name += ` ${raw[i]}`; else runs.push({ name: raw[i] });
        i += 1;
      }
    }
    if (sure < w.length / 3) return false;
    for (const x of runs) {
      const ok = x.file ? await play(fileUrl(`${STANDIN}/${x.file}`), rate ? rate / 0.88 : 1) : await deviceVoice(x.name, rate);
      if (ok === undefined || ok === 'blocked') return ok;
    }
    return true;
  }

  /** Say one line. `blocked` = the browser wants a tap first. */
  async function say({ bm, audio, rate }) {
    const clip = async (dir) => {
      const src = fileUrl(`${dir}/${audio}`);
      // No list = nobody recorded yet: do not ask for each file in vain.
      if (!audio || !words[dir] || missing.has(src)) return false;
      const ok = await play(src, rate ? rate / 0.88 : 1);
      if (ok === false) missing.add(src);
      return ok;
    };
    // « Riz 25 kg. A sɔngɔ ye … »: the name by the computer voice, the price
    // by the recorded one.
    if (!audio) {
      const parts = bm.match(/[^.?!]+[.?!]*/g) || [bm];
      if (parts.length > 1 && parts.some((p) => pieces(p, REAL) || pieces(p, STANDIN))) {
        for (const p of parts) { const ok = p.trim() ? await say({ bm: p.trim(), rate }) : true; if (ok === 'stopped' || ok === 'blocked') return ok; }
        return true;
      }
    }
    // The server's Bambara voice is a man's: for the woman it comes last.
    const server = () => serverVoice(bm, rate); const standin = [() => clip(STANDIN), () => recorded(bm, STANDIN, rate), () => mixed(bm, rate)];
    for (const attempt of [() => clip(REAL), () => recorded(bm, REAL, rate), ...(who === 'man' ? [server, ...standin] : [...standin, server]), () => deviceVoice(bm, rate)]) {
      const ok = await attempt();
      if (ok !== false) return ok === undefined ? 'stopped' : ok;
    }
    return false;
  }
  /** Fetch the next lines early (only those the computer voice will say). */
  function prepare(lines) {
    for (const { audio } of lines) if (audio) keep(fileUrl(`${words[REAL] ? REAL : STANDIN}/${audio}`));
    if (!services.speak || who !== 'man') return;
    for (const { bm, audio } of lines) if ((!audio || missing.has(fileUrl(`${REAL}/${audio}`))) && !pieces(bm, REAL)) serverClip(bm).catch(() => {});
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

  // --- The ear -------------------------------------------------------------
  // On Android it stays open during the conversation, so the customer can cut
  // Kan by talking. iPhones play softly through the ear piece while the
  // microphone is open, so there it opens only for each turn.
  const iphone = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let ear = null; let floor = 0; let echo = 0; let learned = 0; let warm = null; let falseCuts = 0;
  async function openEar() {
    if (ear?.stream.active) return ear;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    const ac = audioContext(); const source = ac.createMediaStreamSource(stream);
    // Only the band of the voice: engines and wind are lower, hiss is higher.
    const low = ac.createBiquadFilter(); low.type = 'highpass'; low.frequency.value = 180;
    const high = ac.createBiquadFilter(); high.type = 'lowpass'; high.frequency.value = 3400;
    const meter = ac.createAnalyser(); meter.fftSize = 1024; source.connect(low).connect(high).connect(meter);
    const buf = new Float32Array(meter.fftSize);
    ear = { stream, rms() { meter.getFloatTimeDomainData(buf); let sum = 0; for (const v of buf) sum += v * v; return Math.sqrt(sum / buf.length); }, close() { stream.getTracks().forEach((t) => t.stop()); source.disconnect(); } };
    return ear;
  }
  const rest = () => { warm?.drop(); warm = null; ear?.close(); ear = null; };
  function recorder(stream) {
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
    const rec = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
    const chunks = []; rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.start(250);
    return {
      drop() { rec.ondataavailable = null; if (rec.state !== 'inactive') rec.stop(); },
      end: () => new Promise((r) => { rec.onstop = () => r(new Blob(chunks, { type: (type || rec.mimeType || 'audio/webm').split(';')[0] })); if (rec.state === 'inactive') r(null); else rec.stop(); }),
    };
  }
  /** While she talks: is somebody talking over her? Their first word is kept. */
  function watch() {
    if (!ear?.stream.active || iphone || falseCuts >= 2 || warm) return () => {};
    const ears = createInterrupt(echo); let taking = null;
    const id = setInterval(() => {
      const v = ears.push(ear?.rms() || 0);
      if (v === 'maybe') taking ||= recorder(ear.stream);
      else if (v === 'no' && taking) { taking.drop(); taking = null; }
      else if (v === 'cut') { warm = taking; taking = null; clearInterval(id); stopCurrent?.(); }
    }, 60);
    return () => { clearInterval(id); echo = ears.echo; taking?.drop(); };
  }

  // Record until the customer stops talking. null = no microphone, '' = silence.
  async function record(session) {
    soundMode('play-and-record');
    try { await openEar(); } catch { return null; }
    const cut = Boolean(warm); const rec = warm || recorder(ear.stream); warm = null;
    const vad = createVad({ floor, talking: cut, patience: patienceFor(session?.step, learned, session?.slow) });
    const heard = await interruptible((done) => {
      const id = setInterval(() => {
        const rms = ear?.rms() || 0; onLevel(Math.min(1, rms * 9));
        const v = vad.push(rms, performance.now());
        if (v === 'end' || v === 'silence') done(v === 'end');
      }, 60);
      finishEarly = () => done(vad.started);
      return () => { clearInterval(id); finishEarly = null; };
    });
    floor = vad.floor; learned = Math.max(learned * 0.8, vad.pause);
    const blob = heard ? await rec.end() : (rec.drop(), null);
    if (iphone) rest();
    if (heard === undefined) return undefined; // interrupted
    return { blob: heard && blob?.size ? blob : '', noise: floor, cut };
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
      return text ? { ...await interpret({ bm: text }, session, context), raw: text } : { text: '' };
    }
    const took = await record(session);
    if (!took) return took;
    const { blob, noise, cut } = took;
    // Cut her and then said nothing: it was the street. Twice → stop trying.
    if (!blob) { if (cut) falseCuts += 1; return { text: '', noise, cut }; }
    onThinking(); const t0 = performance.now();
    try {
      const body = new FormData(); body.append('audio', blob, 'turn');
      const said = await apiForm('/api/voice/listen', { body });
      const raw = said.bm || said.fr || '';
      onHeard(raw);
      const more = { raw, blob, noise, cut, thinkMs: Math.round(performance.now() - t0) };
      if (!raw) { if (cut) falseCuts += 1; return { text: '', ...more }; }
      if (cut) falseCuts = 0;
      return { ...await interpret(said, session, context), ...more };
    } catch { return { text: '', trouble: true, blob, noise, cut }; }
  }

  // The local rules know the assistant's own words; the AI reads the rest.
  async function interpret({ bm, fr }, session, { onThinking, talk, products }) {
    const raw = bm || fr;
    const t = norm(raw);
    const names = new Set(products.flatMap((p) => norm(p.name).split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !/^\d+$/.test(w))));
    const own = () => ({ text: hear(raw, session, names), hint: fr ? { fr } : undefined });
    // A secret never leaves the phone, and never reaches the AI.
    if (SECRET.test(t) || correction(raw)) return { text: raw };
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
    /** 'stopped' while nobody touched the screen = cut by a voice. */
    async say(l) { const off = watch(); try { return await say(l); } finally { off(); } },
    listen, chime, prepare, rest, services: () => services,
    stop() { stopCurrent?.(); },
    /** The customer tapped while talking: take what was said so far. */
    finishTurn() { finishEarly?.(); },
    unlock() {
      try { audioContext(); } catch { /* noop */ }
      if (!unlocked) { player.src = SILENCE; player.play().then(() => { unlocked = true; }, () => {}); }
    },
    /** 'woman' or 'man'. */
    async setVoice(next) { stopCurrent?.(); who = next; [REAL, STANDIN] = FOLDERS[who]; await loadWords(); },
    canHear: () => services.listen || Boolean(recognition()),
    async connect() { await loadWords(); try { services = await api('/api/voice/status'); } catch { /* keep phone services */ } },
  };
}
