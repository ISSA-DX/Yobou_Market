import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import { formatFCFA } from '../../lib/currency';
import { PHRASES, ASR_NOTE } from './phrases';

// Yobou Bambara voice assistant — hands-free conversation (Issa, 2026-12-22).
// On load it tries to speak by itself; browsers may block autoplay/mic, so
// one big tap is allowed to start. After that: it reads aloud (loud, clear,
// sequential — never overlapping), then LISTENS, and acts by itself on what
// the customer says at every step. Tap/text stays only as fallback.
// Bambara = only Issa's existing phrases (phrases.js, ASR spelling to
// confirm); new sales lines are French until Issa records them in Bambara.
// No order without explicit spoken/tapped "oui". COD only, delivery
// "à confirmer", demo labelled while catalogue is empty.

const DEMO = [{ id: 'demo-riz', demo: true, name: 'Riz 25 kg (démo)', priceCents: 18000 },
  { id: 'demo-bazin', demo: true, name: 'Bazin riche (démo)', priceCents: 6500 }];
const BASE = import.meta.env.BASE_URL || '/';
const NUM_WORDS = { zéro:0, un:1, une:1, deux:2, trois:3, quatre:4, cinq:5, six:6, sept:7, huit:8, neuf:9, dix:10, onze:11, douze:12, vingt:20, trente:30, quarante:40, cinquante:50, soixante:60 };
const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function playFile(src) {
  return new Promise((resolve) => {
    const a = new Audio(src); a.volume = 1;
    const done = (ok) => { clearTimeout(t); resolve(ok); };
    const t = setTimeout(() => done(false), 20000);
    a.onended = () => done(true); a.onerror = () => done(false);
    a.play().catch(() => done(false));
  });
}
function ttsFr(text) {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window) || !text) return resolve(false);
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'fr-FR'; u.volume = 1; u.rate = 0.95; u.pitch = 1;
    const t = setTimeout(() => resolve(true), Math.max(4000, text.length * 110));
    u.onend = () => { clearTimeout(t); resolve(true); };
    u.onerror = () => { clearTimeout(t); resolve(false); };
    speechSynthesis.speak(u);
  });
}
// Sequential: Bambara audio (Issa recording, else free AI sample) THEN loud
// French. Awaited by caller — prompts can never overlap.
async function speakPhrase(p, extraFr = '') {
  let played = false;
  if (p.audio) played = await playFile(`${BASE}voice-prompts/${p.audio}`)
    || await playFile(`${BASE}voice-prompts-sample/${p.audio}`);
  if (!played) await ttsFr(p.fr);
  else if (extraFr) await ttsFr(extraFr);
  else await ttsFr(p.fr);
}

export default function VoiceAssistant() {
  const [step, setStep] = useState('seek');
  const [started, setStarted] = useState(false);
  const [needTap, setNeedTap] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [heard, setHeard] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [product, setProduct] = useState(null);
  const [qty, setQty] = useState(1);
  const [phone, setPhone] = useState('');
  const [quartier, setQuartier] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const S = useRef({}); S.current = { step, results, product, qty, phone, quartier };
  const gen = useRef(0); // cancels stale loops
  const recRef = useRef(null);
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
      if (!R) return resolve(null); // no mic API -> tap/text fallback
      const r = new R(); recRef.current = r;
      r.lang = 'fr-FR'; r.interimResults = true; r.maxAlternatives = 1;
      let final = ''; let settled = false;
      const done = (v) => { if (!settled) { settled = true; setListening(false); resolve(v); } };
      const timer = setTimeout(() => { try { r.stop(); } catch { /* noop */ } done(final); }, 15000);
      r.onresult = (e) => {
        let interim = '';
        for (const res of e.results) (res.isFinal ? final += res[0].transcript : interim += res[0].transcript);
        setHeard((final || interim).trim());
      };
      r.onerror = () => { clearTimeout(timer); done(final); };
      r.onend = () => { clearTimeout(timer); done(final); };
      setListening(true); setHeard('');
      try { r.start(); } catch { done(null); }
    });
  }

  async function say(g, fn) { setSpeaking(true); await fn(); if (alive(g)) setSpeaking(false); }

  async function prompt(g, st, skipGreeting=false) {
    const s = S.current;
    if (st === 'seek') {
      await say(g, async () => {
        if (!skipGreeting) await speakPhrase(PHRASES.greeting);
        await ttsFr("Vous êtes sur Yobou, le marché en ligne. Nous avons du riz, du bazin, des téléphones et beaucoup d'autres produits, paiement à la livraison. Dites-moi simplement ce que vous cherchez, par exemple : je cherche du riz.");
      });
    } else if (st === 'results') {
      const list = s.results.map((p, i) => `Choix ${i + 1} : ${p.name}, ${formatFCFA(p.priceCents)}.`).join(' ');
      await say(g, async () => { await speakPhrase(PHRASES.found); await ttsFr(`${list} Dites oui pour acheter le premier, dites le numéro du choix, ou dites autre chose pour chercher autre chose.`); });
    } else if (st === 'qty') {
      await say(g, async () => { await speakPhrase(PHRASES.howMany); await ttsFr(`Combien de ${s.product?.name || ''} voulez-vous ? Dites un nombre, par exemple deux.`); });
    } else if (st === 'phone') {
      await say(g, async () => { await speakPhrase(PHRASES.phone); await ttsFr('Dites votre numéro de téléphone lentement, chiffre par chiffre.'); });
    } else if (st === 'phoneCheck') {
      await say(g, () => ttsFr(`Je répète votre numéro : ${s.phone.split('').join(' ')}. Dites oui si c'est correct, ou non pour corriger.`));
    } else if (st === 'quartier') {
      await say(g, async () => { await speakPhrase(PHRASES.quartier); await ttsFr('Dites votre quartier et un repère proche de chez vous.'); });
    } else if (st === 'summary') {
      const tot = s.product ? s.product.priceCents * s.qty : 0;
      await say(g, async () => {
        await ttsFr(`Résumé : ${s.qty} fois ${s.product?.name}, total ${formatFCFA(tot)}. Livraison à confirmer.`);
        await speakPhrase(PHRASES.cod);
        await speakPhrase(PHRASES.confirm);
        await ttsFr('Dites oui, je confirme, pour terminer. Dites non ou annuler pour arrêter.');
      });
    }
  }

  async function search(q) {
    setBusy(true); setMsg('');
    try {
      const r = await api(`/api/products?q=${encodeURIComponent(q)}&limit=6`);
      const list = Array.isArray(r.products) ? r.products.filter((p) => p?.id) : [];
      if (list.length) { setResults(list); S.current.results = list; }
      else { setResults(DEMO); S.current.results = DEMO; setMsg("Catalogue réel vide pour l'instant — exemples démo, aucune vraie commande."); }
    } catch { setResults(DEMO); S.current.results = DEMO; setMsg('Connexion catalogue impossible — mode démo.'); }
    finally { setBusy(false); }
  }

  function parseNumber(t) {
    const d = t.match(/\d+/); if (d) return parseInt(d[0], 10);
    for (const w of norm(t).split(/\W+/)) if (w in NUM_WORDS) return NUM_WORDS[w];
    return null;
  }
  function parsePhone(t) {
    let digits = t.replace(/\D/g, '');
    if (digits.length < 8) digits = norm(t).split(/\W+/).map((w) => (w in NUM_WORDS && NUM_WORDS[w] < 10 ? String(NUM_WORDS[w]) : '')).join('');
    return digits;
  }

  // Returns next step or null to re-listen same step.
  async function handle(st, raw) {
    const t = norm(raw);
    if (/\b(annuler|annule|stop|arreter)\b/.test(t)) return 'cancelled';
    if (/\b(personne|humain|aide|agent)\b/.test(t)) return 'human';
    if (st === 'seek') {
      const q = raw.replace(/je cherche|je veux|je voudrais|donnez-moi|montrez-moi/gi, '').trim() || raw.trim();
      if (q.length < 2) return null;
      setQuery(q); await search(q); return 'results';
    }
    if (st === 'results') {
      if (/\b(autre|non)\b/.test(t)) return 'seek';
      const n = parseNumber(t);
      const pick = (n && S.current.results[n - 1]) || (/\b(oui|acheter|achete|premier|celui)\b/.test(t) ? S.current.results[0] : null)
        || S.current.results.find((p) => norm(p.name).split(/\W+/).some((w) => w.length > 3 && t.includes(w)));
      if (!pick) return null;
      setProduct(pick); S.current.product = pick; return 'qty';
    }
    if (st === 'qty') {
      const n = parseNumber(t);
      if (!n || n < 1 || n > 99) return null;
      setQty(n); S.current.qty = n; return 'phone';
    }
    if (st === 'phone') {
      const v = parsePhone(raw);
      if (v.length < 8) { setMsg('Numéro trop court, répétez lentement.'); return null; }
      setPhone(v); S.current.phone = v; setMsg(''); return 'phoneCheck';
    }
    if (st === 'phoneCheck') {
      if (/\b(oui|correct|exact|bon)\b/.test(t)) return 'quartier';
      if (/\b(non|corriger|faux|erreur)\b/.test(t)) return 'phone';
      return null;
    }
    if (st === 'quartier') {
      if (raw.trim().length < 2) return null;
      setQuartier(raw.trim()); S.current.quartier = raw.trim(); return 'summary';
    }
    if (st === 'summary') {
      if (/\b(corriger|changer)\b/.test(t)) return 'phone';
      if (/\b(non)\b/.test(t)) return 'cancelled';
      if (/\b(oui|confirme|confirmer|d accord)\b/.test(t)) return 'done';
      return null;
    }
    return null;
  }

  async function runLoop(fromStep, skipGreeting=false) {
    const g = ++gen.current;
    let st = fromStep; let misses = 0;
    while (alive(g) && !['done', 'cancelled', 'human'].includes(st)) {
      setStep(st); S.current.step = st;
      await prompt(g, st, skipGreeting); skipGreeting=false; if (!alive(g)) return;
      const heardText = await listenOnce(); if (!alive(g)) return;
      if (heardText === null) { setMsg('Micro non disponible ici — touchez un choix ou écrivez.'); return; }
      if (!heardText.trim()) {
        misses += 1;
        if (misses >= 2) { setMsg("Je n'ai rien entendu. Touchez un choix, ou touchez Démarrer pour réessayer."); await say(g, () => speakPhrase(PHRASES.notUnderstood)); return; }
        await say(g, () => speakPhrase(PHRASES.notUnderstood)); continue;
      }
      misses = 0;
      const next = await handle(st, heardText); if (!alive(g)) return;
      if (!next) { await say(g, () => speakPhrase(PHRASES.notUnderstood)); continue; }
      st = next;
    }
    if (!alive(g)) return;
    setStep(st);
    if (st === 'done') await say(g, async () => { await speakPhrase(PHRASES.received); await ttsFr(S.current.product?.demo ? 'Commande démo confirmée, aucune vraie commande, aucun paiement.' : 'Confirmé. Paiement à la livraison seulement.'); });
    if (st === 'cancelled') await say(g, () => ttsFr('Commande annulée. Aucun paiement. Merci.'));
    if (st === 'human') await say(g, () => ttsFr("Un instant, une personne de l'équipe Yobou va vous aider sur WhatsApp."));
  }

  async function start(fromStep = 'seek') {
    setNeedTap(false); setStarted(true); setMsg('');
    runLoop(fromStep);
  }

  // Autoplay attempt on load: if the browser blocks sound, show one big tap.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ok = await playFile(`${BASE}voice-prompts-sample/${PHRASES.greeting.audio}`);
      if (cancelled) return;
      if (ok) { setStarted(true); runLoop('seek', true); }
      else setNeedTap(true);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const Phrase = ({ p, extra }) => (
    <div className="bg-white rounded-2xl p-4 my-3 shadow">
      <p className="text-xl font-bold" lang="bm">{p.bm}</p>
      <p className="text-on-surface-variant">{p.fr}{extra ? ` ${extra}` : ''}</p>
      <button className="mt-2 underline" onClick={() => speakPhrase(p, extra)}>🔊 Écouter (voix IA échantillon, gratuite — voix d'Issa à venir)</button>
    </div>
  );
  const Big = ({ children, onClick, ghost }) => (
    <button onClick={onClick} className={`min-h-[56px] px-6 py-3 m-1 rounded-full text-lg font-bold ${ghost ? 'bg-white text-primary border' : 'bg-primary text-white'}`}>{children}</button>
  );
  const go = (st) => { stopAll(); setStep(st); if (started) runLoop(st); };

  return (
    <div className="p-4 max-w-xl mx-auto pb-32">
      <h1 className="text-2xl font-extrabold">🛒 Assistant vocal Yobou</h1>
      <p className="text-sm text-on-surface-variant">{ASR_NOTE} Aucune commande sans votre « oui » final. Paiement à la livraison.</p>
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
          <p className="text-sm font-normal mt-1">Dites « annuler » ou « une personne » à tout moment.</p>
        </div>
      )}

      {step === 'seek' && <>
        <Phrase p={PHRASES.greeting} /><Phrase p={PHRASES.whatSeek} />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ex : riz, bazin, téléphone"
          className="w-full text-xl p-4 rounded-xl border my-2" aria-label="Que cherchez-vous ?" />
        <Big onClick={async () => { stopAll(); await search(query); setStep('results'); if (started) runLoop('results'); }}>{busy ? '…' : '🔍 Chercher'}</Big>
      </>}

      {step === 'results' && <>
        <Phrase p={PHRASES.found} />
        {results.map((p) => (
          <div key={p.id} className="bg-white rounded-2xl p-4 my-3 shadow">
            <p className="font-bold text-lg">{p.name}</p>
            <p className="text-2xl font-extrabold text-primary">{formatFCFA(p.priceCents)}</p>
            <p lang="bm">{PHRASES.price.bm}</p>
            <p className="text-sm">Livraison : à confirmer. {PHRASES.cod.fr}</p>
            <Big onClick={() => { setProduct(p); S.current.product = p; go('qty'); }}>✅ Acheter</Big>
          </div>
        ))}
        <Big ghost onClick={() => go('seek')}>🔍 Chercher autre chose</Big>
      </>}

      {step === 'qty' && product && <>
        <Phrase p={PHRASES.howMany} extra={`${product.name} — ${formatFCFA(product.priceCents)}`} />
        {[1, 2, 3, 5].map((n) => <Big key={n} onClick={() => { setQty(n); S.current.qty = n; go('phone'); }}>{n}</Big>)}
      </>}

      {step === 'phone' && <>
        <Phrase p={PHRASES.phone} />
        <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="70 00 00 00"
          className="w-full text-xl p-4 rounded-xl border my-2" aria-label="Numéro de téléphone" />
        <Big onClick={() => {
          const v = phone.replace(/\D/g, '');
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
          <p lang="bm">{PHRASES.total.bm}</p>
          <p>Livraison : à confirmer.</p>
          <p lang="bm">{PHRASES.cod.bm}</p>
          <p>{PHRASES.cod.fr}</p>
          <p>Téléphone : {phone.split('').join(' ')} · Quartier : {quartier || '(non saisi)'}</p>
        </div>
        <Phrase p={PHRASES.confirm} />
        <Big onClick={() => go('done')}>✅ Oui, je confirme</Big>
        <Big ghost onClick={() => go('phone')}>✏️ Corriger</Big>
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
