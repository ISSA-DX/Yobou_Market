import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/Icon';
import KanVoice from '../../components/kan/KanVoice';
import KanFace from '../../components/kan/KanFace';
import { sellerVoice, setSellerVoice } from './voiceFirst';
import { productImage } from '../../lib/productImage';
import { formatFCFA } from '../../lib/currency';
import { t as translate } from '../../i18n/core';
import { PHRASES, bmNumber } from './phrases';
import { basketTotal, sellableVariants, stockState } from './dialogue';
import { likelyNext } from './foresee';
import { useVoiceShop } from './useVoiceShop';

// Lit parts of the drum's ring: product · basket · phone · place · ordered.
const PROGRESS = { suggest: 1, results: 1, guess: 1, variant: 1, qty: 1, basket: 2, basketReview: 2, removeWhich: 2, phone: 2, phoneCheck: 3, quartier: 3, summary: 4, ordered: 5, done: 5 };
const WORDS = [['malo', 'grocery'], ['bazin', 'styler'], ['telefɔni', 'smartphone'], ['sabara', 'steps']];

const Key = ({ icon, children, tone = '', label, ...rest }) => (
  <button type="button" className={`kan-key ${tone}`} aria-label={label} {...rest}>
    {icon && <Icon name={icon} fill className="text-[28px]" />}{children && <span lang="bm">{children}</span>}
  </button>
);

function ProductCards({ items, spoken, onPick, numbered, single }) {
  return (
    <div className={`kan-stage-grid grid gap-3 ${single ? '' : 'grid-cols-2 lg:grid-cols-3'}`} data-focus={items.some((p) => p.id === spoken) ? 1 : 0}>
      {items.map((p, i) => (
        <button key={p.id} type="button" onClick={() => onPick(p)} aria-label={`${numbered ? `${i + 1}. ` : ''}${p.name}, ${formatFCFA(p.priceCents)}`}
          className={`kan-card kan-rise ${p.id === spoken ? 'is-spoken' : ''}`} style={{ animationDelay: `${i * 70}ms` }}>
          <img src={productImage(p)} alt="" loading="lazy" />
          {numbered && <span className="kan-number">{i + 1}</span>}
          <span className="block p-3">
            <span className="block text-xl font-extrabold">{formatFCFA(p.priceCents)}</span>
            <span className="block text-sm leading-snug line-clamp-2">{p.name}</span>
          </span>
          {stockState(p) === 'out' && <span className="absolute inset-0 bg-white/70 grid place-items-center text-error"><Icon name="block" className="text-[72px]" /></span>}
        </button>
      ))}
    </div>
  );
}

function BasketLines({ basket, spoken, onChange }) {
  return (
    <ul className="kan-stage-grid space-y-2" data-focus="0">
      {basket.map((i) => (
        <li key={i.key} className={`kan-card kan-rise !flex-row items-center gap-3 p-2 ${i.productId === spoken ? 'is-spoken' : ''}`}>
          <img src={productImage(i.product)} alt="" style={{ width: 76, height: 76, borderRadius: 16 }} />
          <div className="flex-1 min-w-0 text-left">
            <p className="font-bold leading-snug line-clamp-2">{i.name}</p>
            <p className="font-extrabold">{formatFCFA(i.priceCents * i.qty)}</p>
          </div>
          <div className="flex items-center">
            <button type="button" className="w-12 h-12 grid place-items-center rounded-full" aria-label={translate('Remove one')}
              onClick={() => onChange(i.qty > 1 ? { act: 'setQty', item: i, qty: i.qty - 1 } : { act: 'removeItem', item: i })}>
              <Icon name={i.qty > 1 ? 'remove_circle' : 'delete'} className="text-[30px]" />
            </button>
            <span className="text-2xl font-extrabold min-w-[1.5ch] text-center tabular-nums">{i.qty}</span>
            <button type="button" className="w-12 h-12 grid place-items-center rounded-full" aria-label={translate('Add one more')}
              onClick={() => onChange({ act: 'setQty', item: i, qty: i.qty + 1 })}>
              <Icon name="add_circle" className="text-[30px]" />
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

const Total = ({ basket }) => (
  <p className="flex items-center justify-between gap-3 text-2xl font-extrabold px-2 pt-2">
    <Icon name="payments" fill className="text-[32px] text-gold-light" /><span>{formatFCFA(basketTotal(basket))}</span>
  </p>
);

function Typed({ label, onSubmit, ...input }) {
  const [v, setV] = useState('');
  return (
    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (v.trim()) onSubmit(v.trim()); }}>
      <input className="kan-field" value={v} onChange={(e) => setV(e.target.value)} aria-label={label} {...input} />
      <Key icon="arrow_forward" tone="is-gold" label={translate('Continue')} type="submit" />
    </form>
  );
}

/** What each step looks like. Pictures first; text is a bonus. */
function Stage({ v }) {
  const { session: s, spoken, answer, pick, change } = v;
  const next = likelyNext(s); // the usual answer glows, so the eye finds it
  const [writing, setWriting] = useState(false);
  switch (s.step) {
    case 'greeting': case 'wellbeing': return (
      <div className="flex flex-wrap justify-center gap-3">
        <Key icon="waving_hand" onClick={() => answer('ani sogoma')}>I ni ce</Key>
        <Key icon="storefront" tone="is-gold" onClick={() => answer('alhamdoulillah')}>Sugu</Key>
      </div>
    );
    case 'account': case 'seek': return (
      <>
        {v.shelf.length > 0 && <ProductCards items={v.shelf} spoken={spoken} onPick={pick} />}
        <div className="flex flex-wrap justify-center gap-2 mt-4">
          {WORDS.map(([w, icon]) => <Key key={w} icon={icon} onClick={() => answer(w)}>{w}</Key>)}
          <Key icon="photo_camera" label={translate('Search by photo')} onClick={() => v.go('/search/photo')} />
          <Key icon="keyboard" label={translate('Write instead')} aria-expanded={writing} onClick={() => setWriting(!writing)} />
        </div>
        {writing && <div className="mt-3"><Typed label={translate('Search')} placeholder="malo, bazin…" onSubmit={answer} autoFocus /></div>}
      </>
    );
    case 'results': return (
      <>
        <ProductCards items={s.results} spoken={spoken} onPick={pick} numbered />
        <div className="flex justify-center mt-4"><Key icon="search" onClick={() => answer('fɛn wɛrɛ')}>Fɛn wɛrɛ</Key></div>
      </>
    );
    case 'suggest': return (
      <div className="max-w-[230px] mx-auto">
        <ProductCards items={[s.suggestion.product]} spoken={null} onPick={() => answer('ɔwɔ')} single />
        <div className="grid grid-cols-2 gap-3 mt-4">
          <Key icon="close" tone="is-no" onClick={() => answer('ayi')}>Ayi</Key>
          <Key icon="check" tone="is-yes is-next" onClick={() => answer('ɔwɔ')}>Ɔwɔ</Key>
        </div>
      </div>
    );
    case 'variant': return (
      <div className="flex flex-wrap justify-center gap-3">
        {sellableVariants(s.product).slice(0, 6).map((x, i) => <Key key={x.id} onClick={() => answer(String(i + 1))}><b className="text-gold-light mr-2">{i + 1}</b>{x.label}</Key>)}
      </div>
    );
    case 'qty': {
      const p = s.product || s.changing?.product;
      return (
        <>
          {p && <img src={productImage(p)} alt="" className="w-36 h-36 rounded-xl object-cover mx-auto mb-4" />}
          <div className="grid grid-cols-3 gap-3">
            {[1, 2, 3, 4, 5, 10].map((n) => (
              <button key={n} type="button" className="kan-key flex-col !gap-0 py-3" onClick={() => answer(String(n))}>
                <span className="text-3xl">{n}</span><span className="text-sm font-medium" lang="bm">{bmNumber(n)}</span>
              </button>
            ))}
          </div>
        </>
      );
    }
    case 'basket': case 'basketReview': case 'removeWhich': return (
      <>
        <BasketLines basket={s.basket} spoken={spoken} onChange={change} />
        {s.basket.length > 0 && <Total basket={s.basket} />}
        <div className="grid grid-cols-2 gap-3 mt-4">
          <Key icon="add" tone={next === 'more' ? 'is-next' : ''} onClick={() => answer('fɛn wɛrɛ')}>Fɛn wɛrɛ</Key>
          {s.basket.length > 0 && <Key icon="shopping_bag" tone={`is-yes ${next === 'buy' ? 'is-next' : ''}`} onClick={() => answer('san')}>San</Key>}
        </div>
      </>
    );
    case 'phone': return (
      <div className="kan-panel p-5 text-center">
        <Icon name="call" fill className="text-[64px] text-gold-light" />
        <p className="text-3xl font-extrabold tracking-[.2em] my-3" aria-hidden="true">•• •• •• ••</p>
        <Typed label={translate('Phone')} inputMode="tel" autoComplete="tel-national" placeholder="70 12 34 56" onSubmit={answer} />
      </div>
    );
    case 'phoneCheck': return (
      <div className="kan-panel p-5 text-center">
        <Icon name="call" fill className="text-[52px] text-gold-light" />
        <p className="flex justify-center gap-1.5 text-4xl font-extrabold my-4 tabular-nums" aria-label={s.phone}>
          {[...s.phone].map((d, i) => <span key={i} className={`kan-rise ${i && i % 2 === 0 ? 'ml-2' : ''}`} style={{ animationDelay: `${i * 90}ms` }}>{d}</span>)}
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Key icon="close" tone="is-no" onClick={() => answer('ayi')}>Ayi</Key>
          <Key icon="check" tone="is-yes is-next" onClick={() => answer('ɔwɔ')}>Ɔwɔ</Key>
        </div>
      </div>
    );
    case 'quartier': return (
      <div className="kan-panel p-5 text-center">
        <Icon name="location_on" fill className="text-[72px] text-gold-light mb-3" />
        <Typed label={translate('Neighborhood')} placeholder="Kalaban, sugu kɛrɛfɛ" onSubmit={answer} />
      </div>
    );
    // Three short questions, one picture each: the goods · where and who ·
    // cash when it arrives. Only the last one sends the order.
    case 'summary': return (
      <>
        <ol className="flex justify-center gap-2 mb-3" aria-hidden="true">
          {['shopping_basket', 'location_on', 'payments'].map((icon, i) => (
            <li key={icon} className={`w-12 h-12 rounded-full grid place-items-center ${i === s.part ? 'bg-gold-light text-[#1d1206]' : i < s.part ? 'bg-emerald-600 text-white' : 'bg-white/10 text-white/60'}`}><Icon name={i < s.part ? 'check' : icon} fill className="text-[26px]" /></li>
          ))}
        </ol>
        {s.part === 0 && <BasketLines basket={s.basket} spoken={spoken} onChange={change} />}
        {s.part !== 1 && <Total basket={s.basket} />}
        {s.part === 2 && (
          <div className="kan-panel p-4 my-3 text-center">
            <Icon name="local_shipping" fill className="text-[44px] text-gold-light" /><Icon name="arrow_forward" className="text-[26px] mx-2" /><Icon name="payments" fill className="text-[44px] text-gold-light" />
            <p className="kan-caption mt-2">{PHRASES.cod.fr} {PHRASES.delivery.fr}</p>
          </div>
        )}
        {s.part === 1 && <div className="grid gap-2 my-3">
          <button type="button" className="kan-panel flex items-center gap-3 p-3 text-left text-xl font-bold" onClick={() => answer('nimɔrɔ yɛlɛma')} aria-label={translate('Change phone number')}>
            <Icon name="call" fill className="text-[30px] text-gold-light" /><span className="flex-1 tabular-nums">{s.phone.replace(/(..)(?=.)/g, '$1 ')}</span><Icon name="edit" />
          </button>
          <button type="button" className="kan-panel flex items-center gap-3 p-3 text-left text-lg font-bold" onClick={() => answer('karche yɛlɛma')} aria-label={translate('Change delivery place')}>
            <Icon name="location_on" fill className="text-[30px] text-gold-light" /><span className="flex-1 break-words">{s.quartier}</span><Icon name="edit" />
          </button>
        </div>}
        <Key icon="check" tone="is-yes is-next w-full text-2xl py-4 mt-3" label={translate(s.part === 2 ? 'Confirm the order, pay on delivery' : 'Yes, this is right')} onClick={() => answer('ɔwɔ')}>Ɔwɔ</Key>
      </>
    );
    case 'ordered': case 'done': return (
      <div className="kan-panel p-6 text-center">
        <Icon name={s.step === 'ordered' ? 'local_shipping' : 'science'} fill className="text-[72px] text-gold-light" />
        {s.order?.id && <p className="text-2xl font-extrabold my-2 tracking-wider">#{s.order.id.slice(-6).toUpperCase()}</p>}
        <p className="kan-caption mb-4">{PHRASES[s.step === 'ordered' ? 'ordered' : 'demoDone'].fr}</p>
        <Key icon="add_shopping_cart" tone="is-gold" onClick={() => answer('fɛn wɛrɛ')}>Fɛn wɛrɛ</Key>
      </div>
    );
    case 'cancelOrderAsk': return (
      <div className="grid grid-cols-2 gap-3">
        <Key icon="undo" onClick={() => answer('ayi')} label={translate('Keep the order')}>Ayi</Key>
        <Key icon="delete" tone="is-no" onClick={() => answer('ɔwɔ')} label={translate('Yes, cancel the order')}>Ɔwɔ, a ban</Key>
      </div>
    );
    case 'guess': case 'stuck': return (
      <div className="max-w-sm mx-auto text-center">
        {s.step === 'guess' ? <p className="text-4xl font-extrabold mb-4" lang="bm">{s.guess.word} ?</p> : <Icon name="support_agent" fill className="text-[72px] text-gold-light mb-3" />}
        <div className="grid grid-cols-2 gap-3">
          <Key icon="close" tone="is-no" onClick={() => answer('ayi')}>Ayi</Key>
          <Key icon="check" tone="is-yes" onClick={() => answer('ɔwɔ')}>Ɔwɔ</Key>
        </div>
      </div>
    );
    case 'cancelled': case 'bye': case 'human': return (
      <div className="flex flex-wrap justify-center gap-3">
        {s.step === 'human' && <Key icon="support_agent" tone="is-gold" onClick={() => v.go('/help')} label={translate('Help')}>Mɔgɔ</Key>}
        <Key icon="replay" tone={s.step === 'human' ? '' : 'is-gold'} onClick={v.touch}>Tuguni</Key>
      </div>
    );
    default: return null;
  }
}

export default function VoiceScreen({ speech, shop, catalogue, navigate, session, drum, heardRef, onLeave, soundOff = false, diary = null, onSession, bar = null }) {
  const v = useVoiceShop({ speech, shop, catalogue, navigate, session, diary, onSession });
  const [man, setMan] = useState(sellerVoice() === 'man');
  /** The other seller goes on with the same conversation. */
  const swap = async () => { const next = man ? 'woman' : 'man'; setMan(!man); setSellerVoice(next); speech.unlock(); v.pause(); await speech.setVoice?.(next); v.start(); };
  v.go = (to) => { speech.stop(); navigate(to); };
  heardRef.current = v.setHeard;
  const s = v.session;
  const count = s.basket.reduce((n, i) => n + i.qty, 0);
  const line = v.line || { bm: PHRASES.greetingIssa.bm, fr: PHRASES.greetingIssa.fr };
  const alone = s.step === 'greeting';
  const top = useRef(null);

  // Speak at once when the phone allows it, else the drum asks for a touch.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { v.start(); }, []);
  useEffect(() => { if (top.current?.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: 'start' }); }, [s.step]);

  return (
    <div className="kan-world flex flex-col" ref={top}>
      <h1 className="sr-only">{translate('Bambara voice assistant')}</h1>
      {bar}
      <div className="flex justify-between px-3 pt-2">
        <button type="button" onClick={onLeave} className="w-12 h-12 grid place-items-center rounded-full" aria-label={translate('Shop without the voice')}><Icon name="grid_view" className="text-[26px]" /></button>
        <button type="button" onClick={swap} className="relative w-12 h-12 rounded-full overflow-hidden border-2 border-[#c9a24b] shrink-0" aria-label={translate(man ? 'Talk with the woman' : 'Talk with the man')}><KanFace state="idle" man={!man} /></button>
        <button type="button" onClick={v.toggleMute} className="w-12 h-12 grid place-items-center rounded-full" aria-pressed={v.mute} aria-label={translate('Mute the voice')}><Icon name={v.mute ? 'volume_off' : 'volume_up'} className="text-[26px]" /></button>
      </div>

      <div className="flex-1 w-full max-w-5xl mx-auto px-4 pb-28 lg:grid lg:grid-cols-[360px_1fr] lg:gap-10 lg:items-start">
        <section className={`text-center ${alone ? 'pt-[6vh] lg:col-span-2' : 'pt-1 lg:sticky lg:top-6'}`}>
          <KanVoice ref={drum} face man={man} state={v.phase} size={alone ? 'hero' : 'stage'} progress={PROGRESS[s.step] || 0} onClick={v.touch}
            label={v.phase === 'listening' ? translate('Listening — touch when you have finished') : v.phase === 'speaking' ? translate('Speaking — touch to answer') : translate('Touch to speak')} />
          <div className="min-h-[5.5rem] mt-3 max-w-md mx-auto">
            {v.heard && v.phase !== 'speaking'
              ? <p className="kan-say text-[#6ee7b7]">« {v.heard} »</p>
              : <><p className="kan-say" lang="bm" aria-live="polite">{line.bm}</p><p className="kan-caption mt-1" lang="fr">{line.fr.replace(/\s*\((orthographe|formulation)[^)]*\)/, '')}</p></>}
          </div>
          {soundOff && <p role="alert" className="kan-panel inline-flex items-center gap-2 px-4 py-2 mb-3 text-sm"><Icon name="volume_off" />{translate('No sound. Turn the volume up, switch off silent mode, then touch the seller.')}</p>}
          {v.micOff && <p className="kan-panel inline-flex items-center gap-2 px-4 py-2 mb-3 text-sm"><Icon name="mic_off" />{translate('The microphone is off. Touch the pictures, or allow the microphone.')}</p>}
        </section>
        <section className="mt-3 lg:mt-2" key={s.step}><Stage v={v} /></section>
      </div>

      <div className="kan-dock fixed bottom-0 inset-x-0 z-30">
        <div className="max-w-screen-md mx-auto grid grid-cols-3">
          <button type="button" className="kan-dock-key" onClick={() => v.answer('panier')} aria-label={translate('Basket')}>
            <span className="relative" key={count}>
              <Icon name="shopping_basket" fill className="text-[30px] text-gold-light" />
              {count > 0 && <span className="kan-drop absolute -top-2 -right-4 min-w-[24px] h-6 px-1 rounded-full bg-orange text-white text-sm font-bold grid place-items-center">{count}</span>}
            </span><span lang="bm">Segi</span>
          </button>
          <button type="button" className="kan-dock-key" onClick={() => v.answer('mɔgɔ')} aria-label={translate('Talk to a person')}><Icon name="support_agent" fill className="text-[30px]" /><span lang="bm">Mɔgɔ</span></button>
          <button type="button" className="kan-dock-key text-[#ffc9c4]" onClick={() => v.answer('ban')} aria-label={translate('Cancel')}><Icon name="cancel" fill className="text-[30px]" /><span lang="bm">Ban</span></button>
        </div>
      </div>
    </div>
  );
}
