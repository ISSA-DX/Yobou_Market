// Unit tests for home marketing slides (API mapping + defaults).
// Run: npm run test:unit  (Node built-in runner, no new dependencies)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SLIDE_DURATION_MS,
  defaultHomeSlides,
  normalizeApiSlides,
  safeSlidePath,
  slideDurationMs,
  slideLink,
} from './homeSlides.js';

const NOW = Date.parse('2026-12-13T08:00:00.000Z');

const apiSlide = (overrides = {}) => ({
  id: 's1',
  type: 'lifestyle',
  imageUrl: 'https://cdn.example/slide.jpg',
  titleFr: 'Votre téléphone, déjà dans votre main',
  titleEn: 'Your phone, already in your hand',
  bodyFr: 'Le produit en usage, chez vous.',
  bodyEn: 'The product in use, at home.',
  ctaFr: 'Découvrir',
  ctaEn: 'Discover',
  linkType: 'category',
  linkId: 'phones',
  to: '/categories/phones',
  durationSec: 5,
  sortOrder: 1,
  startsAt: null,
  endsAt: null,
  ...overrides,
});

test('duration: default 3.6s, per-slide durationSec, clamped', () => {
  assert.equal(DEFAULT_SLIDE_DURATION_MS, 3600);
  assert.equal(slideDurationMs(null), 3600);
  assert.equal(slideDurationMs({}), 3600);
  assert.equal(slideDurationMs({ durationSec: 5 }), 5000);
  assert.equal(slideDurationMs({ durationSec: 3.6 }), 3600);
  assert.equal(slideDurationMs({ durationSec: 0 }), 3600);
  assert.equal(slideDurationMs({ durationSec: -2 }), 3600);
  assert.equal(slideDurationMs({ durationSec: 'soon' }), 3600);
  assert.equal(slideDurationMs({ durationSec: 0.2 }), 1500);
  assert.equal(slideDurationMs({ durationSec: 120 }), 15000);
  assert.equal(slideDurationMs({ durationMs: 4200 }), 4200);
});

test('API slides map FR/EN by active language, with fallback to the other', () => {
  const [fr] = normalizeApiSlides([apiSlide()], 'fr', NOW);
  assert.equal(fr.title, 'Votre téléphone, déjà dans votre main');
  assert.equal(fr.subtitle, 'Le produit en usage, chez vous.');
  assert.equal(fr.cta, 'Découvrir');
  assert.equal(fr.to, '/categories/phones');
  assert.equal(fr.durationMs, 5000);
  assert.equal(fr.titleRaw, true);

  const [en] = normalizeApiSlides([apiSlide()], 'en', NOW);
  assert.equal(en.title, 'Your phone, already in your hand');
  assert.equal(en.cta, 'Discover');

  const [fallback] = normalizeApiSlides(
    [apiSlide({ titleEn: '', bodyEn: null, ctaEn: undefined })],
    'en',
    NOW,
  );
  assert.equal(fallback.title, 'Votre téléphone, déjà dans votre main');
  assert.equal(fallback.cta, 'Découvrir');

  // Generic legacy copy (no FR/EN fields) stays translatable, not raw.
  const [legacy] = normalizeApiSlides(
    [{ title: 'Discover', subtitle: 'New arrivals', cta: 'Shop now' }],
    'fr',
    NOW,
  );
  assert.equal(legacy.titleRaw, false);
  assert.equal(legacy.subtitleRaw, false);
  assert.equal(legacy.ctaRaw, false);
});

test('API slides: sortOrder respected, window + titleless filtered, unknown type safe', () => {
  const slides = normalizeApiSlides([
    apiSlide({ id: 'second', sortOrder: 2 }),
    apiSlide({ id: 'first', sortOrder: 1 }),
    apiSlide({ id: 'future', sortOrder: 0, startsAt: '2026-12-20T00:00:00.000Z' }),
    apiSlide({ id: 'expired', sortOrder: 0, endsAt: '2026-12-13T07:59:59.000Z' }),
    apiSlide({ id: 'no-title', sortOrder: 0, titleFr: ' ', titleEn: '' }),
    apiSlide({ id: 'weird', sortOrder: 3, type: 'hologram' }),
    null,
    'junk',
  ], 'fr', NOW);
  assert.deepEqual(slides.map((s) => s.id), ['first', 'second', 'weird']);
  assert.equal(slides[2].type, 'lifestyle');
  assert.deepEqual(normalizeApiSlides(null, 'fr', NOW), []);
  assert.deepEqual(normalizeApiSlides(undefined, 'en', NOW), []);
});

test('deal slide keeps a future endsAt for the countdown chip', () => {
  const [deal] = normalizeApiSlides([
    apiSlide({ type: 'deal', endsAt: '2026-12-13T12:00:00.000Z' }),
  ], 'fr', NOW);
  assert.equal(deal.type, 'deal');
  assert.equal(deal.endsAt, '2026-12-13T12:00:00.000Z');
  const [plain] = normalizeApiSlides([apiSlide({ endsAt: 'not-a-date' })], 'fr', NOW);
  assert.equal(plain.endsAt, null);
});

test('slide links: explicit to wins, linkType/linkId derived, external rejected', () => {
  assert.equal(slideLink(apiSlide(), 'lifestyle'), '/categories/phones');
  assert.equal(slideLink({ linkType: 'product', linkId: 'p 1' }, 'deal'), '/product/p%201');
  assert.equal(slideLink({ linkType: 'shop', linkId: 'v9' }, 'local_shops'), '/stores/v9');
  assert.equal(slideLink({ linkType: 'category', linkId: 'home' }, 'category_spotlight'), '/categories/home');
  assert.equal(slideLink({ linkType: 'page', linkId: 'help' }, 'trust_cod'), '/help');
  assert.equal(slideLink({}, 'new_arrivals'), '/search?showOnNewArrivals=true&sort=newest');
  assert.equal(slideLink({}, 'seller_recruitment'), '/help');
  // External / protocol-relative targets never navigate off-app.
  assert.equal(safeSlidePath('https://example.com/x'), null);
  assert.equal(safeSlidePath('//example.com/x'), null);
  assert.equal(slideLink({ to: 'https://example.com/x' }, 'deal'), '/categories');
});

test('default slides: creative types, honest copy, in-app links', () => {
  const slides = defaultHomeSlides();
  assert.deepEqual(
    slides.map((s) => s.type),
    ['lifestyle', 'category_spotlight', 'lifestyle', 'trust_cod', 'seller_recruitment'],
  );
  for (const slide of slides) {
    assert.ok(slide.title && slide.subtitle && slide.cta, slide.id);
    assert.match(slide.to, /^\//, slide.id);
    if (slide.imageUrl) assert.match(slide.imageUrl, /^\/hero\//, slide.id);
    assert.equal(slide.endsAt, undefined, slide.id);
    // No invented products, prices, discounts or urgency.
    assert.doesNotMatch(
      `${slide.title} ${slide.subtitle}`,
      /FCFA|XOF|€|\$|%|\bpromo\b|\bsale\b/i,
      slide.id,
    );
  }
});
