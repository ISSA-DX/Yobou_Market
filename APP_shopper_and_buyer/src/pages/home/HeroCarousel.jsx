// Hero carousel (approved home design): navy Yobou Express banner,
// auto-advance with an orange progress bar, swipe, pause on
// touch/hover/focus then resume, progress dots, and no auto-play
// under prefers-reduced-motion or data-saver.
//
// Slides: { tag, tagIcon, title, subtitle, cta, to, icon, imageUrl,
//           gradient } — generic copy is passed as i18n source strings
// and translated here; admin/product copy passes through unchanged.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../components/Icon';
import { useStore } from '../../store';
import { t as translate } from '../../i18n/core';

const AUTO_MS = 4500;
const RESUME_MS = 4000;
const NAVY_GRADIENT = 'from-[#091F52] via-[#0a2a8f] to-[#123a9e]';

export default function HeroCarousel({ slides = [] }) {
  const dataSaver = useStore((s) => s.dataSaver);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const touchStart = useRef(null);
  const resumeTimer = useRef(null);
  const count = slides.length;
  const autoPlaying = !paused && !reducedMotion && !dataSaver && count > 1;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = () => setReducedMotion(mq.matches);
    if (mq.addEventListener) mq.addEventListener('change', handler);
    else if (mq.addListener) mq.addListener(handler);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', handler);
      else if (mq.removeListener) mq.removeListener(handler);
    };
  }, []);

  useEffect(() => {
    if (index >= count) setIndex(0);
  }, [count, index]);

  useEffect(() => {
    if (!autoPlaying) return undefined;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setIndex((i) => (i + 1) % count);
    }, AUTO_MS);
    return () => clearInterval(id);
  }, [autoPlaying, count, index]);

  useEffect(() => () => {
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
  }, []);

  const pause = useCallback(() => {
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    setPaused(true);
  }, []);
  const resumeSoon = useCallback(() => {
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    resumeTimer.current = setTimeout(() => setPaused(false), RESUME_MS);
  }, []);

  if (count === 0) return null;

  return (
    <section
      aria-roledescription="carousel"
      aria-label={translate('Promotion')}
      className="reveal reveal-zoom"
      onMouseEnter={pause}
      onMouseLeave={resumeSoon}
      onFocus={pause}
      onBlur={resumeSoon}
      onTouchStart={(e) => { touchStart.current = e.changedTouches[0].clientX; pause(); }}
      onTouchEnd={(e) => {
        if (touchStart.current != null) {
          const delta = e.changedTouches[0].clientX - touchStart.current;
          if (Math.abs(delta) > 40) {
            setIndex((i) => (delta < 0 ? (i + 1) % count : (i - 1 + count) % count));
          }
        }
        touchStart.current = null;
        resumeSoon();
      }}
    >
      <div className="relative overflow-hidden rounded-3xl shadow-pop">
        <div
          className="flex"
          style={{
            transform: `translateX(-${index * 100}%)`,
            transition: reducedMotion ? 'none' : 'transform 500ms ease-out',
          }}
        >
          {slides.map((slide, i) => (
            <Link
              key={`${slide.to}-${slide.title}-${i}`}
              to={slide.to || '/categories'}
              aria-roledescription="slide"
              aria-label={`${i + 1} / ${count}`}
              tabIndex={i === index ? undefined : -1}
              className={`relative min-w-full overflow-hidden text-white bg-gradient-to-br ${slide.gradient || NAVY_GRADIENT}`}
            >
              <span className="pointer-events-none absolute -right-10 -top-12 w-44 h-44 rounded-full bg-white/10" aria-hidden="true" />
              <span className="pointer-events-none absolute right-16 -bottom-16 w-36 h-36 rounded-full bg-[#F58220]/25 blur-xl" aria-hidden="true" />
              <div className="relative z-10 flex items-center gap-4 p-5 lg:p-10 min-h-[176px] lg:min-h-[280px]">
                <div className="flex-1 min-w-0">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 text-label-sm font-bold uppercase tracking-wide">
                    <Icon name={slide.tagIcon || 'campaign'} className="text-[14px]" fill />
                    {translate(slide.tag || 'Promotion')}
                  </span>
                  {/* text-white: overrides the global h2 colour on navy. */}
                  <h2 className="mt-2 text-headline-md lg:text-4xl font-extrabold leading-snug text-white line-clamp-2">
                    {translate(slide.title)}
                  </h2>
                  {slide.subtitle && (
                    <p className="mt-1.5 text-sm lg:text-base text-white/90 line-clamp-2">
                      {translate(slide.subtitle)}
                    </p>
                  )}
                  {slide.cta && (
                    <span className="mt-4 inline-flex min-h-[44px] items-center gap-1 bg-[#F58220] text-white font-bold px-5 py-2.5 rounded-full text-sm shadow-card">
                      {translate(slide.cta)} <Icon name="arrow_forward" className="text-[16px]" />
                    </span>
                  )}
                </div>
                {slide.imageUrl ? (
                  <img
                    src={slide.imageUrl}
                    alt=""
                    loading="lazy"
                    className="w-24 h-24 lg:w-52 lg:h-52 shrink-0 rounded-2xl object-cover bg-white/95 p-1.5 shadow-float rotate-3"
                    onError={(e) => { e.currentTarget.style.display = 'none'; }}
                  />
                ) : (
                  <span className="hidden sm:flex w-28 h-28 lg:w-44 lg:h-44 shrink-0 rounded-full bg-white/10 items-center justify-center" aria-hidden="true">
                    <Icon name={slide.icon || 'storefront'} className="text-[64px] lg:text-[96px] text-white/35" fill />
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>

        {/* Orange progress bar for the current slide. */}
        {count > 1 && (
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20" aria-hidden="true">
            <div
              key={`${index}-${autoPlaying ? 'play' : 'pause'}`}
              className="h-full bg-[#F58220]"
              style={autoPlaying
                ? { animation: `yobou-hero-progress ${AUTO_MS}ms linear forwards` }
                : { width: `${((index + 1) / count) * 100}%` }}
            />
          </div>
        )}
        <style>{'@keyframes yobou-hero-progress { from { width: 0%; } to { width: 100%; } }'}</style>
      </div>

      {count > 1 && (
        <div className="flex items-center justify-center">
          {slides.map((slide, i) => (
            <button
              key={`${slide.title}-dot-${i}`}
              type="button"
              aria-label={translate('Go to slide {number}', { number: i + 1 })}
              aria-current={i === index ? 'true' : undefined}
              onClick={() => { pause(); setIndex(i); resumeSoon(); }}
              className="h-11 px-1.5 flex items-center justify-center"
            >
              <span className={`h-2 rounded-full transition-all ${i === index ? 'w-6 bg-[#F58220]' : 'w-2 bg-outline-variant'}`} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
