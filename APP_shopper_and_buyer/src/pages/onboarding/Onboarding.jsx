import { useEffect, useState } from 'react';

import { useNavigate } from 'react-router-dom';

import { useStore } from '../../store';

import Icon from '../../components/Icon';
import KanVoice from '../../components/kan/KanVoice';
import { isVoiceFirst, setVoiceFirst } from '../voice/voiceFirst';
import { t as translate } from '../../i18n/core';
import { LanguageSettings } from '../../i18n/react.jsx';


const SLIDES = [

  {
    title: 'Shop everything',
    body: 'From electronics to fashion — discover thousands of sellers in one place.',
    bg: 'from-primary to-primary-container',
    icon: 'shopping_bag',
  },

  {
    title: 'Trusted sellers',
    body: 'Every vendor is verified. Pay in cash when your order arrives.',
    bg: 'from-tertiary to-tertiary-container',
    icon: 'verified_user',
  },

  {
    title: 'Fast delivery',
    body: 'Track every order in real time, from the warehouse to your doorstep.',
    bg: 'from-secondary to-yellow-400',
    icon: 'local_shipping',
  },

];

export default function Onboarding() {

  const [i, setI] = useState(0);

  const navigate = useNavigate();

  const user = useStore((s) => s.user);

  const slide = SLIDES[i];

  useEffect(() => {
    // Chose to speak last time: the app opens on the voice, nothing to read.
    if (isVoiceFirst()) navigate('/assistant-vocal', { replace: true });
    else if (user) navigate('/home', { replace: true });
  }, [user, navigate]);

  function next() {
    if (i === SLIDES.length - 1) navigate(user ? '/home' : '/login', { replace: true });
    else setI(i + 1);
  }

  return (
    <div className={`min-h-screen bg-gradient-to-br ${slide.bg} text-white flex flex-col`}>

      <div className="flex items-center justify-between p-4">
        <img src="/yobou-logo-express-horizontal-800.png" alt="Yobou Express" className="h-10 w-auto max-w-[140px] object-contain rounded-lg bg-white px-1.5 py-1 shadow-pop" />
        <button type="button" onClick={() => navigate(user ? '/home' : '/login', { replace: true })} className="text-sm font-semibold min-h-[44px] px-3 inline-flex items-center">{translate("Skip")}</button>
      </div>

      <div className="px-4"><LanguageSettings className="[&_button]:bg-white/15 [&_button]:text-white [&_button]:border-white/30" /></div>

      {/* First choice of all, for people who do not read: the voice. */}
      <button type="button" onClick={() => { setVoiceFirst(true); navigate('/assistant-vocal'); }} aria-label={translate('Speak Bambara with Yobou')}
        className="press mx-4 mt-4 rounded-2xl bg-navy-deep text-white ring-1 ring-gold flex items-center gap-4 p-4 text-left">
        <KanVoice size="stage" face className="!w-24 !h-24" />
        <span className="flex-1"><span className="block text-2xl font-extrabold text-gold-light" lang="bm">Bamanankan</span><span className="block text-body-lg" lang="bm">Digi yan, i ka kuma.</span></span>
        <Icon name="volume_up" fill className="text-[36px] text-gold-light" />
      </button>

      {/* Keyed by slide so each slide replays its entrance animations. */}
      <div key={i} className="flex-1 flex flex-col items-center justify-center text-center px-8">

        <div className="reveal reveal-pop mb-10">
          <div className="anim-float w-44 h-44 rounded-full bg-white/15 backdrop-blur flex items-center justify-center">
            <Icon name={slide.icon} className="text-[88px]" fill />
          </div>
        </div>

        {/* text-white: the global h1 brand-blue would vanish on the gradient. */}
        <h1 className="reveal reveal-blur text-headline-lg font-bold text-white" style={{ '--reveal-delay': '120ms' }}>{translate(slide.title)}</h1>

        <p className="reveal reveal-fade-up mt-3 max-w-xs text-white/90" style={{ '--reveal-delay': '220ms' }}>{translate(slide.body)}</p>

        {/* Floating trust badges */}
        <div className="reveal-stagger stagger-pop mt-10 flex gap-2" style={{ '--stagger-step': '120ms' }}>
          {['Trusted Sellers', 'Fast Delivery'].map((label, idx) => (
            <div key={label} className="px-3 py-1.5 rounded-full bg-white/15 backdrop-blur text-label-md font-medium flex items-center gap-1">
              <Icon name={idx === 0 ? 'verified' : 'bolt'} className="text-[14px]" />
              {translate(label)}
            </div>
          ))}
        </div>

      </div>

      <div className="p-6">

        <div className="flex items-center justify-center gap-1.5 mb-6">
          {SLIDES.map((_, idx) => (
            <div
              key={idx}
              className={`h-1.5 rounded-full transition-all ${idx === i ? 'w-6 bg-white' : 'w-1.5 bg-white/40'}`}
            />
          ))}
        </div>

        <button type="button" onClick={next} className="w-full bg-white text-primary font-bold py-3 min-h-[44px] rounded-full hover:bg-white/90 transition">
          {i === SLIDES.length - 1 ? translate("Get started") : translate("Next")}
        </button>

      </div>

    </div>

  );

}
