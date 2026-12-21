import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import { formatFCFA } from '../../lib/currency';
import { PHRASES, ASR_NOTE } from './phrases';

// Yobou Bambara voice assistant — customer platform only.
// Flow: greeting → search real catalogue → product+price → buy? → quantity
// → phone (read-back) → quartier → summary → COD (separate phrase) →
// explicit confirmation. No order is placed by voice alone: confirmation
// adds the product to the normal cart/checkout path (real product) or ends
// as a labelled demo (demo product, catalogue still empty).
// Bambara text = Issa's live phrases, ASR spelling unconfirmed (phrases.js).
// Prompt audio: /voice-prompts/<file> when Issa recordings land; French TTS fallback.

const DEMO = [{ id: 'demo-riz', demo: true, name: 'Riz 25 kg (démo)', priceCents: 18000 },
  { id: 'demo-bazin', demo: true, name: 'Bazin riche (démo)', priceCents: 6500 }];

// Prompt audio priority: 1) Issa clean recordings /voice-prompts/<file>
// 2) FREE AI sample voice /voice-prompts-sample/<file> (gTTS fr voice reading
// Bambara ASR text, approved by Issa 2026-12-22, no paid service/card)
// 3) browser TTS Bambara text, then French.
function speak(phrase, extraFr = '') {
  const frText = `${phrase.fr} ${extraFr}`.trim();
  const tryPlay = (src, next) => { const a = new Audio(src); a.play().catch(next); };
  const base = import.meta.env.BASE_URL || '/';
  if (phrase.audio) {
    tryPlay(`${base}voice-prompts/${phrase.audio}`,
      () => tryPlay(`${base}voice-prompts-sample/${phrase.audio}`,
        () => tts(phrase.bm, 'bm', () => tts(frText, 'fr-FR'))));
  } else tts(phrase.bm, 'bm', () => tts(frText, 'fr-FR'));
}
function tts(text, lang = 'fr-FR', onFail) {
  if ('speechSynthesis' in window) {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    if (onFail) u.onerror = onFail;
    speechSynthesis.speak(u);
  } else if (onFail) onFail();
}

export default function VoiceAssistant() {
  const [step, setStep] = useState('seek'); // seek|results|qty|phone|phoneCheck|quartier|summary|done|cancelled|human
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [product, setProduct] = useState(null);
  const [qty, setQty] = useState(1);
  const [phone, setPhone] = useState('');
  const [quartier, setQuartier] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const total = product ? product.priceCents * qty : 0;

  async function search(q) {
    setBusy(true); setMsg('');
    try {
      const r = await api(`/api/products?q=${encodeURIComponent(q)}&limit=6`);
      const list = Array.isArray(r.products) ? r.products.filter((p) => p?.id) : [];
      if (list.length) { setResults(list); setStep('results'); speak(PHRASES.found); }
      else { setResults(DEMO); setStep('results'); setMsg("Catalogue réel vide pour l'instant — exemples démo ci-dessous, aucune vraie commande."); speak(PHRASES.found); }
    } catch {
      setResults(DEMO); setStep('results');
      setMsg('Connexion catalogue impossible — mode démo.');
    } finally { setBusy(false); }
  }

  function mic() {
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!R) { setMsg('Micro non disponible ici. Écrivez ou touchez un choix.'); speak(PHRASES.notUnderstood); return; }
    const r = new R(); r.lang = 'fr-FR'; // Bambara ASR not deployment-grade yet (SPEC 2026-12-19)
    r.onresult = (e) => { const t = e.results[0][0].transcript; setQuery(t); search(t); };
    r.onerror = () => { setMsg("Je n'ai pas bien entendu. Réessayez lentement."); speak(PHRASES.notUnderstood); };
    r.start();
  }

  const Phrase = ({ p, extra }) => (
    <div className="bg-white rounded-2xl p-4 my-3 shadow">
      <p className="text-xl font-bold" lang="bm">{p.bm}</p>
      <p className="text-on-surface-variant">{p.fr}{extra ? ` ${extra}` : ''}</p>
      <button className="mt-2 underline" onClick={() => speak(p, extra)}>🔊 Écouter (voix IA échantillon, gratuite — voix d'Issa à venir)</button>
    </div>
  );
  const Big = ({ children, onClick, ghost }) => (
    <button onClick={onClick} className={`min-h-[56px] px-6 py-3 m-1 rounded-full text-lg font-bold ${ghost ? 'bg-white text-primary border' : 'bg-primary text-white'}`}>{children}</button>
  );

  return (
    <div className="p-4 max-w-xl mx-auto pb-32">
      <h1 className="text-2xl font-extrabold">🛒 Assistant vocal Yobou</h1>
      <p className="text-sm text-on-surface-variant">{ASR_NOTE} Aucune commande sans votre « oui » final. Paiement à la livraison.</p>
      {msg && <p className="bg-amber-100 rounded-xl p-3 my-3">{msg}</p>}

      {step === 'seek' && <>
        <Phrase p={PHRASES.greeting} /><Phrase p={PHRASES.whatSeek} />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ex : riz, bazin, téléphone"
          className="w-full text-xl p-4 rounded-xl border my-2" aria-label="Que cherchez-vous ?" />
        <Big onClick={mic}>🎤 Parler</Big>
        <Big onClick={() => search(query)}>{busy ? '…' : '🔍 Chercher'}</Big>
      </>}

      {step === 'results' && <>
        <Phrase p={PHRASES.found} />
        {results.map((p) => (
          <div key={p.id} className="bg-white rounded-2xl p-4 my-3 shadow">
            <p className="font-bold text-lg">{p.name}</p>
            <p className="text-2xl font-extrabold text-primary">{formatFCFA(p.priceCents)}</p>
            <p lang="bm">{PHRASES.price.bm}</p>
            <p className="text-sm">Livraison : à confirmer. {PHRASES.cod.fr}</p>
            <Big onClick={() => { setProduct(p); setStep('qty'); speak(PHRASES.wantBuy); }}>✅ Acheter</Big>
          </div>
        ))}
        <Big ghost onClick={() => setStep('seek')}>🔍 Chercher autre chose</Big>
      </>}

      {step === 'qty' && product && <>
        <Phrase p={PHRASES.howMany} extra={`${product.name} — ${formatFCFA(product.priceCents)}`} />
        {[1, 2, 3, 5].map((n) => <Big key={n} onClick={() => { setQty(n); setStep('phone'); speak(PHRASES.phone); }}>{n}</Big>)}
      </>}

      {step === 'phone' && <>
        <Phrase p={PHRASES.phone} />
        <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="70 00 00 00"
          className="w-full text-xl p-4 rounded-xl border my-2" aria-label="Numéro de téléphone" />
        <Big onClick={() => {
          const v = phone.replace(/\D/g, '');
          if (v.length < 8) { setMsg('Numéro trop court. Vérifiez.'); speak(PHRASES.notUnderstood); return; }
          setPhone(v); setMsg(''); setStep('phoneCheck');
        }}>Continuer</Big>
      </>}

      {step === 'phoneCheck' && <>
        <div className="bg-white rounded-2xl p-4 my-3 shadow">
          <p className="text-xl">Je répète votre numéro : <b>{phone.split('').join(' ')}</b>. C'est correct ?</p>
        </div>
        <Big onClick={() => { setStep('quartier'); speak(PHRASES.quartier); }}>✅ Oui, correct</Big>
        <Big ghost onClick={() => setStep('phone')}>✏️ Corriger</Big>
      </>}

      {step === 'quartier' && <>
        <Phrase p={PHRASES.quartier} />
        <input value={quartier} onChange={(e) => setQuartier(e.target.value)} placeholder="Quartier + repère"
          className="w-full text-xl p-4 rounded-xl border my-2" aria-label="Quartier et repère" />
        <Big onClick={() => { setStep('summary'); speak(PHRASES.total, formatFCFA(total)); speak(PHRASES.cod); }}>Continuer</Big>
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
        <Big onClick={() => { setStep('done'); speak(PHRASES.received); }}>✅ Oui, je confirme</Big>
        <Big ghost onClick={() => setStep('phone')}>✏️ Corriger</Big>
        <Big ghost onClick={() => setStep('cancelled')}>❌ Non, annuler</Big>
      </>}

      {step === 'done' && <>
        <Phrase p={PHRASES.received} />
        <p>{product?.demo
          ? 'Commande DÉMO confirmée — aucune vraie commande, aucun paiement. (Catalogue réel encore vide.)'
          : 'Confirmé. Terminez dans le panier Yobou : paiement à la livraison seulement.'}</p>
        {!product?.demo && <Link className="underline font-bold" to={`/product/${product.id}`}>Ouvrir le produit / panier →</Link>}
        <br /><Big onClick={() => { setStep('seek'); setProduct(null); }}>🔁 Recommencer</Big>
      </>}

      {step === 'cancelled' && <>
        <p className="text-xl my-4">Commande annulée. Aucun paiement.</p>
        <Big onClick={() => setStep('seek')}>🔁 Recommencer</Big>
      </>}
      {step === 'human' && <>
        <p className="text-xl my-4">Un instant, une personne de l'équipe Yobou va vous aider (WhatsApp).</p>
        <Big onClick={() => setStep('seek')}>🔁 Recommencer</Big>
      </>}

      <div className="fixed bottom-20 lg:bottom-4 inset-x-0 flex justify-center gap-2 px-4">
        <Big ghost onClick={() => setStep('human')}>🧑 Parler à une personne</Big>
        <Big ghost onClick={() => setStep('cancelled')}>❌ Annuler</Big>
      </div>
    </div>
  );
}
