import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import { formatFCFA } from '../../lib/currency';
import { PHRASES, ASR_NOTE, SYNONYMS, bmNumber, bmPrice, bmTotal, bmDigits } from './phrases';

// Yobou Bambara voice assistant v2 — conversational scenario trees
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
const BM_NUM = { kelen:1, fila:2, fla:2, saba:3, naani:4, nani:4, duuru:5, duru:5, woro:6, wolonfila:7, segin:8, kononton:9, tan:10, mugan:20, fu:0, zero:0 };
const FR_NUM = { zero:0, un:1, une:1, deux:2, trois:3, quatre:4, cinq:5, six:6, sept:7, huit:8, neuf:9, dix:10, onze:11, douze:12, treize:13, quatorze:14, quinze:15, seize:16, vingt:20, trente:30, quarante:40, cinquante:50, soixante:60 };
// Fold Bambara letters too (v1 bug: ɔwɔ/mɔgɔ never matched mogo/awo).
const norm = (s) => (s || '').toLowerCase()
  .replace(/ɛ/g, 'e').replace(/ɔ/g, 'o').replace(/ɲ/g, 'ny')
  .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/['’]/g, ' ');
const YES = /\b(owo|awo|awou|avoue|owo|oui|sonna|d accord|correct|exact|ka nye)\b/;
const NO = /\b(ayi|aie|non|ma nye|faux|erreur)\b/;

function playFile(src) {
  return new Promise((resolve) => {
    const a = new Audio(src); a.volume = 1;
    const done = (ok) => { clearTimeout(t); resolve(ok); };
    const t = setTimeout(() => done(false), 20000);
    a.onended = () => done(true); a.onerror = () => done(false);
    a.play().catch(() => done(false));
  });
}
function ttsBm(text) {
  const sayable = String(text || '').replace(/ɛ/g, 'e').replace(/ɔ/g, 'o').replace(/ɲ/g, 'ny');
  if (!sayable.trim()) return Promise.resolve(false);
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) return resolve(false);
    const u = new SpeechSynthesisUtterance(sayable);
    u.lang = 'fr-FR'; u.volume = 1; u.rate = 0.88; u.pitch = 1; // slow, loud, clear
    const v = speechSynthesis.getVoices().find((x) => x.lang?.startsWith('fr'));
    if (v) u.voice = v;
    const t = setTimeout(() => resolve(true), Math.max(4000, sayable.length * 130));
    u.onend = () => { clearTimeout(t); resolve(true); };
    u.onerror = () => { clearTimeout(t); resolve(false); };
    speechSynthesis.speak(u);
  });
}
async function speakPhrase(p) {
  let played = false;
  if (p.audio) played = await playFile(`${BASE}voice-prompts/${p.audio}`)
    || await playFile(`${BASE}voice-prompts-sample/${p.audio}`);
  if (!played) await ttsBm(p.bm);
}
const speakBm = (text) => ttsBm(text);

export default function VoiceAssistant() {
  const [step, setStep] = useState('seek');
  const [started, setStarted] = useState(false);
  const [needTap, setNeedTap] = useState(false);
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
        let interim = '';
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
  async function tour(g, skipGreeting=false) {
    const items = await loadCatalogue();
    const demo = items.every((p) => p.demo);
    if (!skipGreeting) await speakPhrase(PHRASES.greeting);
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

  async function prompt(g, st) {
    const s = S.current;
    if (st === 'seek') {
      if (!toured.current) { await say(g, () => tour(g, S.current.greeted)); return; }
      await say(g, () => speakPhrase(PHRASES.whatSeek));
    } else if (st === 'results') {
      await say(g, async () => {
        await speakPhrase(s.notFound ? PHRASES.notFound : PHRASES.found);
        for (let i = 0; i < Math.min(3, s.results.length); i++) {
          const pr = s.results[i];
          await speakBm(`Sugandi ${bmNumber(i + 1)}: ${pr.name}. ${bmPrice(pr.priceCents)}`);
        }
        if (s.results.length > 3) await speakBm(`Sugandi wɛrɛw bɛ ekran kan.`);
        await speakPhrase(PHRASES.choose);
      });
    } else if (st === 'qty') {
      await say(g, async () => { await speakBm(s.product?.name || ''); await speakPhrase(PHRASES.howMany); });
    } else if (st === 'phone') {
      await say(g, () => speakPhrase(PHRASES.phone));
    } else if (st === 'phoneCheck') {
      await say(g, async () => { await speakBm(`N bɛ i ka nimɔrɔ segin k'a fɔ: ${bmDigits(s.phone)}.`); await speakPhrase(PHRASES.phoneCheck); });
    } else if (st === 'quartier') {
      await say(g, () => speakPhrase(PHRASES.quartier));
    } else if (st === 'summary') {
      const tot = s.product ? s.product.priceCents * s.qty : 0;
      await say(g, async () => {
        await speakBm(`${bmNumber(s.qty)} ${s.product?.name || ''}. ${bmTotal(tot)}`);
        if (s.quartier) await speakBm(`Karche: ${s.quartier}.`);
        await speakPhrase(PHRASES.delivery);
        await speakPhrase(PHRASES.cod);
        await speakPhrase(PHRASES.changeWhat);
        await speakPhrase(PHRASES.confirm);
      });
    }
  }

  function expandQuery(raw) {
    const t = norm(raw)
      .replace(/\b(je cherche|je veux|je voudrais|donnez moi|montrez moi|n be|be nini|nini|a fo|i be|san|fe)\b/g, ' ')
      .replace(/\s+/g, ' ').trim();
    const words = t.split(/\W+/).filter((w) => w.length > 2);
    const mapped = words.map((w) => SYNONYMS[w] || w);
    return { text: mapped.join(' ') || raw.trim(), words: mapped };
  }

  async function search(raw) {
    setBusy(true); setMsg('');
    const { text, words } = expandQuery(raw);
    try {
      let list = [];
      for (const q of [text, ...words]) {
        if (!q) continue;
        const r = await api(`/api/products?q=${encodeURIComponent(q)}&limit=6`);
        list = Array.isArray(r.products) ? r.products.filter((p) => p?.id) : [];
        if (list.length) break;
      }
      if (list.length) {
        setResults(list); S.current.results = list; S.current.notFound = false;
      } else {
        // Not-found scenario: alternatives from what is present, labelled.
        const all = await loadCatalogue();
        const alt = all.filter((p) => words.some((w) => norm(p.name).includes(norm(w)))).slice(0, 3);
        const use = alt.length ? alt : all.slice(0, 3);
        setResults(use); S.current.results = use; S.current.notFound = true;
        setMsg(all.every((p) => p.demo)
          ? 'Catalogue réel vide — exemples démo, aucune vraie commande.'
          : 'Introuvable — voici des alternatives présentes sur Yobou.');
      }
    } catch {
      setResults(DEMO); S.current.results = DEMO; S.current.notFound = true;
      setMsg('Connexion catalogue impossible — mode démo.');
    } finally { setBusy(false); }
  }

  function parseNumber(t) {
    const s = norm(t);
    const d = s.match(/\d+/); if (d) return parseInt(d[0], 10);
    const w = s.split(/\W+/).filter(Boolean);
    // Bambara compounds: tan ni kelen=11, mugan ni fila=22, bi saba=30
    for (let i = 0; i < w.length; i++) {
      if (w[i] === 'bi' && BM_NUM[w[i + 1]] >= 3) return BM_NUM[w[i + 1]] * 10 + (w[i + 2] === 'ni' ? (BM_NUM[w[i + 3]] || 0) : 0);
      if ((w[i] === 'tan' || w[i] === 'mugan') && w[i + 1] === 'ni' && BM_NUM[w[i + 2]] != null) return BM_NUM[w[i]] + BM_NUM[w[i + 2]];
      if (w[i] === 'dix' && FR_NUM[w[i + 1]] >= 7) return 10 + FR_NUM[w[i + 1]];
    }
    for (const x of w) { if (x in BM_NUM && BM_NUM[x] > 0) return BM_NUM[x]; if (x in FR_NUM && FR_NUM[x] > 0) return FR_NUM[x]; }
    return null;
  }
  function parsePhone(raw) {
    let digits = String(raw).replace(/\D/g, '');
    if (digits.startsWith('223') && digits.length > 8) digits = digits.slice(3);
    if (digits.length < 8) {
      digits = norm(raw).split(/\W+/).map((w) => {
        if (/^\d+$/.test(w)) return w;
        if (w in BM_NUM) return String(BM_NUM[w]);
        if (w in FR_NUM && FR_NUM[w] < 10) return String(FR_NUM[w]);
        return '';
      }).join('');
      if (digits.startsWith('223') && digits.length > 8) digits = digits.slice(3);
    }
    return digits.slice(0, 8);
  }

  // Scenario dialogue tree. Returns next step, 'stay' (re-prompt same step
  // with scenario speech already queued in S.current.sayNext), or null.
  async function handle(st, raw, g) {
    const t = norm(raw);
    if (/\b(annuler|annule|stop|arreter|ban|dabila)\b/.test(t)) return 'cancelled';
    if (/\b(personne|humain|aide|agent|mogo|deme|whatsapp)\b/.test(t)) return 'human';
    if (st === 'seek') {
      if (/\b(aide|exemple|misali|mun be|qu est ce|que vendez|present)\b/.test(t)) {
        await say(g, async () => { await speakPhrase(PHRASES.help); await speakPhrase(PHRASES.examples); });
        return 'stay';
      }
      if (/\b(livraison|dili|paiement|wari sara|cash|cod)\b/.test(t) && t.split(/\W+/).length < 6) {
        await say(g, async () => { await speakPhrase(PHRASES.delivery); await speakPhrase(PHRASES.cod); await speakPhrase(PHRASES.whatSeek); });
        return 'stay';
      }
      const { text } = expandQuery(raw);
      if (text.length < 2) return null;
      setQuery(text); await say(g, () => speakPhrase(PHRASES.searching)); await search(raw);
      return 'results';
    }
    if (st === 'results') {
      const res = S.current.results;
      if (/\b(songo|joli|prix|combien|coute)\b/.test(t) && !parseNumber(t)) {
        await say(g, async () => { for (const p of res.slice(0, 3)) await speakBm(`${p.name}. ${bmPrice(p.priceCents)}`); await speakPhrase(PHRASES.choose); });
        return 'stay';
      }
      if (/\b(gelen|cher|trop|dogo|moins|reduction|remise|negoci|diminue)\b/.test(t)) {
        const sorted = [...res].sort((a, b) => a.priceCents - b.priceCents);
        setResults(sorted); S.current.results = sorted;
        await say(g, async () => {
          await speakPhrase(PHRASES.tooExpensive);
          await speakPhrase(PHRASES.cheaper);
          await speakBm(`${sorted[0].name}. ${bmPrice(sorted[0].priceCents)}`);
          await speakPhrase(PHRASES.choose);
        });
        return 'stay';
      }
      if (/\b(autre|were|non|ayi)\b/.test(t) && !YES.test(t)) return 'seek';
      const n = parseNumber(t);
      const pick = (n && res[n - 1]) || (YES.test(t) || /\b(acheter|san|premier|celui)\b/.test(t) ? res[0] : null)
        || res.find((p) => norm(p.name).split(/\W+/).some((w) => w.length > 3 && t.includes(w)));
      if (!pick) return null;
      setProduct(pick); S.current.product = pick; return 'qty';
    }
    if (st === 'qty') {
      const n = parseNumber(t);
      if (!n || n < 1 || n > 99) { await say(g, () => speakPhrase(PHRASES.qtyAgain)); return 'stay'; }
      setQty(n); S.current.qty = n; return 'phone';
    }
    if (st === 'phone') {
      const v = parsePhone(raw);
      if (v.length < 8) { setMsg('Numéro trop court (8 chiffres).'); await say(g, () => speakPhrase(PHRASES.phoneShort)); return 'stay'; }
      setPhone(v); S.current.phone = v; setMsg(''); return 'phoneCheck';
    }
    if (st === 'phoneCheck') {
      if (YES.test(t)) return 'quartier';
      if (NO.test(t) || /\b(corriger|changer)\b/.test(t)) return 'phone';
      return null;
    }
    if (st === 'quartier') {
      if (raw.trim().length < 2) return null;
      setQuartier(raw.trim()); S.current.quartier = raw.trim(); return 'summary';
    }
    if (st === 'summary') {
      if (/\b(hake|quantite|combien)\b/.test(t)) return 'qty';
      if (/\b(nimoro|numero|telephone)\b/.test(t)) return 'phone';
      if (/\b(karche|quartier|adresse|yoro)\b/.test(t)) return 'quartier';
      if (/\b(autre|were|produit|fen)\b/.test(t) && /\b(changer|yelema)\b/.test(t)) return 'seek';
      if (NO.test(t)) return 'cancelled';
      if (YES.test(t) || /\b(confirme|confirmer)\b/.test(t)) return 'done';
      return null;
    }
    return null;
  }

  async function runLoop(fromStep) {
    const g = ++gen.current;
    let st = fromStep; let misses = 0;
    while (alive(g) && !['done', 'cancelled', 'human'].includes(st)) {
      setStep(st); S.current.step = st;
      await prompt(g, st); if (!alive(g)) return;
      const heardText = await listenOnce(); if (!alive(g)) return;
      if (heardText === null) { setMsg('Micro non disponible ici — touchez un choix ou écrivez.'); return; }
      if (!heardText.trim()) {
        misses += 1;
        if (misses === 2) { await say(g, async () => { await speakPhrase(PHRASES.notUnderstood); await speakPhrase(PHRASES.help); }); continue; }
        if (misses >= 3) { setMsg("Je n'ai rien entendu. Touchez un choix, ou Démarrer pour réessayer."); return; }
        await say(g, () => speakPhrase(PHRASES.notUnderstood)); continue;
      }
      const next = await handle(st, heardText, g); if (!alive(g)) return;
      if (!next) {
        misses += 1;
        if (misses >= 3) { setMsg('Touchez un choix à l’écran, ou dites « une personne ».'); await say(g, () => speakPhrase(PHRASES.help)); return; }
        await say(g, () => speakPhrase(PHRASES.notUnderstood)); continue;
      }
      misses = 0;
      if (next === 'stay') continue; // scenario speech done; re-prompt same step
      st = next;
    }
    if (!alive(g)) return;
    setStep(st);
    if (st === 'done') await say(g, async () => { await speakPhrase(PHRASES.received); await speakPhrase(PHRASES.cod); await speakPhrase(PHRASES.thanks); });
    if (st === 'cancelled') await say(g, () => speakPhrase(PHRASES.cancelled));
    if (st === 'human') await say(g, () => speakPhrase(PHRASES.human));
  }

  function start(fromStep = 'seek') { setNeedTap(false); setStarted(true); setMsg(''); runLoop(fromStep); }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ok = await playFile(`${BASE}voice-prompts-sample/${PHRASES.greeting.audio}`);
      if (cancelled) return;
      if (ok) { setStarted(true); S.current.greeted = true; runLoop('seek'); }
      else setNeedTap(true);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
  const go = (st) => { stopAll(); setStep(st); if (started) runLoop(st); };
  const steps = ['seek', 'results', 'qty', 'phone', 'quartier', 'summary'];
  const stepIdx = Math.max(0, steps.indexOf(step === 'phoneCheck' ? 'phone' : step));

  return (
    <div className="p-4 max-w-xl mx-auto pb-32">
      <h1 className="text-2xl font-extrabold">🛒 Assistant vocal Yobou</h1>
      <p className="text-sm text-on-surface-variant">{ASR_NOTE} Aucune commande sans votre « oui » final. Paiement à la livraison.</p>
      <div className="flex gap-1 my-3" aria-label="Progression">
        {steps.map((s, i) => <div key={s} className={`h-2 flex-1 rounded ${i <= stepIdx ? 'bg-primary' : 'bg-gray-200'}`} />)}
      </div>
      {msg && <p className="bg-amber-100 rounded-xl p-3 my-3">{msg}</p>}

      {needTap && !started && (
        <button onClick={() => start('seek')} className="w-full min-h-[96px] my-4 rounded-3xl bg-primary text-white text-2xl font-extrabold shadow-lg">
          ▶️ Touchez pour commencer — ensuite, parlez seulement
        </button>
      )}
      {started && (
        <div className={`rounded-2xl p-4 my-3 text-center text-xl font-bold ${listening ? 'bg-green-100' : speaking ? 'bg-blue-100' : 'bg-white'}`} aria-live="polite">
          {listening ? '🎤 Je vous écoute… parlez maintenant' : speaking ? '🔊 Écoutez…' : '⏳ Un instant…'}
          {heard && <p className="text-base font-normal mt-1">Vous avez dit : « {heard} »</p>}
          <p className="text-sm font-normal mt-1">A fɔ « ban » walima « mɔgɔ » tuma bɛɛ. (annuler / une personne)</p>
        </div>
      )}

      {step === 'seek' && <>
        <Phrase p={PHRASES.greeting} /><Phrase p={PHRASES.examples} /><Phrase p={PHRASES.whatSeek} />
        {catalogue.length > 0 && (
          <div className="bg-white rounded-2xl p-4 my-3 shadow">
            <p className="font-bold">Présent sur Yobou :</p>
            {catalogue.slice(0, 5).map((p) => <p key={p.id}>{p.name} — {formatFCFA(p.priceCents)}</p>)}
          </div>
        )}
        <div>
          {['malo', 'bazin', 'telefɔni', 'sukaro', 'tulu', 'sabara'].map((w) => (
            <Big key={w} ghost onClick={async () => { stopAll(); setQuery(w); await search(w); setStep('results'); if (started) runLoop('results'); }}>{w}</Big>
          ))}
        </div>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ex : malo, bazin, téléphone"
          className="w-full text-xl p-4 rounded-xl border my-2" aria-label="Que cherchez-vous ?" />
        <Big onClick={async () => { stopAll(); await search(query); setStep('results'); if (started) runLoop('results'); }}>{busy ? '…' : '🔍 Chercher'}</Big>
      </>}

      {step === 'results' && <>
        <Phrase p={S.current.notFound ? PHRASES.notFound : PHRASES.found} />
        {results.map((p, i) => (
          <div key={p.id} className="bg-white rounded-2xl p-4 my-3 shadow">
            <p className="font-bold text-lg">{i + 1}. {p.name}</p>
            <p className="text-2xl font-extrabold text-primary">{formatFCFA(p.priceCents)}</p>
            <p lang="bm">{bmPrice(p.priceCents)}</p>
            <p className="text-sm">Livraison : à confirmer. {PHRASES.cod.fr}</p>
            <Big onClick={() => { setProduct(p); S.current.product = p; go('qty'); }}>✅ Acheter</Big>
          </div>
        ))}
        <Big ghost onClick={() => go('seek')}>🔍 Chercher autre chose</Big>
      </>}

      {step === 'qty' && product && <>
        <Phrase p={PHRASES.howMany} extra={`${product.name} — ${formatFCFA(product.priceCents)}`} />
        {[1, 2, 3, 5, 10].map((n) => <Big key={n} onClick={() => { setQty(n); S.current.qty = n; go('phone'); }}>{n}</Big>)}
      </>}

      {step === 'phone' && <>
        <Phrase p={PHRASES.phone} />
        <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="70 00 00 00"
          className="w-full text-xl p-4 rounded-xl border my-2" aria-label="Numéro de téléphone" />
        <Big onClick={() => {
          const v = parsePhone(phone);
          if (v.length < 8) { setMsg('Numéro trop court. Vérifiez.'); return; }
          setPhone(v); S.current.phone = v; setMsg(''); go('phoneCheck');
        }}>Continuer</Big>
      </>}

      {step === 'phoneCheck' && <>
        <div className="bg-white rounded-2xl p-4 my-3 shadow">
          <p className="text-xl">Je répète votre numéro : <b>{phone.split('').join(' ')}</b>. C'est correct ?</p>
        </div>
        <Big onClick={() => go('quartier')}>✅ Oui, correct</Big>
        <Big ghost onClick={() => go('phone')}>✏️ Corriger</Big>
      </>}

      {step === 'quartier' && <>
        <Phrase p={PHRASES.quartier} />
        <input value={quartier} onChange={(e) => setQuartier(e.target.value)} placeholder="Quartier + repère"
          className="w-full text-xl p-4 rounded-xl border my-2" aria-label="Quartier et repère" />
        <Big onClick={() => { S.current.quartier = quartier; go('summary'); }}>Continuer</Big>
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
        <Big onClick={() => go('done')}>✅ Oui, je confirme</Big>
        <Big ghost onClick={() => go('qty')}>✏️ Quantité</Big>
        <Big ghost onClick={() => go('phone')}>✏️ Numéro</Big>
        <Big ghost onClick={() => go('quartier')}>✏️ Quartier</Big>
        <Big ghost onClick={() => go('cancelled')}>❌ Non, annuler</Big>
      </>}

      {step === 'done' && <>
        <Phrase p={PHRASES.received} />
        <p>{product?.demo
          ? 'Commande DÉMO confirmée — aucune vraie commande, aucun paiement. (Catalogue réel encore vide.)'
          : 'Confirmé. Terminez dans le panier Yobou : paiement à la livraison seulement.'}</p>
        {!product?.demo && product && <Link className="underline font-bold" to={`/product/${product.id}`}>Ouvrir le produit / panier →</Link>}
        <br /><Big onClick={() => { setProduct(null); S.current.product = null; go('seek'); }}>🔁 Recommencer</Big>
      </>}

      {step === 'cancelled' && <>
        <p className="text-xl my-4">Commande annulée. Aucun paiement.</p>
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
