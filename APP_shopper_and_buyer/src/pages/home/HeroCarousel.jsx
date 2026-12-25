// Hero carousel — marketing home slides (approved design, enriched
// 2026-12-13): 7 slide types (+ seasonal), each with its own tag, icon
// and gradient; scene images (lifestyle / category spotlight /
// seasonal) full-bleed under a readability gradient, product images
// framed; per-slide auto-advance (durationSec, default 3.6s) with a
// progress bar synced to that duration; swipe/drag, pause on
// touch/hover/focus then resume; 44px dot targets; no auto-play under
// prefers-reduced-motion or data-saver. A countdown chip appears only
// on a `deal` slide with an admin-programmed future `endsAt`.
//
// Slides come normalized from lib/homeSlides (API slides already
// localized, `*Raw` flags set) or as i18n source strings (defaults /
// real deal products) translated here.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../components/Icon';
import { useStore } from '../../store';
import { countdownParts } from '../../lib/homeSections';
import { slideDurationMs } from '../../lib/homeSlides';
import { getLanguage, t as translate } from '../../i18n/core';

const RESUME_MS = 4000;
const SWIPE_THRESHOLD_PX = 40;

// Per-type identity. Gradients stay dark on the text (left/bottom)
// side so white copy keeps contrast at 360px; orange is the accent.
const TYPE_META = {
  lifestyle: {
    tag: 'Product in use', tagIcon: 'photo_camera', icon: 'shopping_bag',
    gradient: 'from-[#050f24] via-[#0a1f44] to-[#7c2d12]',
  },
  deal: {
    tag: "Today's deal", tagIcon: 'bolt', icon: 'local_offer',
    gradient: 'from-[#050f24] via-[#0a1f44] to-[#7c2d12]',
  },
  new_arrivals: {
    tag: 'New arrivals', tagIcon: 'auto_awesome', icon: 'inventory_2',
    gradient: 'from-[#050f24] via-[#0a1f44] to-[#7c2d12]',
  },
  local_shops: {
    tag: 'Local shops', tagIcon: 'storefront', icon: 'storefront',
    gradient: 'from-[#050f24] via-[#0a1f44] to-[#7c2d12]',
  },
  category_spotlight: {
    tag: 'Category spotlight', tagIcon: 'grid_view', icon: 'grid_view',
    gradient: 'from-[#050f24] via-[#0a1f44] to-[#7c2d12]',
  },
  trust_cod: {
    tag: 'Cash on delivery', tagIcon: 'payments', icon: 'local_shipping',
    gradient: 'from-[#050f24] via-[#0a1f44] to-[#7c2d12]',
  },
  seller_recruitment: {
    tag: 'For sellers', tagIcon: 'sell', icon: 'storefront',
    gradient: 'from-[#050f24] via-[#0a1f44] to-[#7c2d12]',
  },
  seasonal: {
    tag: 'Seasonal picks', tagIcon: 'celebration', icon: 'celebration',
    gradient: 'from-[#050f24] via-[#0a1f44] to-[#7c2d12]',
  },
};

// Scene types show their image full-bleed (product in use); other
// types (e.g. a deal product shot) keep the framed-card treatment so
// the product is never cropped away.
const FULL_BLEED_TYPES = new Set(['lifestyle', 'category_spotlight', 'seasonal']);

const text = (value, raw) => (value ? (raw ? value : translate(value)) : null);

export default function HeroCarousel({ slides = [] }) {
  const dataSaver = useStore((s) => s.dataSaver);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [dragX, setDragX] = useState(0);
  const [cycle, setCycle] = useState(0);
  const [failedImages, setFailedImages] = useState(() => new Set());
  const dragRef = useRef(null);
  const suppressClickRef = useRef(false);
  const hoverRef = useRef(false);
  const focusRef = useRef(false);
  const resumeTimer = useRef(null);
  const count = slides.length;
  const safeIndex = count > 0 ? Math.min(index, count - 1) : 0;
  const durationMs = slideDurationMs(slides[safeIndex]);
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

  // Per-slide duration: a timeout (not an interval) so each slide
  // advances after its own durationSec; the progress bar below uses
  // the same duration and restarts with it.
  useEffect(() => {
    if (!autoPlaying) return undefined;
    const id = setTimeout(() => {
      if (typeof document !== 'undefined' && document.hidden) {
        setCycle((c) => c + 1); // reschedule; never advance unseen
        return;
      }
      setIndex((i) => (i + 1) % count);
    }, durationMs);
    return () => clearTimeout(id);
  }, [autoPlaying, count, safeIndex, durationMs, cycle]);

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
  // Resume after touch/drag only once the pointer/focus has also left;
  // hover and keyboard focus keep the carousel paused.
  const maybeResume = useCallback(() => {
    if (!hoverRef.current && !focusRef.current) resumeSoon();
  }, [resumeSoon]);

  const endDrag = useCallback((commit) => {
    const drag = dragRef.current;
    dragRef.current = null;
    setDragX(0);
    if (!drag) return;
    if (Math.abs(drag.dx) > 10) suppressClickRef.current = true;
    if (commit && Math.abs(drag.dx) > SWIPE_THRESHOLD_PX && count > 1) {
      setIndex((i) => (drag.dx < 0 ? (i + 1) % count : (i - 1 + count) % count));
    }
  }, [count]);

  if (count === 0) return null;

  return (
    <section
      aria-roledescription="carousel"
      aria-label={translate('Promotion')}
      className="reveal reveal-zoom"
      onMouseEnter={() => { hoverRef.current = true; pause(); }}
      onMouseLeave={() => { hoverRef.current = false; endDrag(false); maybeResume(); }}
      onFocus={() => { focusRef.current = true; pause(); }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          focusRef.current = false;
          maybeResume();
        }
      }}
      onPointerDown={(e) => {
        if (e.button !== undefined && e.button > 0) return;
        dragRef.current = { pointerId: e.pointerId, startX: e.clientX, dx: 0 };
        pause();
      }}
      onPointerMove={(e) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== e.pointerId) return;
        drag.dx = e.clientX - drag.startX;
        setDragX(drag.dx);
      }}
      onPointerUp={(e) => {
        if (dragRef.current?.pointerId !== e.pointerId) return;
        endDrag(true);
        maybeResume();
      }}
      onPointerCancel={() => { endDrag(false); maybeResume(); }}
      onClickCapture={(e) => {
        // A drag that ends on the slide link must not navigate.
        if (suppressClickRef.current) {
          suppressClickRef.current = false;
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <div className="relative overflow-hidden rounded-[30px] shadow-float ring-1 ring-gold/30 [touch-action:pan-y] select-none">
        <div
          className="flex"
          style={{
            transform: `translateX(calc(-${safeIndex * 100}% + ${dragX}px))`,
            transition: reducedMotion || dragX !== 0 ? 'none' : 'transform 500ms cubic-bezier(.22,.8,.28,1)',
          }}
        >
          {slides.map((slide, i) => {
            const meta = TYPE_META[slide.type] || TYPE_META.lifestyle;
            const slideKey = slide.id ?? `${slide.to}-${i}`;
            const hasImage = Boolean(slide.imageUrl) && !dataSaver && !failedImages.has(slideKey);
            const fullBleed = hasImage && FULL_BLEED_TYPES.has(slide.type);
            const title = text(slide.title, slide.titleRaw);
            return (
              <Link
                key={slideKey}
                to={slide.to || '/categories'}
                draggable={false}
                aria-roledescription="slide"
                aria-label={`${i + 1} / ${count}${title ? ` — ${title}` : ''}`}
                aria-hidden={i === safeIndex ? undefined : true}
                tabIndex={i === safeIndex ? undefined : -1}
                className={`relative min-w-full overflow-hidden text-white bg-gradient-to-br ${slide.gradient || meta.gradient}`}
              >
                {fullBleed ? (
                  <>
                    <img
                      src={slide.imageUrl}
                      alt=""
                      loading={i === 0 ? 'eager' : 'lazy'}
                      decoding="async"
                      draggable={false}
                      style={slide.imagePosition ? { objectPosition: slide.imagePosition } : undefined}
                      className="absolute inset-0 h-full w-full object-cover"
                      onError={() => setFailedImages((prev) => new Set(prev).add(slideKey))}
                    />
                    {/* Readability gradient over the lifestyle photo. */}
                    <span className="pointer-events-none absolute inset-0" style={{background:'linear-gradient(102deg,rgba(5,15,36,.96) 0%,rgba(10,31,68,.85) 40%,rgba(10,31,68,.40) 62%,rgba(249,115,22,.13) 82%,transparent 96%)'}} aria-hidden="true" />
                    <span className="pointer-events-none absolute inset-0 opacity-[0.16]" style={{background:'repeating-linear-gradient(45deg,transparent 0 10px,rgba(201,162,75,.13) 10px 11px),repeating-linear-gradient(-45deg,transparent 0 10px,rgba(255,255,255,.08) 10px 11px)'}} aria-hidden="true" />
                    <span className="pointer-events-none absolute inset-3 rounded-[22px] border border-gold/50" aria-hidden="true" />
                  </>
                ) : (
                  <>
                    <span className="pointer-events-none absolute -right-10 -top-12 w-44 h-44 rounded-full bg-white/10" aria-hidden="true" />
                    <span className="pointer-events-none absolute right-16 -bottom-16 w-36 h-36 rounded-full bg-[#F58220]/25 blur-xl" aria-hidden="true" />
                    {!hasImage && (
                      <span className="pointer-events-none absolute -right-4 top-3 lg:right-10 lg:top-8 flex w-32 h-32 lg:w-52 lg:h-52 rounded-full bg-white/10 items-center justify-center" aria-hidden="true">
                        <Icon name={slide.icon || meta.icon} className="text-[76px] lg:text-[120px] text-white/35" fill />
                      </span>
                    )}
                  </>
                )}
                <div className="relative z-10 flex min-h-[320px] sm:min-h-[348px] lg:min-h-[400px] items-end gap-4 p-7 lg:p-12">
                  <div className={`min-w-0 ${fullBleed || !hasImage ? 'max-w-[68%] sm:max-w-[60%]' : 'flex-1'}`}>
                    <div className="absolute left-7 top-7 lg:left-12 lg:top-10 flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-navy/40 border border-gold/60 backdrop-blur-md text-gold-light text-[10px] font-bold uppercase tracking-[0.28em]">
                        <Icon name={slide.tagIcon || meta.tagIcon} className="text-[14px]" fill />
                        {text(slide.tag, slide.tagRaw) || translate(meta.tag)}
                      </span>
                      {slide.type === 'deal' && (
                        <CountdownChip endsAt={slide.endsAt} active={i === safeIndex} />
                      )}
                    </div>
                    {slide.kicker && <div className="mt-5 text-[10px] font-bold uppercase tracking-[0.32em] text-[#f0b26b]">{text(slide.kicker, slide.kickerRaw)}</div>}
                    {/* text-white: overrides the global h2 colour on navy. */}
                    <h2 className={`mt-2 font-display font-bold leading-[1.12] text-white line-clamp-3 ${hasImage && !fullBleed ? 'text-[21px] sm:text-headline-md lg:text-4xl' : 'text-[34px] sm:text-[37px] lg:text-5xl'}`}>
                      {title}
                    </h2>
                    <span className="mt-4 block h-0.5 w-11 rounded bg-gradient-to-r from-gold to-orange" aria-hidden="true" />
                    {slide.subtitle && (
                      <p className="mt-3 text-sm lg:text-base font-medium tracking-wide text-[#fde8cf] line-clamp-2">
                        {text(slide.subtitle, slide.subtitleRaw)}
                      </p>
                    )}
                    {!slide.rowTitle && (<span className="mt-5 inline-flex min-h-[44px] items-center gap-1 bg-navy/85 border border-gold/70 text-gold-light font-bold uppercase tracking-[0.08em] px-6 py-2.5 rounded-full text-xs shadow-card backdrop-blur-sm">
                      {text(slide.cta, slide.ctaRaw) || translate('Discover')}
                      <Icon name="arrow_forward" className="text-[16px]" />
                    </span>)}
                  </div>
                  {hasImage && !fullBleed && (
                    <img
                      src={slide.imageUrl}
                      alt=""
                      loading={i === 0 ? 'eager' : 'lazy'}
                      decoding="async"
                      draggable={false}
                      className="mb-1 w-24 h-24 sm:w-36 sm:h-36 lg:w-52 lg:h-52 shrink-0 rounded-2xl object-cover bg-white/95 p-1.5 shadow-float rotate-3"
                      onError={() => setFailedImages((prev) => new Set(prev).add(slideKey))}
                    />
                  )}
                </div>
                {slide.rowTitle && (
                  <div className="relative z-10 flex items-center gap-3 bg-ivory px-5 py-4 text-primary">
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#123064] via-navy to-[#7c2d12] font-display text-2xl font-bold text-gold-light ring-1 ring-gold/60" aria-hidden="true">Y</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-display text-lg font-bold">{text(slide.rowTitle, slide.rowTitleRaw)}</span>
                      {slide.rowSubtitle && <span className="block truncate text-xs tracking-wide text-on-surface-variant">{text(slide.rowSubtitle, slide.rowSubtitleRaw)}</span>}
                    </span>
                    <span className="shrink-0 rounded-full bg-navy px-5 py-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-gold-light ring-1 ring-gold/60">{text(slide.cta, slide.ctaRaw) || translate('Discover')}</span>
                  </div>
                )}
              </Link>
            );
          })}
        </div>

        {/* Orange progress bar, synced to the current slide duration. */}
        {count > 1 && (
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20" aria-hidden="true">
            <div
              key={autoPlaying ? `${safeIndex}-${cycle}-${durationMs}` : 'paused'}
              className="h-full bg-gradient-to-r from-gold to-orange"
              style={autoPlaying
                ? { animation: `yobou-hero-progress ${durationMs}ms linear forwards` }
                : { width: `${((safeIndex + 1) / count) * 100}%` }}
            />
          </div>
        )}
        <style>{'@keyframes yobou-hero-progress { from { width: 0%; } to { width: 100%; } }'}</style>
      </div>

      {count > 1 && (
        <div className="max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="mx-auto flex w-fit items-center justify-center">
            {slides.map((slide, i) => (
              <button
                key={`${slide.id ?? slide.title}-dot-${i}`}
                type="button"
                aria-label={translate('Go to slide {number}', { number: i + 1 })}
                aria-current={i === safeIndex ? 'true' : undefined}
                onClick={() => { pause(); setIndex(i); resumeSoon(); }}
                className="h-11 w-11 shrink-0 flex items-center justify-center"
              >
                <span className={`h-2 rounded-full transition-all ${i === safeIndex ? 'w-9 h-[3px] bg-gradient-to-r from-gold to-orange' : 'w-2 bg-outline-variant'}`} />
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

// Countdown ONLY for a deal slide with an admin-programmed future
// endsAt — no end-of-day fallback, no invented urgency. Ticks only
// while its slide is the visible one.
function CountdownChip({ endsAt, active }) {
  const [now, setNow] = useState(() => Date.now());
  const parts = countdownParts(endsAt, now);
  useEffect(() => {
    if (!active || !countdownParts(endsAt)) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [endsAt, active]);
  if (!parts) return null;
  const pad = (n) => String(n).padStart(2, '0');
  const dayUnit = getLanguage() === 'fr' ? 'j' : 'd';
  const time = `${parts.days > 0 ? `${parts.days}${dayUnit} ` : ''}${pad(parts.hours)}:${pad(parts.minutes)}:${pad(parts.seconds)}`;
  return (
    <span
      className="inline-flex min-h-[28px] items-center gap-1 rounded-full bg-black/40 backdrop-blur-sm px-2.5 py-1 text-label-md font-black tabular-nums"
      aria-label={translate('Ends in {time}', { time })}
    >
      <Icon name="timer" className="text-[15px]" fill />
      {time}
    </span>
  );
}
