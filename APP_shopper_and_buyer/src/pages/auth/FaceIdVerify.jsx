import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

/**
 * Yobou Face ID — premium animated verification screen (v4, 2026-12-25).
 *
 * HONEST SECURITY STATUS:
 * - The face scan is a VISUAL SIMULATION. It does not use the camera,
 *   does not recognise anyone, sends no image and proves nothing.
 *   It is labelled "Prototype — simulation" on screen in FR and EN.
 * - The passkey button runs a real WebAuthn ceremony shape
 *   (navigator.credentials.get, userVerification: 'required'), so a
 *   phone can show its system Face ID / fingerprint prompt. But the
 *   challenge is generated locally with NO Yobou server verification,
 *   so it does NOT sign anyone into a Yobou account.
 * - Password fallback is typed only, never spoken (Bambara Voice rule):
 *   it routes to the real /login screen.
 * Real implementation needs server-side WebAuthn (see docs/FACE-ID.md).
 */

const LANDMARKS = {
  hairC: [108, 24], hairL: [72, 36], hairR: [144, 36], temL: [53, 72], temR: [163, 72],
  foreC: [108, 62], foreL: [82, 58], foreR: [134, 58],
  browLO: [67, 102], browLM: [82, 97], browLI: [98, 101], browRI: [118, 101], browRM: [134, 97], browRO: [149, 102],
  eyeLO: [68, 117], eyeLT: [82, 110], eyeLI: [97, 117], eyeLB: [82, 122],
  eyeRI: [119, 117], eyeRT: [134, 110], eyeRO: [148, 117], eyeRB: [134, 122],
  cheekL: [64, 142], cheekR: [152, 142], cheekLM: [84, 150], cheekRM: [132, 150],
  noseT: [108, 122], noseM: [108, 140], noseTip: [108, 156], nosL: [97, 158], nosR: [119, 158],
  lipL: [85, 185], lipT: [108, 181], lipR: [131, 185], lipB: [108, 197],
  jawL: [70, 176], jawR: [146, 176], jawLM: [88, 202], jawRM: [128, 202], chin: [108, 212],
  earL: [52, 130], earR: [164, 130], sideL: [56, 104], sideR: [160, 104],
};
const WIRES = [
  ['hairL','hairC'],['hairC','hairR'],['hairL','temL'],['hairR','temR'],
  ['temL','sideL'],['temR','sideR'],['sideL','earL'],['sideR','earR'],
  ['foreL','foreC'],['foreC','foreR'],['hairC','foreC'],['temL','foreL'],['temR','foreR'],
  ['foreL','browLM'],['foreR','browRM'],['foreC','noseT'],
  ['browLO','browLM'],['browLM','browLI'],['browRI','browRM'],['browRM','browRO'],['browLI','browRI'],
  ['browLO','eyeLO'],['browLM','eyeLT'],['browLI','eyeLI'],['browRI','eyeRI'],['browRM','eyeRT'],['browRO','eyeRO'],
  ['eyeLO','eyeLT'],['eyeLT','eyeLI'],['eyeLI','eyeLB'],['eyeLB','eyeLO'],
  ['eyeRI','eyeRT'],['eyeRT','eyeRO'],['eyeRO','eyeRB'],['eyeRB','eyeRI'],
  ['eyeLI','noseT'],['eyeRI','noseT'],['noseT','noseM'],['noseM','noseTip'],
  ['noseTip','nosL'],['noseTip','nosR'],['nosL','lipL'],['nosR','lipR'],
  ['eyeLO','cheekL'],['eyeRO','cheekR'],['cheekL','cheekLM'],['cheekR','cheekRM'],
  ['cheekLM','nosL'],['cheekRM','nosR'],['cheekL','jawL'],['cheekR','jawR'],
  ['lipL','lipT'],['lipT','lipR'],['lipR','lipB'],['lipB','lipL'],
  ['jawL','jawLM'],['jawLM','chin'],['chin','jawRM'],['jawRM','jawR'],
  ['lipB','chin'],['jawL','lipL'],['jawR','lipR'],['earL','cheekL'],['earR','cheekR'],
];
const MAJOR = new Set(['foreC','eyeLT','eyeRT','noseTip','lipT','lipB','chin','browLM','browRM']);
const delayFor = (y) => `${(0.15 + Math.max(0, y - 20) / 210 * 1.25).toFixed(2)}s`;
const CIRC = 2 * Math.PI * Math.sqrt((120 * 120 + 148 * 148) / 2);

const CARDS = [
  ['Yobou Sugu', 'Le marché du Mali'], ['Bazin & tissus', 'Au mètre, au coupon'],
  ['Paiement à la livraison', 'Cash on delivery'], ['Assistant Bambara', 'Parle, on t’écoute'],
  ['Prêt-à-porter', 'Tenues traditionnelles'], ['Bamako & diaspora', 'Pour la famille, partout'],
  ['Compte protégé', 'Passkey & mot de passe'], ['Livraison', 'Frais à confirmer'],
];
const ROMAN = ['I','II','III','IV','V','VI','VII','VIII'];

const T = {
  fr: {
    eyebrow: 'Sécurité du compte', title: 'Vérification du visage',
    sub: 'Place ton visage dans le cadre, regarde la caméra, reste immobile.',
    badge: 'Prototype — simulation', start: 'Commencer le scan',
    passkey: 'Passkey de l’appareil', password: 'Mot de passe — à taper, jamais à dire',
    note: 'Prototype : simulation visuelle — aucune identité vérifiée, aucune image envoyée. La vraie sécurité viendra des passkeys WebAuthn vérifiées par le serveur Yobou.',
    forming: 'Formation du visage', ready: 'Prêt', hintReady: 'Bonne lumière, visage au centre',
    scanning: 'Scan en cours', hintScan: 'Ne bouge pas',
    done: 'Visage confirmé', hintDone: 'Simulation — la passkey confirmera le compte',
    pkWait: 'Demande à l’appareil', pkOk: 'Passkey acceptée',
    pkNo: 'Passkey indisponible ici',
    pkNote: 'Prototype : sans serveur Yobou, ceci ne connecte pas encore le compte.',
    steps: ['Cadre', 'Scan', 'Confirmé'],
  },
  en: {
    eyebrow: 'Account security', title: 'Face verification',
    sub: 'Place your face in the frame, look at the camera, stay still.',
    badge: 'Prototype — simulation', start: 'Begin scan',
    passkey: 'Device passkey', password: 'Password — type it, never say it',
    note: 'Prototype: visual simulation — no identity verified, no image sent. Real security will come from WebAuthn passkeys verified by the Yobou server.',
    forming: 'Forming face', ready: 'Ready', hintReady: 'Good light, face centred',
    scanning: 'Scanning', hintScan: 'Stay still',
    done: 'Face confirmed', hintDone: 'Simulation — the passkey will confirm the account',
    pkWait: 'Asking your device', pkOk: 'Passkey accepted',
    pkNo: 'Passkey unavailable here',
    pkNote: 'Prototype: without the Yobou server, this does not sign you in yet.',
    steps: ['Frame', 'Scan', 'Confirmed'],
  },
};

function FaceArt() {
  return (
    <svg className="yfid-mesh" viewBox="0 0 216 272" role="img"
      aria-label="Visage formé par les points de repère biométriques">
      <defs>
        <radialGradient id="yfid-skin" cx="42%" cy="32%" r="82%">
          <stop offset="0%" stopColor="#c08a5c" /><stop offset="46%" stopColor="#96603a" />
          <stop offset="78%" stopColor="#6b3f24" /><stop offset="100%" stopColor="#472816" />
        </radialGradient>
        <linearGradient id="yfid-hair" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2a211a" /><stop offset="48%" stopColor="#0d0a08" />
          <stop offset="100%" stopColor="#1d150f" />
        </linearGradient>
        <radialGradient id="yfid-cheek" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#e0aa76" stopOpacity=".34" />
          <stop offset="100%" stopColor="#e0aa76" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="yfid-lip" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#a55a44" /><stop offset="100%" stopColor="#74382b" />
        </linearGradient>
      </defs>
      <g className="yfid-part" style={{ '--d': '.05s' }}>
        <path d="M34 272 C44 244 74 233 108 233 C142 233 172 244 182 272 Z" fill="#0a1832" stroke="rgba(201,164,92,.55)" />
        <path d="M84 240 L108 260 L132 240" fill="none" stroke="#c9a45c" strokeWidth="1.4" />
        <path d="M88 198 L88 236 C88 249 128 249 128 236 L128 198 C117 211 99 211 88 198 Z" fill="#5d3520" />
      </g>
      <g className="yfid-part" style={{ '--d': '.18s' }}>
        <ellipse cx="52" cy="130" rx="9" ry="17" fill="#7c4a2d" stroke="rgba(255,233,184,.5)" />
        <ellipse cx="164" cy="130" rx="9" ry="17" fill="#7c4a2d" stroke="rgba(255,233,184,.5)" />
      </g>
      <g className="yfid-part" style={{ '--d': '.12s' }}>
        <path d="M108 32 C73 32 55 60 55 103 C55 141 67 178 86 204 C96 218 120 218 130 204 C149 178 161 141 161 103 C161 60 143 32 108 32 Z"
          fill="url(#yfid-skin)" stroke="rgba(255,233,184,.72)" strokeWidth="1.2" />
        <ellipse cx="82" cy="148" rx="24" ry="18" fill="url(#yfid-cheek)" />
        <ellipse cx="134" cy="148" rx="24" ry="18" fill="url(#yfid-cheek)" />
        <ellipse cx="108" cy="76" rx="34" ry="24" fill="url(#yfid-cheek)" opacity=".65" />
      </g>
      <g className="yfid-part" style={{ '--d': '.28s' }}>
        <path d="M49 108 C40 48 68 17 108 17 C148 17 176 48 167 108 C162 84 149 65 130 57 C113 51 95 53 81 61 C63 70 53 86 49 108 Z" fill="url(#yfid-hair)" />
        <path d="M81 61 C95 53 113 51 130 57" fill="none" stroke="rgba(255,240,205,.75)" strokeWidth="1.2" strokeLinecap="round" />
      </g>
      <g className="yfid-part" style={{ '--d': '.55s' }}>
        <path d="M67 103 Q82 94 98 101" fill="none" stroke="#211208" strokeWidth="4.6" strokeLinecap="round" />
        <path d="M118 101 Q134 94 149 103" fill="none" stroke="#211208" strokeWidth="4.6" strokeLinecap="round" />
      </g>
      <g className="yfid-part" style={{ '--d': '.72s' }}>
        <path d="M68 117 Q82 107 97 117 Q82 124 68 117 Z" fill="#f4eadb" />
        <path d="M119 117 Q134 107 148 117 Q134 124 119 117 Z" fill="#f4eadb" />
        <circle cx="82.5" cy="115.5" r="5.6" fill="#2c170b" /><circle cx="133.5" cy="115.5" r="5.6" fill="#2c170b" />
        <circle cx="82.5" cy="115.5" r="2.5" fill="#050505" /><circle cx="133.5" cy="115.5" r="2.5" fill="#050505" />
        <circle cx="84.4" cy="113.4" r="1.25" fill="#fff8e6" /><circle cx="135.4" cy="113.4" r="1.25" fill="#fff8e6" />
        <path d="M68 117 Q82 106 97 117 M119 117 Q134 106 148 117" fill="none" stroke="#1d0f06" strokeWidth="2.2" strokeLinecap="round" />
      </g>
      <g className="yfid-part" style={{ '--d': '.9s' }}>
        <path d="M104 119 C102 132 100 143 96 151 M112 119 C114 132 116 143 120 151" fill="none" stroke="rgba(52,26,10,.5)" strokeWidth="2" strokeLinecap="round" />
        <path d="M108 121 L108 148" stroke="rgba(255,226,178,.5)" strokeWidth="2.4" strokeLinecap="round" />
        <ellipse cx="99" cy="157" rx="3.4" ry="2.2" fill="#2c1508" />
        <ellipse cx="117" cy="157" rx="3.4" ry="2.2" fill="#2c1508" />
        <path d="M93 157 Q108 167 123 157" className="yfid-feature" />
      </g>
      <g className="yfid-part" style={{ '--d': '1.08s' }}>
        <path d="M85 185 Q97 176 108 182 Q119 176 131 185 Q120 191 108 190 Q96 191 85 185 Z" fill="url(#yfid-lip)" />
        <path d="M87 187 Q108 204 129 187 Q120 198 108 198 Q96 198 87 187 Z" fill="#8f4c39" />
        <path d="M85 185 Q108 192 131 185" fill="none" stroke="#3c1c12" strokeWidth="1.7" strokeLinecap="round" />
      </g>
      <g className="yfid-part" style={{ '--d': '1.22s' }}>
        <path d="M70 168 C78 194 92 209 108 211 C124 209 138 194 146 168" className="yfid-feature" />
      </g>
      <g>
        {WIRES.map(([a, b]) => {
          const [x1, y1] = LANDMARKS[a]; const [x2, y2] = LANDMARKS[b];
          return <line key={`${a}-${b}`} className="yfid-wire yfid-lm-wire" x1={x1} y1={y1} x2={x2} y2={y2}
            style={{ '--d': delayFor(Math.max(y1, y2)) }} />;
        })}
        {Object.entries(LANDMARKS).map(([k, [x, y]]) => (
          <circle key={k} className={`yfid-lm-pt ${MAJOR.has(k) ? 'yfid-pt-major' : 'yfid-pt'}`}
            cx={x} cy={y} r={MAJOR.has(k) ? 2.6 : 1.9} style={{ '--d': delayFor(y) }} />
        ))}
      </g>
    </svg>
  );
}

export default function FaceIdVerify() {
  const [lang, setLang] = useState('fr');
  const [phase, setPhase] = useState('forming'); // forming|ready|scanning|done
  const [pct, setPct] = useState(0);
  const [statusOverride, setStatusOverride] = useState('');
  const [hintOverride, setHintOverride] = useState('');
  const [formKey, setFormKey] = useState(0);
  const rafRef = useRef(null);
  const timersRef = useRef([]);
  const t = T[lang];

  useEffect(() => {
    const id = setTimeout(() => setPhase((p) => (p === 'forming' ? 'ready' : p)), 1750);
    return () => { clearTimeout(id); cancelAnimationFrame(rafRef.current); timersRef.current.forEach(clearTimeout); };
  }, [formKey]);

  function startScan() {
    setStatusOverride(''); setHintOverride(''); setPct(0);
    setPhase('forming'); setFormKey((k) => k + 1);
    const begin = setTimeout(() => {
      setPhase('scanning');
      const DUR = 2800; const t0 = performance.now();
      const ease = (x) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
      const frame = (now) => {
        const x = Math.max(0, Math.min(1, (now - t0) / DUR));
        setPct(Math.floor(ease(x) * 100));
        if (x < 1) { rafRef.current = requestAnimationFrame(frame); return; }
        timersRef.current.push(setTimeout(() => setPhase('done'), 380));
      };
      rafRef.current = requestAnimationFrame(frame);
    }, 1750);
    timersRef.current.push(begin);
  }

  async function tryPasskey() {
    // Real WebAuthn ceremony shape, NO Yobou server verification yet.
    if (!window.PublicKeyCredential || !navigator.credentials) {
      setStatusOverride(t.pkNo); setHintOverride(t.pkNote); return;
    }
    setStatusOverride(t.pkWait); setHintOverride(t.pkNote);
    try {
      const challenge = crypto.getRandomValues(new Uint8Array(32));
      await navigator.credentials.get({
        publicKey: {
          challenge, timeout: 60000, userVerification: 'required',
          rpId: window.location.hostname || undefined,
        },
      });
      setPct(100); setPhase('done'); setStatusOverride(t.pkOk);
    } catch {
      setStatusOverride(t.pkNo);
    }
    setHintOverride(t.pkNote);
  }

  const status = statusOverride
    || (phase === 'forming' ? t.forming
      : phase === 'scanning' ? `${t.scanning}  ${pct}%`
      : phase === 'done' ? t.done : t.ready);
  const hint = hintOverride
    || (phase === 'scanning' ? t.hintScan : phase === 'done' ? t.hintDone : t.hintReady);
  const step = phase === 'done' ? 2 : phase === 'scanning' ? 1 : 0;

  return (
    <div className="yfid-page">
      <style>{CSS}</style>
      <div className="yfid-marquee" aria-hidden="true">
        <div className="yfid-track">
          {[...CARDS, ...CARDS].map(([a, b], i) => (
            <div className="yfid-pcard" key={i}>
              <span className="yfid-n">{ROMAN[i % 8]}.</span><b>{a}</b><span>{b}</span>
            </div>
          ))}
        </div>
      </div>

      <main className="yfid-wrap">
        <section className="yfid-hero">
          <div className="yfid-eyebrow">{t.eyebrow}</div>
          <h1 className="yfid-h1">{lang === 'fr'
            ? <>Ton visage,<br /><span className="yfid-hl">ta clé Yobou.</span></>
            : <>Your face,<br /><span className="yfid-hl">your Yobou key.</span></>}</h1>
          <div className="yfid-steps">
            {t.steps.map((s, i) => (
              <span key={s} className={`yfid-step${i === step ? ' on' : ''}`}>{s}</span>
            ))}
          </div>
        </section>

        <section className="yfid-stage">
          <div className="yfid-phone">
            <div className="yfid-screen">
              <div className="yfid-island" />
              <div className="yfid-shead">
                <div className="yfid-slogo">Yobou<em>·</em></div>
                <button type="button" className="yfid-lang"
                  onClick={() => setLang(lang === 'fr' ? 'en' : 'fr')}>
                  {lang === 'fr' ? 'EN' : 'FR'}
                </button>
              </div>
              <div className="yfid-stitle">{t.title}</div>
              <p className="yfid-ssub">{t.sub}</p>
              <span className="yfid-proto">{t.badge}</span>

              <div className={`yfid-scanwrap ${phase}`} key={formKey}>
                <svg className="yfid-ring" viewBox="0 0 252 308" aria-hidden="true">
                  <ellipse className="yfid-ring-bg" cx="126" cy="154" rx="120" ry="148" />
                  <ellipse className="yfid-ring-fg" cx="126" cy="154" rx="120" ry="148"
                    strokeDasharray={CIRC} strokeDashoffset={CIRC * (1 - (phase === 'done' ? 100 : pct) / 100)} />
                </svg>
                <div className="yfid-face">
                  <FaceArt />
                  <div className="yfid-beam" />
                  <div className="yfid-seal"><div className="yfid-disc">
                    <svg viewBox="0 0 48 48"><path d="M13 25.5 L21 33 L36 16" /></svg>
                  </div></div>
                </div>
                <span className="yfid-corner c1" /><span className="yfid-corner c2" />
                <span className="yfid-corner c3" /><span className="yfid-corner c4" />
              </div>

              <div className="yfid-status" role="status">{status}</div>
              <div className="yfid-hint">{hint}</div>

              <div className="yfid-actions">
                <button type="button" className="yfid-btn" onClick={startScan}
                  disabled={phase === 'forming' || phase === 'scanning'}>{t.start}</button>
                <button type="button" className="yfid-btn ghost" onClick={tryPasskey}>{t.passkey}</button>
                <Link to="/login" className="yfid-btn ghost yfid-linkbtn">{t.password}</Link>
                <p className="yfid-note">{t.note}</p>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

const CSS = `
.yfid-page{--gold:#c9a45c;--gold2:#e8cf96;--ink:#f2ecdf;--muted:#9aa7bd;--faint:#67748c;
 --line:rgba(201,164,92,.22);--line-soft:rgba(255,255,255,.08);min-height:100vh;color:var(--ink);
 font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,Helvetica,Arial,sans-serif;
 background:radial-gradient(1100px 600px at 82% -18%,rgba(201,164,92,.13),transparent 58%),
 radial-gradient(900px 700px at -14% 108%,rgba(23,52,102,.55),transparent 60%),
 linear-gradient(168deg,#081426 0%,#050d1f 46%,#030812 100%);overflow-x:hidden}
.yfid-marquee{margin-top:8px;overflow:hidden;border-top:1px solid var(--line-soft);
 border-bottom:1px solid var(--line-soft);
 mask-image:linear-gradient(90deg,transparent,#000 9%,#000 91%,transparent)}
.yfid-track{display:flex;width:max-content;animation:yfid-pass 64s linear infinite}
.yfid-marquee:hover .yfid-track{animation-play-state:paused}
@keyframes yfid-pass{to{transform:translateX(-50%)}}
.yfid-pcard{display:flex;align-items:baseline;gap:14px;padding:15px 34px;white-space:nowrap;
 border-right:1px solid var(--line-soft)}
.yfid-pcard .yfid-n{font-family:Georgia,serif;font-style:italic;font-size:13px;color:var(--gold)}
.yfid-pcard b{font-size:12px;font-weight:600;letter-spacing:.24em;text-transform:uppercase}
.yfid-pcard span{font-size:12px;color:var(--muted)}
.yfid-wrap{max-width:1180px;margin:0 auto;padding:48px 24px 72px;display:grid;
 grid-template-columns:1fr 400px;gap:56px;align-items:center}
@media(max-width:920px){.yfid-wrap{grid-template-columns:1fr;justify-items:center;padding-top:32px}
 .yfid-hero{text-align:center}.yfid-eyebrow,.yfid-steps{justify-content:center}}
.yfid-eyebrow{display:flex;align-items:center;gap:14px;font-size:11px;letter-spacing:.34em;
 text-transform:uppercase;color:var(--gold)}
.yfid-eyebrow::before{content:"";width:38px;height:1px;background:rgba(201,164,92,.45)}
.yfid-h1{font-family:Georgia,"Times New Roman",serif;font-weight:400;
 font-size:clamp(40px,5.6vw,64px);line-height:1.08;margin:24px 0}
.yfid-hl{font-style:italic;color:var(--gold2)}
.yfid-steps{display:flex;margin-top:28px}
.yfid-step{font-size:11px;letter-spacing:.26em;text-transform:uppercase;color:var(--faint);
 padding:10px 18px 10px 0;margin-right:18px;position:relative}
.yfid-step.on{color:var(--gold2)}
.yfid-step.on::after{content:"";position:absolute;left:0;right:18px;bottom:2px;height:1px;background:var(--gold)}
.yfid-stage{perspective:1500px}
.yfid-phone{width:min(372px,92vw);margin:auto;border-radius:54px;padding:11px;
 background:linear-gradient(150deg,#4a4f5a,#1c1f26 26%,#3a3f4a 48%,#14171e 72%,#2e333f);
 box-shadow:0 70px 120px rgba(0,0,0,.68),0 24px 44px rgba(0,0,0,.5),
 inset 0 1px 1px rgba(255,255,255,.55);transform:rotateY(-6deg) rotateX(2deg)}
@media(max-width:920px){.yfid-phone{transform:none}}
.yfid-screen{border-radius:44px;overflow:hidden;position:relative;min-height:660px;
 display:flex;flex-direction:column;padding:18px 26px 28px;
 background:radial-gradient(420px 300px at 50% -8%,rgba(201,164,92,.16),transparent 62%),
 linear-gradient(178deg,#0e2145,#0a1832 44%,#060f22)}
.yfid-island{width:104px;height:27px;background:#000;border-radius:999px;margin:2px auto 8px}
.yfid-shead{display:flex;justify-content:space-between;align-items:center;margin-top:10px}
.yfid-slogo{font-size:12px;font-weight:600;letter-spacing:.4em;text-transform:uppercase}
.yfid-slogo em{font-style:normal;color:var(--gold)}
.yfid-lang{background:transparent;border:1px solid var(--line);color:var(--gold2);
 border-radius:999px;padding:6px 14px;cursor:pointer;font-size:11px;letter-spacing:.22em;min-height:36px}
.yfid-stitle{font-family:Georgia,serif;text-align:center;margin:28px 0 10px;font-size:27px}
.yfid-ssub{text-align:center;color:var(--muted);font-size:13px;font-weight:300;margin:0 14px;line-height:1.65}
.yfid-proto{display:block;text-align:center;margin-top:14px;font-size:10px;letter-spacing:.3em;
 text-transform:uppercase;color:var(--gold)}
.yfid-scanwrap{position:relative;width:216px;height:272px;margin:34px auto 4px}
.yfid-ring{position:absolute;inset:-18px;width:calc(100% + 36px);height:calc(100% + 36px)}
.yfid-ring ellipse{fill:none;stroke-width:1.4}
.yfid-ring-bg{stroke:rgba(201,164,92,.18)}
.yfid-ring-fg{stroke:var(--gold);stroke-linecap:round;filter:drop-shadow(0 0 5px rgba(201,164,92,.55))}
.yfid-face{position:absolute;inset:0;border-radius:50%/42%;overflow:hidden;
 background:radial-gradient(ellipse 86px 112px at 50% 46%,rgba(201,164,92,.10),transparent 78%),
 linear-gradient(180deg,rgba(255,255,255,.045),rgba(255,255,255,.012) 55%,rgba(0,0,0,.22));
 box-shadow:inset 0 0 0 1px rgba(201,164,92,.28),inset 0 -30px 44px rgba(0,0,0,.35)}
.yfid-mesh{position:absolute;inset:0;width:100%;height:100%;transform:scale(1.06,.98)}
.yfid-wire{fill:none;stroke:rgba(255,232,178,.42);stroke-width:.65}
.yfid-feature{fill:none;stroke:rgba(255,240,205,.88);stroke-width:1.15;stroke-linecap:round}
.yfid-pt{fill:#ffe9b8;stroke:rgba(80,52,10,.55);stroke-width:.35}
.yfid-pt-major{fill:#fff3d0;stroke:var(--gold);stroke-width:.8}
.yfid-part,.yfid-lm-pt{transform-box:fill-box;transform-origin:center}
.forming .yfid-part{opacity:0;transform:translateY(7px) scale(.985);
 animation:yfid-formIn .65s cubic-bezier(.22,.8,.26,1) forwards;animation-delay:var(--d,0s)}
.forming .yfid-lm-pt{opacity:0;transform:scale(0);
 animation:yfid-lmIn .45s cubic-bezier(.2,.9,.3,1.4) forwards;animation-delay:var(--d,0s)}
.forming .yfid-lm-wire{stroke-dasharray:140;stroke-dashoffset:140;opacity:0;
 animation:yfid-lmDraw .8s ease forwards;animation-delay:var(--d,0s)}
@keyframes yfid-formIn{to{opacity:1;transform:translateY(0) scale(1)}}
@keyframes yfid-lmIn{60%{opacity:1;transform:scale(1.7)}to{opacity:1;transform:scale(1)}}
@keyframes yfid-lmDraw{to{stroke-dashoffset:0;opacity:1}}
.scanning .yfid-lm-pt{animation:yfid-pulse 1.4s ease-in-out infinite;animation-delay:var(--d,0s)}
@keyframes yfid-pulse{50%{opacity:.35}}
.yfid-beam{position:absolute;left:7%;right:7%;top:8%;height:1px;opacity:0;z-index:3;
 background:linear-gradient(90deg,transparent,var(--gold2) 30%,#fff6e0 50%,var(--gold2) 70%,transparent);
 box-shadow:0 0 14px 2px rgba(201,164,92,.65)}
.scanning .yfid-beam{opacity:1;animation:yfid-sweep 1.9s cubic-bezier(.45,0,.55,1) -0.85s infinite alternate}
@keyframes yfid-sweep{from{top:8%}to{top:90%}}
.yfid-corner{position:absolute;width:34px;height:34px;border:1.5px solid rgba(201,164,92,.45);
 z-index:4;transition:.5s}
.yfid-corner.c1{left:-12px;top:-12px;border-right:0;border-bottom:0;border-top-left-radius:16px}
.yfid-corner.c2{right:-12px;top:-12px;border-left:0;border-bottom:0;border-top-right-radius:16px}
.yfid-corner.c3{left:-12px;bottom:-12px;border-right:0;border-top:0;border-bottom-left-radius:16px}
.yfid-corner.c4{right:-12px;bottom:-12px;border-left:0;border-top:0;border-bottom-right-radius:16px}
.scanning .yfid-corner{border-color:var(--gold)}
.done .yfid-corner{border-color:rgba(140,190,150,.7)}
.yfid-seal{position:absolute;inset:0;display:grid;place-items:center;z-index:5;opacity:0;
 background:radial-gradient(ellipse 90px 116px at 50% 48%,rgba(6,15,34,.88),rgba(6,15,34,.55) 78%,transparent);
 transition:opacity .7s}
.yfid-disc{width:92px;height:92px;border-radius:50%;display:grid;place-items:center;
 border:1px solid var(--gold);background:rgba(10,24,50,.72);transform:scale(.92);transition:transform .7s}
.yfid-disc svg{width:40px;height:40px}
.yfid-disc path{fill:none;stroke:var(--gold2);stroke-width:2.6;stroke-linecap:round;
 stroke-linejoin:round;stroke-dasharray:60;stroke-dashoffset:60}
.done .yfid-seal{opacity:1}.done .yfid-disc{transform:scale(1)}
.done .yfid-disc path{stroke-dashoffset:0;transition:stroke-dashoffset .6s .25s}
.yfid-status{text-align:center;font-size:12px;letter-spacing:.26em;text-transform:uppercase;
 min-height:20px;margin-top:26px}
.yfid-hint{text-align:center;color:var(--faint);font-size:12.5px;font-weight:300;min-height:19px;margin-top:7px}
.yfid-actions{margin-top:auto;padding-top:22px}
.yfid-btn{display:block;width:100%;border-radius:14px;padding:15px;font-size:12.5px;font-weight:600;
 letter-spacing:.2em;text-transform:uppercase;cursor:pointer;margin-top:12px;text-align:center;
 color:#14100a;background:linear-gradient(180deg,#dcbc7d,var(--gold) 55%,#b18f47);
 border:1px solid rgba(255,240,200,.5);min-height:50px}
.yfid-btn[disabled]{opacity:.5;cursor:wait}
.yfid-btn.ghost{background:transparent;color:var(--ink);border:1px solid var(--line-soft);font-weight:500}
.yfid-linkbtn{text-decoration:none;box-sizing:border-box}
.yfid-note{font-size:11.5px;color:var(--faint);font-weight:300;line-height:1.7;margin-top:18px;text-align:center}
@media(prefers-reduced-motion:reduce){.yfid-track,.scanning .yfid-beam,.scanning .yfid-lm-pt,
 .forming .yfid-part,.forming .yfid-lm-pt,.forming .yfid-lm-wire{animation:none}}
`;
