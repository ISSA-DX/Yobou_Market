// Home marketing slides — pure logic, no React, unit-tested.
//
// Contract (GET /api/home may include):
//   slides: [{ id, type, imageUrl, titleFr, titleEn, bodyFr, bodyEn,
//              ctaFr, ctaEn, linkType, linkId, to, durationSec,
//              sortOrder, startsAt, endsAt }]
//   type: lifestyle | deal | new_arrivals | local_shops |
//         category_spotlight | trust_cod | seller_recruitment | seasonal
//
// When the API sends no usable slides the home page falls back to
// defaultHomeSlides(): honest generic copy only — no invented
// products, prices, discounts or countdowns. A countdown chip exists
// only on a `deal` slide whose admin-programmed `endsAt` is in the
// future (enforced in HeroCarousel via countdownParts).
//
// Normalized slide shape consumed by HeroCarousel:
//   { id, type, imageUrl, tag, title, subtitle, cta, to, icon,
//     durationMs, endsAt, tagRaw, titleRaw, subtitleRaw, ctaRaw }
// `*Raw` marks copy already localized by the API mapping below, so the
// carousel must not run it through the i18n catalogue (an English admin
// title could otherwise be re-translated). Default slides carry i18n
// source strings instead and leave the flags unset.

export const HOME_SLIDE_TYPES = [
  'lifestyle',
  'deal',
  'new_arrivals',
  'local_shops',
  'category_spotlight',
  'trust_cod',
  'seller_recruitment',
  'seasonal',
];

export const DEFAULT_SLIDE_DURATION_MS = 3600;
const MIN_SLIDE_DURATION_MS = 1500;
const MAX_SLIDE_DURATION_MS = 15000;

/** Per-slide auto-advance duration; default 3.6s, clamped to sane bounds. */
export function slideDurationMs(slide) {
  const fromMs = Number(slide?.durationMs);
  const fromSec = Number(slide?.durationSec);
  const ms = Number.isFinite(fromMs) && fromMs > 0
    ? fromMs
    : Number.isFinite(fromSec) && fromSec > 0
      ? fromSec * 1000
      : DEFAULT_SLIDE_DURATION_MS;
  return Math.min(MAX_SLIDE_DURATION_MS, Math.max(MIN_SLIDE_DURATION_MS, Math.round(ms)));
}

const clean = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);

/** FR/EN pair picker: active language first, the other as fallback. */
function pick(slide, frKey, enKey, language) {
  return language === 'en'
    ? clean(slide?.[enKey]) || clean(slide?.[frKey])
    : clean(slide?.[frKey]) || clean(slide?.[enKey]);
}

/** Only in-app paths may be slide targets (no external/protocol-relative). */
export function safeSlidePath(value) {
  const path = clean(value);
  if (!path || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return null;
  return path;
}

const TYPE_FALLBACK_PATH = {
  lifestyle: '/categories',
  deal: '/categories',
  new_arrivals: '/search?showOnNewArrivals=true&sort=newest',
  local_shops: '/categories',
  category_spotlight: '/categories',
  trust_cod: '/help',
  seller_recruitment: '/help',
  seasonal: '/categories',
};

/** Link target: explicit `to` wins, then linkType/linkId, then per-type. */
export function slideLink(slide, type) {
  const explicit = safeSlidePath(slide?.to) || safeSlidePath(slide?.link);
  if (explicit) return explicit;
  const linkId = clean(slide?.linkId) || (typeof slide?.linkId === 'number' ? String(slide.linkId) : null);
  if (linkId) {
    const encoded = encodeURIComponent(linkId);
    switch (slide?.linkType) {
      case 'category': return `/categories/${encoded}`;
      case 'product': return `/product/${encoded}`;
      case 'shop':
      case 'store': return `/stores/${encoded}`;
      case 'page': return /^[a-z0-9][a-z0-9\-/]*$/i.test(linkId) ? `/${linkId}` : TYPE_FALLBACK_PATH[type];
      default: break;
    }
  }
  return TYPE_FALLBACK_PATH[type] || '/categories';
}

function validDateOrNull(value) {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Map API slides to carousel slides for the active language.
 * Defensive even though the server filters: slides outside their
 * startsAt/endsAt window, without a title in either language, or with
 * an unknown type (→ lifestyle) never break the home page. Sorted by
 * sortOrder, stable for ties.
 */
export function normalizeApiSlides(slides, language = 'fr', now = Date.now()) {
  if (!Array.isArray(slides)) return [];
  return slides
    .map((slide, index) => {
      if (!slide || typeof slide !== 'object') return null;
      const startsAt = validDateOrNull(slide.startsAt);
      const endsAt = validDateOrNull(slide.endsAt);
      if (startsAt !== null && startsAt > now) return null;
      if (endsAt !== null && endsAt <= now) return null;
      // Copy picked from the FR/EN fields is already localized (raw);
      // generic legacy fields may be i18n source strings, so those
      // keep going through the catalogue in the carousel.
      const localizedTitle = pick(slide, 'titleFr', 'titleEn', language);
      const title = localizedTitle || clean(slide.title);
      if (!title) return null;
      const localizedTag = pick(slide, 'tagFr', 'tagEn', language);
      const localizedSubtitle = pick(slide, 'bodyFr', 'bodyEn', language)
        || pick(slide, 'subtitleFr', 'subtitleEn', language);
      const localizedCta = pick(slide, 'ctaFr', 'ctaEn', language);
      const type = HOME_SLIDE_TYPES.includes(slide.type) ? slide.type : 'lifestyle';
      return {
        id: slide.id ?? `api-slide-${index}`,
        type,
        imageUrl: clean(slide.imageUrl),
        tag: localizedTag || clean(slide.tag),
        title,
        subtitle: localizedSubtitle || clean(slide.subtitle),
        cta: localizedCta || clean(slide.cta),
        to: slideLink(slide, type),
        icon: clean(slide.icon),
        durationMs: slideDurationMs(slide),
        endsAt: endsAt !== null ? new Date(endsAt).toISOString() : null,
        sortOrder: typeof slide.sortOrder === 'number' ? slide.sortOrder : index,
        index,
        tagRaw: Boolean(localizedTag),
        titleRaw: Boolean(localizedTitle),
        subtitleRaw: Boolean(localizedSubtitle),
        ctaRaw: Boolean(localizedCta),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.index - b.index)
    .map(({ index, sortOrder, ...slide }) => slide);
}

/**
 * Fallback slides when the API sends none: the previous defaults
 * expanded to the creative slide types. Copy is i18n source strings
 * (FR + EN in the catalogues) and promises nothing a real product,
 * price or programmed offer would have to back.
 */
export function defaultHomeSlides() {
  return [
    {
      id: 'default-premium-songhai',
      type: 'lifestyle',
      imageUrl: '/hero/malian-songhai.svg',
      imagePosition: '68% 28%',
      tag: 'Essentials',
      kicker: 'Yobou Collection',
      title: 'The market that makes you smile',
      subtitle: 'In Bambara · Cash on delivery',
      cta: 'Open',
      rowTitle: 'Yobou Sugu',
      rowSubtitle: 'Bamako · Cash on delivery',
      to: '/categories',
      icon: 'shopping_bag',
      durationMs: 4200,
    },
    {
      id: 'default-premium-bazin',
      type: 'category_spotlight',
      imageUrl: '/hero/bazin-tissus.svg',
      tag: 'Bazin & fabrics',
      kicker: 'Craftsmanship',
      title: 'Fabrics that tell the story of Mali',
      subtitle: 'By the metre or by the coupon, sewn for you',
      cta: 'See',
      rowTitle: 'Bazin & fabrics',
      rowSubtitle: 'Ready-to-wear · Made to measure',
      to: '/categories',
      icon: 'grid_view',
      durationMs: 4200,
    },
    {
      id: 'default-premium-voice',
      type: 'lifestyle',
      imageUrl: '/hero/marche.svg',
      tag: 'Bambara Assistant',
      kicker: 'Voice assistant',
      title: 'Speak, Yobou takes care of the rest',
      subtitle: 'For the whole family, without needing to read',
      cta: 'Talk',
      rowTitle: 'Bambara Assistant',
      rowSubtitle: 'Voice · Français · English',
      to: '/assistant-vocal',
      icon: 'mic',
      durationMs: 4200,
    },
    {
      id: 'default-trust-cod',
      type: 'trust_cod',
      title: 'Pay cash when you receive it',
      subtitle: 'The courier arrives, you check your order, then you pay. Simple and safe.',
      cta: 'How it works',
      to: '/help',
      icon: 'payments',
    },
    {
      id: 'default-seller-recruitment',
      type: 'seller_recruitment',
      title: 'Do you sell? Open your Yobou shop',
      subtitle: 'Reach customers near you and grow your business with Yobou.',
      cta: 'Become a seller',
      to: '/help',
      icon: 'sell',
    },
  ];
}
