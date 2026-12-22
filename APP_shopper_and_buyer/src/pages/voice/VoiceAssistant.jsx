import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '../../store';
import { api } from '../../api';
import { formatFCFA } from '../../lib/currency';
import { PHRASES, ASR_NOTE, bmPrice, bmTotal } from './phrases';
import { createSession, handleUtterance, applySearchResults, promptFor, expandQuery, parsePhone, norm } from './dialogue';

// Yobou Bambara voice assistant v4 — Issa corrected concept: real
// AI<->human conversation embedded from launch (floating Bambara button
// on every customer page). AI greets first, human answers, AI asks
// wellbeing; connected humans get catalogue-grounded inquiry answers,
// not-connected humans are guided to connect / open an account.
// v3 — conversational dialogue engine
// (dialogue.js, scenario-tested): natural turn-taking, either/or
// clarification, session memory, corrections at any step, honest haggling,
// stock alternatives, delivery/COD answers, repeat-slower, human handoff,
// full read-back, and NO order without explicit spoken « ɔwɔ ».
// Spoken Bambara by default; French/English only small insertions + screen.
// (Issa 2026-12-22): on entry the AI first READS what is present on the
// platform (categories + product examples + prices, Bambara, loud), gives
// spoken examples, then the customer talks and it acts by itself.
// Scenarios: seek (synonyms Bambara/French), found/choose, price question,
// too-expensive -> cheaper alternative (no invented discount), not-found ->
// alternatives, quantity, phone read-back, quartier, summary with change
// (qty/phone/quartier/product), explicit confirm, cancel/human anytime.
// One start tap allowed (autoplay/mic policy). COD only, delivery
// "à confirmer", demo labelled while catalogue empty, no real order by voice.

const DEMO = [
  { id: 'demo-riz', demo: true, name: 'Riz 25 kg (démo)', priceCents: 18000, category: 'Alimentation' },
  { id: 'demo-bazin', demo: true, name: 'Bazin riche (démo)', priceCents: 6500, category: 'Mode' },
  { id: 'demo-tel', demo: true, name: 'Téléphone (démo)', priceCents: 45000, category: 'Électronique' },
];
const BASE = import.meta.env.BASE_URL || '/';

function playFile(src, rate = 1) {
  return new Promise((resolve) => {
    const a = new Audio(src); a.volume = 1; a.playbackRate = rate;
    const done = (ok) => { clearTimeout(t); resolve(ok); };
    const t = setTimeout(() => { try { a.pause(); } catch { /* noop */ } done(false); }, 20000);
    a.onended = () => done(true); a.onerror = () => done(false);
    a.play().catch(() => done(false));
  });
}
function ttsBm(text, rate = 0.88) {
  const sayable = String(text || '').replace(/ɛ/g, 'e').replace(/ɔ/g, 'o').replace(/ɲ/g, 'ny');
  if (!sayable.trim()) return Promise.resolve(false);
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) return resolve(false);
    const u = new SpeechSynthesisUtterance(sayable);
    u.lang = 'fr-FR'; u.volume = 1; u.rate = rate; u.pitch = 1; // slow, loud, clear
    const v = speechSynthesis.getVoices().find((x) => x.lang?.startsWith('fr'));
    if (v) u.voice = v;
    const t = setTimeout(() => { try { speechSynthesis.cancel(); } catch { /* noop */ } resolve(true); }, Math.max(6000, (sayable.length * 220) / rate));
    u.onend = () => { clearTimeout(t); resolve(true); };
    u.onerror = () => { clearTimeout(t); resolve(false); };
    speechSynthesis.speak(u);
  });
}
async function speakPhrase(p, rate) {
  let played = false;
  if (p.audio) played = await playFile(`${BASE}voice-prompts/${p.audio}`, rate ? rate / 0.88 : 1)
    || await playFile(`${BASE}voice-prompts-sample/${p.audio}`, rate ? rate / 0.88 : 1);
  if (!played) await ttsBm(p.bm, rate);
}
const speakBm = (text, rate) => ttsBm(text, rate);

export default function VoiceAssistant() {
  const navigate = useNavigate();
  const user = useStore((st) => st.user);
  const bootDone = useStore((st) => st.bootDone);
  const connected = !!user && !user.isGuest && !/@guest\.local$/i.test(user.email || '');
  const [step, setStep] = useState('greeting');
  const [started, setStarted] = useState(false);
  const [needTap, setNeedTap] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [heard, setHeard] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [catalogue, setCatalogue] = useState([]);
  const [product, setProduct] = useState(null);
  const [qty, setQty] = useState(1);
  const [phone, setPhone] = useState('');
  const [quartier, setQuartier] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const S = useRef({});
  S.current = { step, results, catalogue, product, qty, phone, quartier };
  const gen = useRef(0);
  const recRef = useRef(null);
  const toured = useRef(false);
  const total = product ? product.priceCents * qty : 0;
  const alive = (g) => gen.current === g;

  function stopAll() {
    gen.current += 1;
    try { recRef.current?.abort(); } catch { /* noop */ }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    setListening(false); setSpeaking(false);
  }
  useEffect(() => () => stopAll(), []);

  function listenOnce() {
    return new Promise((resolve) => {
      const R = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!R) return resolve(null);
      const r = new R(); recRef.current = r;
      r.lang = 'fr-FR'; r.interimResults = true; r.maxAlternatives = 3;
      let final = ''; let settled = false;
      const done = (v) => { if (!settled) { settled = true; setListening(false); resolve(v); } };
      const timer = setTimeout(() => { try { r.stop(); } catch { /* noop */ } done(final); }, 15000);
      r.onresult = (e) => {
        let interim = ''; final = '';
        for (const res of e.results) (res.isFinal ? final += res[0].transcript : interim += res[0].transcript);
        setHeard((final || interim).trim());
      };
      r.onerror = (e) => { clearTimeout(timer); done(e.error === 'not-allowed' ? null : final); };
      r.onend = () => { clearTimeout(timer); done(final); };
      setListening(true); setHeard('');
      try { r.start(); } catch { done(null); }
    });
  }

  async function say(g, fn) { setSpeaking(true); await fn(); if (alive(g)) setSpeaking(false); }

  async function loadCatalogue() {
    if (S.current.catalogue.length) return S.current.catalogue;
    try {
      const r = await api('/api/products?limit=24');
      const list = Array.isArray(r.products) ? r.products.filter((p) => p?.id) : [];
      const use = list.length ? list : DEMO;
      setCatalogue(use); S.current.catalogue = use;
      return use;
    } catch { setCatalogue(DEMO); S.current.catalogue = DEMO; return DEMO; }
  }

  // First-minutes tour: read what is PRESENT (categories, examples, prices).
  async function tour(g) {
    const items = await loadCatalogue();
    const demo = items.every((p) => p.demo);
    await speakPhrase(PHRASES.presentIntro);
    if (demo) await speakPhrase(PHRASES.presentDemo);
    const cats = [...new Set(items.map((p) => p.category?.name || p.categoryName || p.category).filter(Boolean))].slice(0, 5);
    if (cats.length) await speakBm(`Sugandiliw ye: ${cats.join(', ')}.`);
    for (const p of items.slice(0, 5)) {
      if (!alive(g)) return;
      await speakBm(`${p.name}. ${bmPrice(p.priceCents)}`);
    }
    await speakPhrase(PHRASES.advertise);
    await speakPhrase(PHRASES.examples);
    await speakPhrase(PHRASES.whatSeek);
    toured.current = true;
  }

  // Dialogue session (dialogue.js) is the source of truth; React state
  // mirrors it for rendering. Spoken effects are Bambara; fr is screen-only.
  const sess = useRef(createSession());
  function sync(s) {
    sess.current = s;
    setStep(s.step); setResults(s.results || []); setProduct(s.product);
    setQty(s.qty); setPhone(s.phone); setQuartier(s.quartier);
    S.current = { ...S.current, step: s.step, results: s.results, product: s.product, qty: s.qty, phone: s.phone, quartier: s.quartier, notFound: s.notFound };
  }
  async function speakEffects(g, effects) {
    for (const e of effects || []) {
      if (!alive(g)) return;
      if (e.type === 'speak' && PHRASES[e.key]) await say(g, () => speakPhrase(PHRASES[e.key], e.rate));
      else if (e.type === 'say') await say(g, () => speakBm(e.bm, e.rate));
    }
  }
  async function prompt(g) {
    if (sess.current.step === 'seek' && !toured.current) {
      await say(g, () => tour(g));
      sess.current.lastPrompt = [{ type: 'speak', key: 'whatSeek' }];
      return;
    }
    await speakEffects(g, promptFor(sess.current));
  }
  async function handleEffects(g, effects) {
    await speakEffects(g, (effects || []).filter((e) => !['search', 'present', 'navigate'].includes(e.type)));
    if (!alive(g)) return false;
    if ((effects || []).some((e) => e.type === 'present')) { await say(g, () => tour(g)); }
    const nav = (effects || []).find((e) => e.type === 'navigate');
    if (nav) { navigate(nav.to, { state: { from: '/assistant-vocal' } }); return false; }
    return true;
  }

  async function search(raw) {
    setBusy(true); setMsg('');
    const { text, words } = expandQuery(raw);
    try {
      let list = [];
      for (const q of [text, ...words]) {
        if (!q) continue;
        const r = await api(`/api/products?q=${encodeURIComponent(q)}&limit=6`);
        list = Array.isArray(r.products) ? r.products.filter((x) => x?.id) : [];
        if (list.length) break;
      }
      if (list.length) {
        sync(applySearchResults(sess.current, list, false, raw));
      } else {
        const all = await loadCatalogue();
        const alt = all.filter((x) => words.some((w) => norm(x.name).includes(norm(w)))).slice(0, 3);
        const use = alt.length ? alt : all.slice(0, 3);
        sync(applySearchResults(sess.current, use, true, raw));
        setMsg(all.every((x) => x.demo)
          ? 'Catalogue réel vide — exemples démo, aucune vraie commande.'
          : 'Introuvable — voici des alternatives présentes sur Yobou.');
      }
    } catch {
      sync(applySearchResults(sess.current, DEMO, true, raw));
      setMsg('Connexion catalogue impossible — mode démo.');
    } finally { setBusy(false); }
  }

  const TERMINAL = ['done', 'cancelled', 'human', 'bye', 'stuck'];
  async function runLoop(fromStep, skipFirstPrompt = false) {
    const g = ++gen.current;
    if (fromStep) sync({ ...sess.current, step: fromStep });
    let needPrompt = !skipFirstPrompt;
    while (alive(g) && !TERMINAL.includes(sess.current.step)) {
      if (needPrompt) await prompt(g);
      needPrompt = false;
      if (!alive(g)) return;
      const heardText = await listenOnce(); if (!alive(g)) return;
      if (heardText === null) { setMsg('Micro non disponible ici — touchez un choix ou écrivez.'); return; }
      if (!heardText.trim()) {
        // Silence is not a wrong answer: gentle nudge, then tap/human.
        sess.current = { ...sess.current, misses: (sess.current.misses || 0) + 1 };
        if (sess.current.misses >= 3) {
          sync({ ...sess.current, step: 'stuck' });
          setMsg("Je n'ai rien entendu. Touchez un choix, ou dites « mɔgɔ » pour une personne.");
          break;
        }
        await speakEffects(g, [{ type: 'speak', key: 'notUnderstood' }]);
        continue; // listen again, no full re-prompt
      }
      const r = handleUtterance(sess.current, heardText);
      sync(r.session);
      const searchEffect = r.effects.find((e) => e.type === 'search');
      if (!(await handleEffects(g, r.effects))) return;
      if (!alive(g)) return;
      if (searchEffect) { await search(searchEffect.query); needPrompt = true; continue; }
      if (r.reprompt && !TERMINAL.includes(sess.current.step)) {
        await speakEffects(g, promptFor(sess.current));
      }
      // else: scenario speech already ended with a question — just listen.
    }
    if (!alive(g)) return;
    sync(sess.current);
    await speakEffects(g, promptFor(sess.current));
  }

  function start(fromStep = 'greeting') { setNeedTap(false); setStarted(true); setMsg(''); runLoop(fromStep); }

  const booted = useRef(false);
  useEffect(() => {
    if (!bootDone || booted.current) return;
    booted.current = true;
    sess.current = createSession({ connected, userName: user?.name || '' });
    sync(sess.current);
    let cancelled = false;
    (async () => {
      const ok = await playFile(`${BASE}voice-prompts-sample/${PHRASES.greetingIssa.audio}`);
      if (cancelled) return;
      if (ok) { setStarted(true); runLoop('greeting', true); } // greeting already played
      else setNeedTap(true);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bootDone]);

  const Phrase = ({ p, extra }) => (
    <div className="bg-white rounded-2xl p-4 my-3 shadow">
      <p className="text-xl font-bold" lang="bm">{p.bm}</p>
      <p className="text-on-surface-variant">{p.fr}{extra ? ` ${extra}` : ''}</p>
      <button className="mt-2 underline" onClick={() => speakPhrase(p)}>🔊 Écouter (voix IA échantillon, gratuite — voix d'Issa à venir)</button>
    </div>
  );
  const Big = ({ children, onClick, ghost }) => (
    <button onClick={onClick} className={`min-h-[56px] px-6 py-3 m-1 rounded-full text-lg font-bold ${ghost ? 'bg-white text-primary border' : 'bg-primary text-white'}`}>{children}</button>
  );
  const go = (st) => { stopAll(); sync({ ...sess.current, step: st }); if (started && voiceOn) runLoop(st); };
  const tapSay = async (text) => {
    stopAll();
    const r = handleUtterance(sess.current, text); sync(r.session);
    const g = ++gen.current;
    if (!(await handleEffects(g, r.effects))) return;
    if (started && voiceOn && !TERMINAL.includes(sess.current.step)) runLoop(sess.current.step);
    else if (voiceOn) { setStarted(true); runLoop(sess.current.step); }
  };
  const steps = ['greeting', 'seek', 'results', 'qty', 'phone', 'quartier', 'summary'];
  const stepIdx = Math.max(0, steps.indexOf(step === 'phoneCheck' ? 'phone' : step === 'wellbeing' || step === 'account' ? 'greeting' : step));

  return (
    <div className="p-4 max-w-xl mx-auto pb-32">
      <h1 className="text-2xl font-extrabold">🛒 Assistant vocal Yobou</h1>
      <p className="text-sm text-on-surface-variant">{ASR_NOTE} Aucune commande sans votre « oui » final. Paiement à la livraison.</p>
      <div className="flex gap-1 my-3" aria-label="Progression">
        {steps.map((s, i) => <div key={s} className={`h-2 flex-1 rounded ${i <= stepIdx ? 'bg-primary' : 'bg-gray-200'}`} />)}
      </div>
      {msg && <p className="bg-amber-100 rounded-xl p-3 my-3">{msg}</p>}

      <div className="flex flex-wrap gap-2 my-2">
        {voiceOn
          ? <Big ghost onClick={() => { stopAll(); setVoiceOn(false); setStarted(false); setNeedTap(false); }}>🔇 Couper la voix — je sais lire/écrire</Big>
          : <Big onClick={() => { setVoiceOn(true); start(sess.current.step || 'greeting'); }}>🔊 Activer la voix Bambara</Big>}
        <Link to="/search/photo" className="min-h-[56px] px-6 py-3 m-1 rounded-full text-lg font-bold bg-white text-primary border inline-flex items-center">📷 Chercher par photo</Link>
      </div>
      {!voiceOn && <p className="bg-white rounded-2xl p-4 my-3 shadow">Voix coupée. Écrivez ci-dessous, touchez les choix, ou cherchez par photo. Paiement à la livraison, livraison à confirmer.</p>}
      {needTap && !started && voiceOn && (
        <button onClick={() => start('greeting')} className="w-full min-h-[96px] my-4 rounded-3xl bg-primary text-white text-2xl font-extrabold shadow-lg">
          ▶️ Touchez pour commencer — ensuite, parlez seulement
        </button>
      )}
      {started && (
        <div className={`rounded-2xl p-4 my-3 text-center text-xl font-bold ${listening ? 'bg-green-100' : speaking ? 'bg-blue-100' : 'bg-white'}`} aria-live="polite">
          {listening ? '🎤 Je vous écoute… parlez maintenant' : speaking ? '🔊 Écoutez…' : '⏳ Un instant…'}
          {heard && <p className="text-base font-normal mt-1">Vous avez dit : « {heard} »</p>}
          <p className="text-sm font-normal mt-1">A fɔ « ban » walima « mɔgɔ » tuma bɛɛ. (annuler / une personne)</p>
          {speaking && <button className="mt-2 underline font-bold" onClick={() => { toured.current = true; go('seek'); }}>⏭ Passer la présentation, je parle</button>}
        </div>
      )}

      <p className="text-sm my-1">{connected ? '✅ Connecté à Yobou — posez vos questions, je réponds.' : '👋 Pas encore connecté — je vous guide pour vous connecter ou ouvrir un compte.'}</p>
      {(step === 'greeting' || step === 'wellbeing') && <>
        <Phrase p={PHRASES.greetingIssa} />
        {step === 'wellbeing' && <Phrase p={PHRASES.wellbeingAsk} />}
        <div>
          {['waleikum Salam', 'Ça va', 'Salut', 'ani Sogoma', 'Ani kile', 'Ani wula', 'Ani shu'].map((w) => (
            <Big key={w} ghost onClick={() => tapSay(w)}>{w}</Big>
          ))}
        </div>
        {step === 'wellbeing' && <Big onClick={() => tapSay('alhamdoulillah, ca va bien')}>✅ Alhamdoulillah, ça va bien</Big>}
      </>}
      {step === 'account' && <>
        <Phrase p={PHRASES.notConnected} /><Phrase p={PHRASES.accountChoice} />
        <Big onClick={() => tapSay('don')}>🔑 J'ai un compte — me connecter</Big>
        <Big onClick={() => tapSay('compte kura')}>🆕 Ouvrir un compte Yobou</Big>
        <p className="text-sm">Mot de passe : à l'écran seulement, jamais à voix haute.</p>
      </>}
      {step === 'seek' && <>
        <Phrase p={PHRASES.examples} /><Phrase p={PHRASES.whatSeek} />
        {catalogue.length > 0 && (
          <div className="bg-white rounded-2xl p-4 my-3 shadow">
            <p className="font-bold">Présent sur Yobou :</p>
            {catalogue.slice(0, 5).map((p) => <p key={p.id}>{p.name} — {formatFCFA(p.priceCents)}</p>)}
          </div>
        )}
        <div>
          {['malo', 'bazin', 'telefɔni', 'sukaro', 'tulu', 'sabara'].map((w) => (
            <Big key={w} ghost onClick={async () => { stopAll(); setQuery(w); await search(w); if (started && voiceOn) runLoop('results'); }}>{w}</Big>
          ))}
        </div>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ex : malo, bazin, téléphone"
          className="w-full text-xl p-4 rounded-xl border my-2" aria-label="Que cherchez-vous ?" />
        <Big onClick={async () => { stopAll(); await search(query); if (started && voiceOn) runLoop('results'); }}>{busy ? '…' : '🔍 Chercher'}</Big>
      </>}

      {step === 'results' && <>
        <Phrase p={S.current.notFound ? PHRASES.notFound : PHRASES.found} />
        {results.map((p, i) => (
          <div key={p.id} className="bg-white rounded-2xl p-4 my-3 shadow">
            <p className="font-bold text-lg">{i + 1}. {p.name}</p>
            <p className="text-2xl font-extrabold text-primary">{formatFCFA(p.priceCents)}</p>
            <p lang="bm">{bmPrice(p.priceCents)}</p>
            <p className="text-sm">Livraison : à confirmer. {PHRASES.cod.fr}</p>
            <Big onClick={() => { sync({ ...sess.current, product: p, lastProduct: p }); go('qty'); }}>✅ Acheter</Big>
          </div>
        ))}
        <Big ghost onClick={() => go('seek')}>🔍 Chercher autre chose</Big>
      </>}

      {step === 'qty' && product && <>
        <Phrase p={PHRASES.howMany} extra={`${product.name} — ${formatFCFA(product.priceCents)}`} />
        {[1, 2, 3, 5, 10].map((n) => <Big key={n} onClick={() => { const back = sess.current.returnTo === 'summary'; sync({ ...sess.current, qty: n, lastQty: n, returnTo: null }); go(back ? 'summary' : 'phone'); }}>{n}</Big>)}
      </>}

      {step === 'phone' && <>
        <Phrase p={PHRASES.phone} />
        <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="70 00 00 00"
          className="w-full text-xl p-4 rounded-xl border my-2" aria-label="Numéro de téléphone" />
        <Big onClick={() => {
          const v = parsePhone(phone);
          if (v.length < 8) { setMsg('Numéro trop court. Vérifiez.'); return; }
          sync({ ...sess.current, phone: v }); setMsg(''); go('phoneCheck');
        }}>Continuer</Big>
      </>}

      {step === 'phoneCheck' && <>
        <div className="bg-white rounded-2xl p-4 my-3 shadow">
          <p className="text-xl">Je répète votre numéro : <b>{phone.split('').join(' ')}</b>. C'est correct ?</p>
        </div>
        <Big onClick={() => { const back = sess.current.returnTo === 'summary'; sync({ ...sess.current, returnTo: null }); go(back ? 'summary' : 'quartier'); }}>✅ Oui, correct</Big>
        <Big ghost onClick={() => go('phone')}>✏️ Corriger</Big>
      </>}

      {step === 'quartier' && <>
        <Phrase p={PHRASES.quartier} />
        <input value={quartier} onChange={(e) => setQuartier(e.target.value)} placeholder="Quartier + repère"
          className="w-full text-xl p-4 rounded-xl border my-2" aria-label="Quartier et repère" />
        <Big onClick={() => { sync({ ...sess.current, quartier }); go('summary'); }}>Continuer</Big>
      </>}

      {step === 'summary' && product && <>
        <div className="bg-white rounded-2xl p-4 my-3 shadow text-lg">
          <p><b>{qty} × {product.name}</b> = <b>{formatFCFA(total)}</b></p>
          <p lang="bm">{bmTotal(total)}</p>
          <p>Livraison : à confirmer.</p>
          <p lang="bm">{PHRASES.cod.bm}</p>
          <p>Téléphone : {phone.split('').join(' ')} · Quartier : {quartier || '(non saisi)'}</p>
        </div>
        <Phrase p={PHRASES.changeWhat} /><Phrase p={PHRASES.confirm} />
        <Big onClick={() => { if (!product || !phone || !quartier) { setMsg('Il manque le produit, le numéro ou le quartier.'); return; } go('done'); }}>✅ Oui, je confirme</Big>
        <Big ghost onClick={() => { sync({ ...sess.current, returnTo: 'summary' }); go('qty'); }}>✏️ Quantité</Big>
        <Big ghost onClick={() => { sync({ ...sess.current, returnTo: 'summary' }); go('phone'); }}>✏️ Numéro</Big>
        <Big ghost onClick={() => { sync({ ...sess.current, returnTo: 'summary' }); go('quartier'); }}>✏️ Quartier</Big>
        <Big ghost onClick={() => go('cancelled')}>❌ Non, annuler</Big>
      </>}

      {step === 'done' && <>
        <Phrase p={PHRASES.received} />
        <p>{product?.demo
          ? 'Commande DÉMO confirmée — aucune vraie commande, aucun paiement. (Catalogue réel encore vide.)'
          : 'Confirmé. Terminez dans le panier Yobou : paiement à la livraison seulement.'}</p>
        {!product?.demo && product && <Link className="underline font-bold" to={`/product/${product.id}`}>Ouvrir le produit / panier →</Link>}
        <br /><Big onClick={() => { sync({ ...sess.current, product: null, results: [] }); go('seek'); }}>🔁 Recommencer</Big>
      </>}

      {step === 'cancelled' && <>
        <p className="text-xl my-4">Commande annulée. Aucun paiement.</p>
        <Big onClick={() => go('seek')}>🔁 Recommencer</Big>
      </>}
      {step === 'stuck' && <>
        <p className="text-xl my-4">Je n'ai pas bien entendu. Touchez un choix, réessayez, ou parlez à une personne.</p>
        <Big onClick={() => go('seek')}>🔁 Réessayer</Big>
        <Big ghost onClick={() => go('human')}>🧑 Une personne</Big>
      </>}
      {step === 'bye' && <>
        <Phrase p={PHRASES.thanks} />
        <Big onClick={() => go('seek')}>🔁 Recommencer</Big>
      </>}
      {step === 'human' && <>
        <p className="text-xl my-4">Un instant, une personne de l'équipe Yobou va vous aider (WhatsApp).</p>
        <Big onClick={() => go('seek')}>🔁 Recommencer</Big>
      </>}

      <div className="fixed bottom-20 lg:bottom-4 inset-x-0 flex justify-center gap-2 px-4">
        <Big ghost onClick={() => go('human')}>🧑 Parler à une personne</Big>
        <Big ghost onClick={() => go('cancelled')}>❌ Annuler</Big>
      </div>
    </div>
  );
}
