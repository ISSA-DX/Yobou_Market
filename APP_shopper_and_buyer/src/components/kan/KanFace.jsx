import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState } from 'react';

/**
 * The person inside the drum: an illustrated market seller whose lips follow
 * the sound, or — when public/voice-face/manifest.json exists — a filmed real
 * person (docs/VOICE-FACE.md). She blinks, listens with her head tilted, looks
 * up when thinking, smiles when it is done.
 *
 * ref.setLevel(open 0…1, shape -1 round … 1 wide) moves the mouth, no re-render.
 * ref.playClip(src) plays a filmed sentence with its own sound.
 */
const r = (n) => n.toFixed(1);
// Lips from two numbers. Centre 100,119.
export function mouth(open, shape = 0, smile = 0.35) {
  const w = 11.5 + shape * 3 - open * 1.5 + smile * 2; const o = open * 8.5; const y = 119; const c = y - smile * 2.2;
  const L = r(100 - w); const R = r(100 + w);
  return {
    lips: `M${L} ${r(c)}Q${r(100 - w * 0.5)} ${r(y - 5 - o * 0.35)} 97 ${r(y - 4 - o * 0.35)}Q100 ${r(y - 2.6 - o * 0.35)} 103 ${r(y - 4 - o * 0.35)}Q${r(100 + w * 0.5)} ${r(y - 5 - o * 0.35)} ${R} ${r(c)}Q${r(100 + w * 0.55)} ${r(y + 6.5 + o)} 100 ${r(y + 7 + o)}Q${r(100 - w * 0.55)} ${r(y + 6.5 + o)} ${L} ${r(c)}Z`,
    inside: `M${r(100 - w + 2.5)} ${r(c + 0.3)}Q100 ${r(y - 0.6 - o * 0.3)} ${r(100 + w - 2.5)} ${r(c + 0.3)}Q100 ${r(y + 1.6 + o * 1.55)} ${r(100 - w + 2.5)} ${r(c + 0.3)}Z`,
  };
}
const SMILE = { success: 1, trouble: -0.5, thinking: 0.1 };

function Drawn({ state, lips, inside }) {
  const id = useId();
  const m = mouth(0, 0, SMILE[state] ?? 0.35);
  return (
    <svg viewBox="39 39 122 122" className="kan-person" aria-hidden="true">
      <defs>
        <radialGradient id={`${id}s`} cx="42%" cy="38%" r="70%"><stop offset="0" stopColor="#a5683f" /><stop offset=".6" stopColor="#8a5231" /><stop offset="1" stopColor="#6b3c22" /></radialGradient>
        <linearGradient id={`${id}w`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fb923c" /><stop offset="1" stopColor="#c2410c" /></linearGradient>
        <clipPath id={`${id}m`}><path ref={(el) => { inside.current[1] = el; }} d={m.inside} /></clipPath>
        <clipPath id={`${id}e`}><ellipse cx="86" cy="93" rx="6.6" ry="4.3" /><ellipse cx="114" cy="93" rx="6.6" ry="4.3" /></clipPath>
      </defs>
      <rect x="39" y="39" width="122" height="122" fill="#f3d9a4" />
      <circle cx="100" cy="92" r="52" fill="#fdf3dc" />
      {/* bazin boubou with embroidery */}
      <path d="M46 166q4-26 36-31h36q32 5 36 31z" fill="#1d4ed8" /><path d="M82 135q18 22 36 0l5 2q-23 30-46 0z" fill="#c9a24b" />
      <path d="M100 152v12M92 150l-3 10M108 150l3 10M70 146l-6 16M130 146l6 16" stroke="#f3d9a4" strokeWidth="1.6" strokeLinecap="round" />
      <g className="kan-head">
        <path d="M88 122h24v16q-12 10-24 0z" fill="#6b3c22" />
        <ellipse cx="71.5" cy="98" rx="4.5" ry="7" fill="#7a4628" /><ellipse cx="128.5" cy="98" rx="4.5" ry="7" fill="#7a4628" />
        <g fill="none" stroke="#c9a24b" strokeWidth="1.8"><circle cx="70.5" cy="109" r="4.5" /><circle cx="129.5" cy="109" r="4.5" /></g>
        <path d="M72 88q0-26 28-26t28 26q1 22-8 34-9 11-20 11t-20-11q-9-12-8-34z" fill={`url(#${id}s)`} />
        <g fill="#c98556" opacity=".28"><ellipse cx="80" cy="108" rx="6.5" ry="5" /><ellipse cx="120" cy="108" rx="6.5" ry="5" /></g>
        {/* head wrap */}
        <path d="M68 86q-4-34 32-37 36 3 32 37-9-15-32-15t-32 15z" fill={`url(#${id}w)`} />
        <path d="M112 52q8-15 21-8 5 11-9 18zM108 54q-1-15 10-15 6 8-1 18z" fill="#ea580c" /><path d="M71 76q14-14 36-13M75 65q12-9 28-9M112 55q9 5 16 19" stroke="#7c2d12" strokeWidth="1.4" fill="none" strokeLinecap="round" opacity=".7" />
        <path d="M70 84q10-15 30-15t30 15" stroke="#f3d9a4" strokeWidth="2.4" fill="none" strokeDasharray="1 5" strokeLinecap="round" />
        <g className="kan-brows" fill="none" stroke="#2b160c" strokeWidth="2.3" strokeLinecap="round"><path d="M78.5 84.5q7-4.5 14-1" /><path d="M107.5 83.5q7-3.5 14 1" /></g>
        <g className="kan-eyes">
          <g fill="#fffaf3"><ellipse cx="86" cy="93" rx="6.6" ry="4.3" /><ellipse cx="114" cy="93" rx="6.6" ry="4.3" /></g>
          <g clipPath={`url(#${id}e)`}><g className="kan-look"><g fill="#24120a"><circle cx="86" cy="92.8" r="3.7" /><circle cx="114" cy="92.8" r="3.7" /></g><g fill="#fff"><circle cx="87.4" cy="91.4" r="1.1" /><circle cx="115.4" cy="91.4" r="1.1" /></g></g></g>
          <path d="M79 92.5q7-6.5 14 0M107 92.5q7-6.5 14 0" stroke="#1c0d06" strokeWidth="2" fill="none" strokeLinecap="round" />
        </g>
        <path className="kan-happy" d="M79.5 94q6.5-6 13 0M107.5 94q6.5-6 13 0" stroke="#1c0d06" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <path d="M97 95q-2 8-4.5 10.500q2 3 5 2 2.500 1.600 5 0 3 1 5-2-2.500-2.500-4.500-10.500" fill="none" stroke="#5a3019" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" opacity=".8" />
        <path ref={(el) => { lips.current = el; }} d={m.lips} fill="#9f3f3a" />
        <path ref={(el) => { inside.current[0] = el; }} d={m.inside} fill="#3b0f10" />
        <g clipPath={`url(#${id}m)`}><rect x="89" y="112" width="22" height="7.600" rx="2" fill="#fffaf3" /><ellipse cx="100" cy="129.500" rx="8" ry="4" fill="#c4615c" /></g>
      </g>
    </svg>
  );
}

let manifestPromise;
const BASE = import.meta.env?.BASE_URL || '/';
/** The filmed person, or null. Asked once; a missing file is the normal case. */
export function loadPresenter() {
  manifestPromise ||= fetch(`${BASE}voice-face/manifest.json`)
    .then((res) => (res.ok && /json/.test(res.headers.get('content-type') || '') ? res.json() : null)).catch(() => null)
    .then((m) => (m?.idle && m?.talk ? { ...m, sentences: new Set(m.sentences || []) } : null));
  return manifestPromise;
}

const KanFace = forwardRef(function KanFace({ state, presenter }, ref) {
  const lips = useRef(null); const inside = useRef([]); const clip = useRef(null); const loops = useRef({});
  const [filmed, setFilmed] = useState(false); // a filmed sentence is on screen
  const [broken, setBroken] = useState(false);
  const smile = SMILE[state] ?? 0.35;
  const real = presenter && !broken;

  useImperativeHandle(ref, () => ({
    setLevel(open, shape = 0) {
      if (!lips.current) return;
      const m = mouth(open, shape, open > 0.05 ? 0.2 : smile);
      lips.current.setAttribute('d', m.lips); inside.current.forEach((el) => el?.setAttribute('d', m.inside));
    },
    /** → true finished · false cannot play · 'blocked' needs a tap · call stop() to interrupt */
    playClip(name, rate = 1) {
      const v = clip.current;
      if (!real || !v || !presenter.sentences.has(name)) return null;
      v.src = `${BASE}voice-face/${name}.mp4`; v.playbackRate = rate;
      let end; let over = false; const done = new Promise((res) => { end = (x) => { if (over) return; over = true; v.onended = v.onerror = v.onplaying = null; v.pause(); setFilmed(false); res(x); }; });
      v.onplaying = () => setFilmed(true); v.onended = () => end(true); v.onerror = () => end(false);
      v.play().catch((e) => end(e?.name === 'NotAllowedError' ? 'blocked' : false));
      return { done, stop: () => end(undefined) };
    },
  }), [real, presenter, smile]);

  // Speaking without a filmed sentence (prices, names): the talking loop.
  const loop = state === 'speaking' ? 'talk' : 'idle';
  useEffect(() => {
    for (const [k, v] of Object.entries(loops.current)) { if (!v) continue; if (k === loop && !filmed) v.play().catch(() => {}); else v.pause(); }
  }, [loop, filmed, real]);

  if (!real) return <Drawn state={state} lips={lips} inside={inside} />;
  return (
    <span className="kan-film">
      {['idle', 'talk'].map((k) => (
        <video key={k} ref={(el) => { loops.current[k] = el; }} src={`${BASE}voice-face/${presenter[k]}`} muted loop playsInline autoPlay={k === loop} preload="auto"
          className={k === loop && !filmed ? 'is-on' : ''} onError={() => setBroken(true)} />
      ))}
      <video ref={clip} playsInline preload="none" className={filmed ? 'is-on' : ''} />
    </span>
  );
});
export default KanFace;
