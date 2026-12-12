// Auto-sliding category rail (approved home design).
//
// - Advances by itself every ~2.6 s, one card at a time, wrapping.
// - Native scroll-snap: swipe / drag / wheel work as usual and the
//   active card (orange border) follows the scroll position.
// - Pauses on touch, hover and keyboard focus, then resumes after a
//   short delay; an explicit pause/play button is provided too.
// - Progress dots jump to a category. `prefers-reduced-motion`
//   disables auto-advance entirely (manual scrolling still works).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../components/Icon';
import { themeFor, categoryPath } from '../../lib/categoryTheme';
import { categoryLabel } from '../../lib/categoryName';
import { plural } from '../../lib/categoryFormat';
import { t as translate } from '../../i18n/core';

const AUTO_MS = 2600;
const RESUME_MS = 4000;

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const handler = () => setReduced(mq.matches);
    if (mq.addEventListener) mq.addEventListener('change', handler);
    else if (mq.addListener) mq.addListener(handler);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', handler);
      else if (mq.removeListener) mq.removeListener(handler);
    };
  }, []);
  return reduced;
}

export default function CategoryRail({ categories = [], title }) {
  const scrollerRef = useRef(null);
  const cardRefs = useRef([]);
  const resumeTimer = useRef(null);
  const scrollRaf = useRef(0);
  const [active, setActive] = useState(0);
  const activeRef = useRef(0);
  const [paused, setPaused] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const reducedMotion = useReducedMotion();
  const count = categories.length;
  const autoPlaying = !paused && !userPaused && !reducedMotion && count > 1;

  const scrollToIndex = useCallback((index, smooth = true) => {
    const scroller = scrollerRef.current;
    const card = cardRefs.current[index];
    if (!scroller || !card) return;
    scroller.scrollTo({
      left: Math.max(0, card.offsetLeft - 16),
      behavior: smooth && !reducedMotion ? 'smooth' : 'auto',
    });
  }, [reducedMotion]);

  const setActiveIndex = useCallback((index) => {
    activeRef.current = index;
    setActive(index);
  }, []);

  // Auto-advance.
  useEffect(() => {
    if (!autoPlaying) return undefined;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const next = (activeRef.current + 1) % count;
      setActiveIndex(next);
      scrollToIndex(next);
    }, AUTO_MS);
    return () => clearInterval(id);
  }, [autoPlaying, count, scrollToIndex, setActiveIndex]);

  useEffect(() => () => {
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    if (scrollRaf.current) cancelAnimationFrame(scrollRaf.current);
  }, []);

  const pause = useCallback(() => {
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    setPaused(true);
  }, []);
  const resumeSoon = useCallback(() => {
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    resumeTimer.current = setTimeout(() => setPaused(false), RESUME_MS);
  }, []);

  // Active card follows manual scrolling (nearest card to the left edge).
  function onScroll() {
    if (scrollRaf.current) return;
    scrollRaf.current = requestAnimationFrame(() => {
      scrollRaf.current = 0;
      const scroller = scrollerRef.current;
      if (!scroller) return;
      let nearest = 0;
      let best = Infinity;
      cardRefs.current.forEach((card, i) => {
        if (!card) return;
        const distance = Math.abs(card.offsetLeft - 16 - scroller.scrollLeft);
        if (distance < best) { best = distance; nearest = i; }
      });
      if (nearest !== activeRef.current) setActiveIndex(nearest);
    });
  }

  if (count === 0) return null;

  return (
    <section aria-label={translate('Categories')} className="reveal reveal-fade-up">
      <div className="flex items-center justify-between gap-3 mb-1">
        <h2 className="section-title">{title || translate('Categories')}</h2>
        <div className="flex items-center gap-1 shrink-0">
          {!reducedMotion && count > 1 && (
            <button
              type="button"
              onClick={() => setUserPaused((v) => !v)}
              aria-label={userPaused ? translate('Resume auto-scroll') : translate('Pause auto-scroll')}
              aria-pressed={userPaused}
              className="w-11 h-11 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-low"
            >
              <Icon name={userPaused ? 'play_arrow' : 'pause'} className="text-[20px]" />
            </button>
          )}
          <Link to="/categories" className="min-h-[44px] inline-flex items-center gap-0.5 px-2 text-sm font-semibold text-primary">
            {translate('See all')} <Icon name="chevron_right" className="text-[18px]" />
          </Link>
        </div>
      </div>
      {!reducedMotion && count > 1 && (
        <p className="text-label-md text-on-surface-variant mb-2">
          {translate('Auto-scrolling · swipe to explore · touch to pause')}
        </p>
      )}

      <nav
        aria-label={translate('Categories')}
        onMouseEnter={pause}
        onMouseLeave={resumeSoon}
        onFocus={pause}
        onBlur={resumeSoon}
      >
        <div
          ref={scrollerRef}
          onScroll={onScroll}
          onPointerDown={pause}
          onPointerUp={resumeSoon}
          onPointerCancel={resumeSoon}
          onWheel={() => { pause(); resumeSoon(); }}
          className="-mx-4 flex gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory scroll-px-4 px-4 py-1 lg:mx-0 lg:px-0"
        >
          {categories.map((category, i) => {
            const theme = themeFor(category);
            const isActive = i === active;
            return (
              <Link
                key={category.slug || category.name}
                ref={(el) => { cardRefs.current[i] = el; }}
                to={categoryPath(category)}
                aria-current={isActive ? 'true' : undefined}
                className={`snap-start shrink-0 w-[92px] lg:w-[112px] min-h-[104px] rounded-2xl bg-white p-2.5 flex flex-col items-center gap-1.5 text-center shadow-card transition-colors border-2 ${
                  isActive ? 'border-[#F58220]' : 'border-transparent'
                }`}
              >
                {category.imageUrl ? (
                  <img
                    src={category.imageUrl}
                    alt=""
                    loading="lazy"
                    className="w-12 h-12 rounded-xl object-cover"
                    onError={(e) => { e.currentTarget.style.display = 'none'; }}
                  />
                ) : (
                  <span className={`w-12 h-12 rounded-xl flex items-center justify-center ${theme.tile}`}>
                    <Icon name={theme.icon} className="text-[26px]" />
                  </span>
                )}
                <span className="text-label-md font-semibold leading-tight line-clamp-2 break-words">
                  {categoryLabel(category.name)}
                </span>
                {category.productCount > 0 && (
                  <span className="text-label-sm text-on-surface-variant">
                    {plural(category.productCount, 'product')}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </nav>

      {count > 1 && (
        <div className="flex items-center justify-center flex-wrap" role="group" aria-label={translate('Categories')}>
          {categories.map((category, i) => (
            <button
              key={category.slug || category.name}
              type="button"
              aria-label={translate('Go to category {name}', { name: categoryLabel(category.name) })}
              aria-current={i === active ? 'true' : undefined}
              onClick={() => { pause(); setActiveIndex(i); scrollToIndex(i); resumeSoon(); }}
              className="h-11 px-1.5 flex items-center justify-center"
            >
              <span className={`h-2 rounded-full transition-all ${i === active ? 'w-6 bg-[#F58220]' : 'w-2 bg-outline-variant'}`} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
