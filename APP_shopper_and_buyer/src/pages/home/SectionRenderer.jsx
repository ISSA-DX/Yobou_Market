// Renders the home sections in admin order (GET /api/home), or the
// client-side fallback sections when that endpoint is not live yet
// (see lib/homeSections). Empty product/store sections are hidden —
// never fake products, prices or urgency. A deals countdown appears
// only when the admin programmed a future `endsAt`.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../components/Icon';
import ProductCard from '../../components/ProductCard';
import Rail, { RAIL_ITEM } from '../../components/Rail';
import CategoryRail from './CategoryRail';
import HeroCarousel from './HeroCarousel';
import { useStore } from '../../store';
import { formatPrice, DEFAULT_CURRENCY } from '../../lib/format';
import { productImage } from '../../lib/productImage';
import { countdownParts, discountPercent, sectionTitle } from '../../lib/homeSections';
import { getLanguage, t as translate } from '../../i18n/core';

const DEFAULT_TITLES = {
  category_rail: 'Categories',
  deals: "Today's deals",
  best_sellers: 'Best sellers',
  new_arrivals: 'New arrivals',
  trusted_stores: 'Trusted stores',
};

const SECTION_EMOJI = {
  deals: '⚡',
  best_sellers: '🏆',
  new_arrivals: '🆕',
  trusted_stores: '🏪',
};

export default function SectionRenderer({ sections = [], categories = [], onAdd, showEmptyState = false }) {
  return (
    <>
      {sections.map((section) => (
        <HomeSection
          key={section.id}
          section={section}
          categories={categories}
          onAdd={onAdd}
        />
      ))}
      {showEmptyState && <EmptyCatalogue />}
    </>
  );
}

function HomeSection({ section, categories, onAdd }) {
  const title = sectionTitle(
    section,
    getLanguage(),
    translate(DEFAULT_TITLES[section.type] || 'Categories'),
  );
  const maxItems = typeof section.config?.maxItems === 'number' && section.config.maxItems > 0
    ? section.config.maxItems
    : null;
  const products = maxItems ? section.products.slice(0, maxItems) : section.products;

  switch (section.type) {
    case 'category_rail':
      return <CategoryRail categories={section.categories?.length ? section.categories : categories} title={title} />;
    case 'hero':
      return <HeroCarousel slides={heroSlides(section)} />;
    case 'deals':
      if (products.length === 0) return null;
      return (
        <section aria-label={title} className="reveal reveal-fade-up -mx-4 px-4 py-4 lg:mx-0 lg:px-6 lg:rounded-3xl bg-gradient-to-br from-orange-50 via-amber-50 to-white border-y lg:border border-orange-100">
          <SectionHeading emoji={SECTION_EMOJI.deals} title={title} subtitle={translate('Selected by the Yobou team')}>
            <DealCountdown endsAt={section.endsAt} />
          </SectionHeading>
          <Rail label={translate('deals')} className="gap-3 -mx-4 px-4 pb-1">
            {products.map((product) => (
              <div key={product.id} className={RAIL_ITEM}>
                <ProductCard product={product} onAdd={onAdd} />
              </div>
            ))}
          </Rail>
        </section>
      );
    case 'best_sellers':
      if (products.length === 0) return null;
      return (
        <section aria-label={title} className="reveal reveal-fade-up">
          <SectionHeading emoji={SECTION_EMOJI.best_sellers} title={title} />
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 lg:gap-4">
            {products.slice(0, 8).map((product) => (
              <ProductCard key={product.id} product={product} onAdd={onAdd} />
            ))}
          </div>
        </section>
      );
    case 'new_arrivals':
      if (products.length === 0) return null;
      return (
        <section aria-label={title} className="reveal reveal-fade-up">
          <SectionHeading
            emoji={SECTION_EMOJI.new_arrivals}
            title={title}
            subtitle={translate('Just landed from our stores')}
            actionTo="/search?showOnNewArrivals=true&sort=newest"
          />
          <Rail label={translate('New arrivals')} className="gap-3 -mx-4 px-4 pb-1 pt-2">
            {products.map((product) => (
              <div key={product.id} className={`${RAIL_ITEM} relative`}>
                <span className="absolute z-10 -top-2 left-2 px-2 py-0.5 rounded-full bg-[#091F52] text-white text-label-sm font-black tracking-wide shadow-pop">
                  {translate('NEW')}
                </span>
                <ProductCard product={product} onAdd={onAdd} />
              </div>
            ))}
          </Rail>
        </section>
      );
    case 'trusted_stores':
      if (!section.stores?.length) return null;
      return (
        <section aria-label={title} className="reveal reveal-fade-up">
          <SectionHeading emoji={SECTION_EMOJI.trusted_stores} title={title} subtitle={translate('Approved sellers')} />
          <Rail label={translate('stores')} className="gap-3 -mx-4 px-4 pb-1">
            {section.stores.map((store) => (
              <StoreCard key={store.id} store={store} />
            ))}
          </Rail>
        </section>
      );
    case 'trust':
      return <TrustStrip />;
    default:
      return null;
  }
}

function SectionHeading({ emoji, title, subtitle, actionTo, children }) {
  return (
    <div className="flex items-start justify-between gap-3 mb-3">
      <div className="min-w-0">
        <h2 className="section-title flex items-center gap-2 break-words">
          {emoji && <span aria-hidden="true">{emoji}</span>}
          <span>{title}</span>
        </h2>
        {subtitle && <p className="text-label-md text-on-surface-variant mt-0.5">{subtitle}</p>}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {children}
        {actionTo && (
          <Link to={actionTo} className="min-h-[44px] inline-flex items-center gap-0.5 px-1 text-sm font-semibold text-primary">
            {translate('See all')} <Icon name="chevron_right" className="text-[18px]" />
          </Link>
        )}
      </div>
    </div>
  );
}

// Countdown ONLY for an admin-programmed future end (section.endsAt).
// No end-of-day fallback, no invented urgency.
function DealCountdown({ endsAt }) {
  const [now, setNow] = useState(() => Date.now());
  const parts = countdownParts(endsAt, now);
  useEffect(() => {
    if (!endsAt || !countdownParts(endsAt)) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [endsAt]);
  if (!parts) return null;
  const pad = (n) => String(n).padStart(2, '0');
  const dayUnit = getLanguage() === 'fr' ? 'j' : 'd';
  const time = `${parts.days > 0 ? `${parts.days}${dayUnit} ` : ''}${pad(parts.hours)}:${pad(parts.minutes)}:${pad(parts.seconds)}`;
  return (
    <span
      className="inline-flex min-h-[32px] items-center gap-1 rounded-full bg-[#F58220] text-white px-3 py-1 text-label-md font-black tabular-nums"
      aria-label={translate('Ends in {time}', { time })}
    >
      <Icon name="timer" className="text-[16px]" fill />
      {time}
    </span>
  );
}

function heroSlides(section) {
  const currency = useStore.getState().user?.currency || DEFAULT_CURRENCY;
  const language = getLanguage();
  const configSlides = section.config?.slides;
  if (Array.isArray(configSlides) && configSlides.length > 0) {
    return configSlides.map((slide) => ({
      tag: (language === 'en' ? slide.tagEn : slide.tagFr) || slide.tag || 'Promotion',
      tagIcon: slide.tagIcon || 'campaign',
      title: (language === 'en' ? slide.titleEn : slide.titleFr) || slide.title || '',
      subtitle: (language === 'en' ? slide.subtitleEn : slide.subtitleFr) || slide.subtitle || '',
      cta: (language === 'en' ? slide.ctaEn : slide.ctaFr) || slide.cta || 'Discover',
      to: slide.to || slide.link || '/categories',
      imageUrl: slide.imageUrl || null,
      icon: slide.icon || 'storefront',
    })).filter((slide) => slide.title);
  }

  const dealSlides = (section.products || []).slice(0, 3).map((product) => {
    const percent = discountPercent(product);
    return {
      tag: "Today's deal",
      tagIcon: 'bolt',
      title: product.name,
      subtitle: percent > 0
        ? `${formatPrice(product.priceCents, currency)} · -${percent}%`
        : formatPrice(product.priceCents, currency),
      cta: 'Shop the deal',
      to: `/product/${product.id}`,
      imageUrl: productImage(product),
      icon: 'local_offer',
    };
  });

  if (dealSlides.length > 0) {
    return [
      ...dealSlides,
      {
        tag: 'New stores',
        tagIcon: 'storefront',
        title: 'Sellers from your neighbourhood',
        subtitle: 'Buy local, receive fast, pay on delivery.',
        cta: 'Discover',
        to: '/categories',
        icon: 'storefront',
      },
    ];
  }

  // Empty catalogue: welcoming copy only — no offer is promised that
  // no real product backs.
  return [
    {
      tag: 'Welcome to Yobou',
      tagIcon: 'storefront',
      title: 'Everything you love, delivered to your door',
      subtitle: 'Verified local stores, fast delivery, cash on delivery.',
      cta: 'See the categories',
      to: '/categories',
      icon: 'shopping_bag',
    },
    {
      tag: 'New stores',
      tagIcon: 'storefront',
      title: 'Sellers from your neighbourhood',
      subtitle: 'Buy local, receive fast, pay on delivery.',
      cta: 'Discover',
      to: '/categories',
      icon: 'storefront',
    },
  ];
}

function StoreCard({ store }) {
  const name = store.businessName || store.name || '';
  return (
    <Link to={`/stores/${store.id}`} className="snap-start shrink-0 w-56 card overflow-hidden group min-h-[44px]">
      <div className="relative h-16 bg-gradient-to-br from-[#091F52] to-[#123a9e]">
        {store.bannerUrl && (
          <img src={store.bannerUrl} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
        )}
      </div>
      <div className="px-3 pb-3 -mt-6 relative">
        <span className="w-12 h-12 rounded-xl bg-white ring-2 ring-white shadow flex items-center justify-center overflow-hidden">
          {store.logoUrl
            ? <img src={store.logoUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
            : <Icon name="storefront" className="text-[24px] text-[#091F52]" />}
        </span>
        <div className="mt-1.5 font-semibold text-sm truncate">{name}</div>
        {(store.productCount > 0 || store.dealCount > 0) && (
          <div className="text-label-sm text-on-surface-variant">
            {store.productCount > 0 && `${store.productCount} ${translate('product')}${store.productCount === 1 ? '' : 's'}`}
            {store.productCount > 0 && store.dealCount > 0 && ' · '}
            {store.dealCount > 0 && translate('{count} promotions', { count: store.dealCount })}
          </div>
        )}
        <span className="mt-2 inline-flex min-h-[44px] items-center gap-0.5 text-label-md font-semibold text-primary">
          {translate('Visit store')} <Icon name="chevron_right" className="text-[16px]" />
        </span>
      </div>
    </Link>
  );
}

function TrustStrip() {
  const items = [
    ['local_shipping', 'Fast delivery', 'Neighbourhood + landmark'],
    ['payments', 'Pay cash on delivery', 'Pay when you receive it'],
    ['sync_alt', '15-day returns', 'Easy refunds'],
  ];
  return (
    <section aria-label={translate('Trusted stores')} className="reveal reveal-fade-up grid grid-cols-3 gap-2 lg:gap-4">
      {items.map(([icon, title, subtitle]) => (
        <div key={title} className="card px-2.5 py-3 lg:py-5 flex flex-col items-center text-center gap-1">
          <span className="w-10 h-10 rounded-full bg-[#091F52]/5 flex items-center justify-center">
            <Icon name={icon} className="text-[#F58220] text-[22px]" />
          </span>
          <div className="text-label-md lg:text-sm font-bold leading-tight break-words">{translate(title)}</div>
          <div className="text-label-sm font-medium text-on-surface-variant leading-tight break-words">{translate(subtitle)}</div>
        </div>
      ))}
    </section>
  );
}

// One clear empty state for the current 0-product catalogue, instead
// of a stack of empty product sections.
function EmptyCatalogue() {
  return (
    <section className="reveal reveal-fade-up card px-5 py-8 text-center">
      <div className="w-16 h-16 rounded-2xl bg-[#091F52]/5 mx-auto flex items-center justify-center mb-3">
        <Icon name="storefront" className="text-[32px] text-[#F58220]" />
      </div>
      <h2 className="text-title-lg font-bold">
        <span aria-hidden="true">🧺 </span>
        {translate('Shops are coming soon')}
      </h2>
      <p className="text-sm text-on-surface-variant mt-1.5 max-w-sm mx-auto">
        {translate('The catalogue is filling up. Browse the categories and come back very soon: the first offers will be here.')}
      </p>
      <Link
        to="/categories"
        className="mt-4 inline-flex min-h-[44px] items-center gap-1 rounded-full bg-[#F58220] text-white font-bold px-5 py-2.5 text-sm shadow-card"
      >
        {translate('See the categories')} <Icon name="arrow_forward" className="text-[16px]" />
      </Link>
    </section>
  );
}
