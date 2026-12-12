// Categories — approved design: search, filter chips
// (Tout / Populaires / Promotions / Nouveautés / Boutiques locales)
// and 2-column tiles (icon or admin image, name, sub-departments).
// Chips filter/sort on real catalogue counts only; a chip with
// nothing behind it shows a polished French empty state instead of
// invented numbers. Tile counts appear only when products exist.
//
// Data: GET /api/products/categories + GET /api/products (for the
// per-category promotion / new-arrival / local-store counts).
// ?c=<slug> (linked from a category page's breadcrumb) highlights
// that tile.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Icon from '../../components/Icon';
import CameraSearchButton from '../../components/CameraSearchButton';
import { useApi } from '../../useApi.jsx';
import { useProductLiveSync } from '../../lib/useProductLiveSync';
import { themeFor, categoryPath } from '../../lib/categoryTheme';
import { plural } from '../../lib/categoryFormat';
import { categoryStats, filterCategories, subcategoryMatches } from '../../lib/categoryBrowse';
import { categoryLabel, contentLabel } from '../../lib/categoryName';
import { t as translate } from '../../i18n/core';

const CHIPS = [
  { key: 'all', label: 'All', icon: 'apps' },
  { key: 'popular', label: 'Popular', icon: 'star' },
  { key: 'promotions', label: 'Promotions', icon: 'local_offer' },
  { key: 'new', label: 'New arrivals', icon: 'new_releases' },
  { key: 'local', label: 'Local stores', icon: 'storefront' },
];

const CHIP_EMPTY = {
  promotions: 'No category with promotions yet',
  new: 'No category with new arrivals yet',
  local: 'No local store category yet',
};

export default function Categories() {
  const [params] = useSearchParams();
  const [query, setQuery] = useState('');
  const [chip, setChip] = useState('all');
  const { data, error, loading, refetch } = useApi('/api/products/categories');
  const productsApi = useApi('/api/products?pageSize=100');
  useProductLiveSync(refetch, { alsoCategories: true });
  useProductLiveSync(productsApi.refetch);
  const categories = useMemo(() => (Array.isArray(data?.categories) ? data.categories : []).filter((c) => c?.name), [data]);
  const selectedSlug = params.get('c');

  const stats = useMemo(
    () => categoryStats(categories, Array.isArray(productsApi.data?.products) ? productsApi.data.products : []),
    [categories, productsApi.data],
  );
  const tiles = useMemo(
    () => filterCategories(categories, { query, chip, stats, labelOf: categoryLabel }),
    [categories, query, chip, stats],
  );
  const subMatches = useMemo(
    () => subcategoryMatches(categories, query, categoryLabel),
    [categories, query],
  );

  return (
    <div className="pb-6">
      {/* Header + category search */}
      <div className="sticky top-0 z-20 bg-[#091F52] text-white shadow-pop px-4 pt-4 pb-3 lg:static lg:rounded-b-3xl lg:px-8 lg:pt-8 lg:pb-6">
        <h1 className="text-headline-lg font-extrabold text-white">{translate('Categories')}</h1>
        <p className="text-sm text-white/80 mt-0.5">
          {translate('Find everything, by department — like at the market, only simpler.')}
        </p>
        <div className="relative mt-3 lg:max-w-xl">
          <Icon name="search" className="absolute left-4 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]" />
          <input
            className="input rounded-full pl-11 pr-24 h-12 w-full bg-white border-transparent shadow-none text-on-surface"
            placeholder={translate('Search categories and departments')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={translate('Search categories and departments')}
            type="search"
            enterKeyHint="search"
          />
          <CameraSearchButton className={`absolute ${query ? 'right-12' : 'right-1'} top-1/2 -translate-y-1/2 w-11 h-11 min-w-[44px] !min-h-[44px] rounded-full flex items-center justify-center`} />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-1 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full flex items-center justify-center text-on-surface-variant"
              aria-label={translate('Clear search')}
            >
              <Icon name="close" className="text-[20px]" />
            </button>
          )}
        </div>
      </div>

      {/* Filter chips — functional filtering/sorting of the tiles. */}
      <div
        className="flex gap-2 overflow-x-auto no-scrollbar px-4 py-3 lg:px-8"
        role="group"
        aria-label={translate('Filters')}
      >
        {CHIPS.map(({ key, label, icon }) => {
          const active = chip === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => setChip(key)}
              className={`shrink-0 min-h-[44px] inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold border transition-colors ${
                active
                  ? 'bg-[#F58220] border-[#F58220] text-white shadow-card'
                  : 'bg-white border-outline-variant/60 text-on-surface hover:border-[#F58220]/60'
              }`}
            >
              <Icon name={icon} fill={active} className="text-[18px]" />
              {translate(label)}
            </button>
          );
        })}
      </div>

      {error && !data && (
        <div className="mx-4 lg:mx-8 card p-4 bg-error/10 text-error text-sm flex items-center justify-between gap-3">
          <span>{translate('Could not load categories.')}</span>
          <button type="button" onClick={refetch} className="min-h-[44px] px-2 text-primary font-semibold">
            {translate('Retry')}
          </button>
        </div>
      )}

      {loading && !data && <TilesSkeleton />}

      {data && (
        <div className="px-4 lg:px-8">
          <div className="flex items-baseline justify-between gap-3 mt-1 mb-3">
            <h2 className="text-title-lg font-bold">{translate('All departments')}</h2>
            <span className="text-label-md text-on-surface-variant whitespace-nowrap">
              {plural(tiles.length, 'department')}
            </span>
          </div>
          <p className="text-label-md text-on-surface-variant -mt-2 mb-3">
            {translate('Counts are only shown when real products exist.')}
          </p>

          {tiles.length > 0 ? (
            <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {tiles.map((category) => (
                <li key={category.slug || category.name}>
                  <CategoryTile
                    category={category}
                    stat={stats.get(category.name)}
                    chip={chip}
                    highlighted={category.slug === selectedSlug}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyTiles
              query={query}
              chip={chip}
              onReset={() => { setQuery(''); setChip('all'); }}
            />
          )}

          {/* Sub-department matches while searching. */}
          {subMatches.length > 0 && (
            <div className="mt-6">
              <h3 className="text-title-md font-semibold mb-2">{translate('Departments')}</h3>
              <ul className="card divide-y divide-outline-variant/40 overflow-hidden">
                {subMatches.map(({ category, sub }) => (
                  <li key={`${category.slug}/${sub.slug}`}>
                    <Link
                      to={categoryPath(category, sub)}
                      className="flex items-center gap-3 px-4 min-h-[56px] py-2 hover:bg-surface-low"
                    >
                      <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${themeFor(category).tile}`}>
                        <Icon name={sub.icon || themeFor(category).icon} className="text-[20px]" />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block font-medium truncate">{categoryLabel(sub.name)}</span>
                        <span className="block text-label-sm text-on-surface-variant truncate">
                          {categoryLabel(category.name)}
                          {sub.productCount > 0 ? ` · ${plural(sub.productCount, 'product')}` : ''}
                        </span>
                      </span>
                      <Icon name="chevron_right" className="text-[20px] text-on-surface-variant shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {query.trim() && (
            <Link
              to={`/search?q=${encodeURIComponent(query.trim())}`}
              className="mt-4 flex min-h-[44px] items-center justify-center text-sm text-primary font-semibold"
            >
              {translate('Search products for “')}{query.trim()}” →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function CategoryTile({ category, stat, chip, highlighted }) {
  const theme = themeFor(category);
  const ref = useRef(null);
  useEffect(() => {
    if (highlighted) ref.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }, [highlighted]);

  const subNames = (Array.isArray(category.subcategories) ? category.subcategories : []).slice(0, 3).map((s) => categoryLabel(s?.name)).filter(Boolean);
  const detail = subNames.length > 0
    ? subNames.join(' · ')
    : contentLabel(category.tagline) || translate('Browse the department');

  // The count that backs the active chip (real data only).
  const chipCount = chip === 'promotions' && stat?.dealCount > 0
    ? translate('{count} promotions', { count: stat.dealCount })
    : chip === 'new' && stat?.newCount > 0
      ? translate('{count} new arrivals', { count: stat.newCount })
      : chip === 'local' && stat?.storeCount > 0
        ? translate('{count} local stores', { count: stat.storeCount })
        : null;

  return (
    <Link
      ref={ref}
      to={categoryPath(category)}
      aria-current={highlighted ? 'true' : undefined}
      className={`flex min-h-[132px] h-full flex-col items-start gap-2 rounded-2xl bg-white p-3.5 shadow-card border-2 transition-colors ${
        highlighted ? 'border-[#F58220]' : 'border-transparent hover:border-[#F58220]/50'
      }`}
    >
      <span className="flex w-full items-start justify-between gap-2">
        {category.imageUrl ? (
          <img
            src={category.imageUrl}
            alt=""
            loading="lazy"
            className="w-12 h-12 rounded-xl object-cover shrink-0"
            onError={(e) => { e.currentTarget.style.display = 'none'; }}
          />
        ) : (
          <span className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${theme.tile}`}>
            <Icon name={theme.icon} className="text-[26px]" />
          </span>
        )}
        <Icon name="chevron_right" className="text-[20px] text-on-surface-variant shrink-0 mt-0.5" />
      </span>
      <span className="w-full min-w-0">
        <span className="block font-bold leading-tight break-words">{categoryLabel(category.name)}</span>
        <span className="mt-1 block text-label-md text-on-surface-variant leading-snug line-clamp-2 break-words">
          {detail}
        </span>
        {(category.productCount > 0 || chipCount) && (
          <span className="mt-1.5 flex flex-wrap gap-1">
            {category.productCount > 0 && (
              <span className="rounded-full bg-[#091F52]/5 text-[#091F52] px-2 py-0.5 text-label-sm font-bold">
                {plural(category.productCount, 'product')}
              </span>
            )}
            {chipCount && (
              <span className="rounded-full bg-[#F58220]/10 text-[#b95a08] px-2 py-0.5 text-label-sm font-bold">
                {chipCount}
              </span>
            )}
          </span>
        )}
      </span>
    </Link>
  );
}

function EmptyTiles({ query, chip, onReset }) {
  const searching = Boolean(query.trim());
  return (
    <div className="card px-5 py-8 text-center">
      <div className="w-16 h-16 rounded-2xl bg-[#091F52]/5 mx-auto flex items-center justify-center mb-3">
        <Icon name={searching ? 'search_off' : 'storefront'} className="text-[32px] text-[#F58220]" />
      </div>
      <p className="text-title-md font-semibold">
        {searching
          ? `${translate('No categories match “')}${query.trim()}”`
          : translate(CHIP_EMPTY[chip] || 'No categories match “')}
      </p>
      <p className="text-sm text-on-surface-variant mt-1.5 max-w-sm mx-auto">
        {searching
          ? translate('Try a product name instead — we’ll search the whole store.')
          : translate('The shops are adding their products. Come back soon or explore another department.')}
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={onReset}
          className="inline-flex min-h-[44px] items-center rounded-full bg-[#F58220] text-white font-bold px-5 py-2.5 text-sm shadow-card"
        >
          {translate('Show all categories')}
        </button>
        {searching && (
          <Link
            to={`/search?q=${encodeURIComponent(query.trim())}`}
            className="inline-flex min-h-[44px] items-center rounded-full bg-white border border-outline-variant/60 font-semibold px-5 py-2.5 text-sm"
          >
            {translate('Search products for “')}{query.trim()}”
          </Link>
        )}
      </div>
    </div>
  );
}

function TilesSkeleton() {
  return (
    <div className="px-4 lg:px-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 animate-pulse" aria-hidden="true">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="min-h-[112px] rounded-2xl bg-surface-high" />
      ))}
    </div>
  );
}
