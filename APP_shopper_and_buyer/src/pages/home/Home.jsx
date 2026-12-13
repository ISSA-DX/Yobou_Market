// Home — admin-ordered sections (GET /api/home) with a client-side
// fallback derived from the existing products/categories APIs, so
// the page works before that endpoint is deployed and never breaks
// on an empty config (see lib/homeSections + SectionRenderer).
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api';
import { useStore } from '../../store';
import Icon from '../../components/Icon';
import ProductCard from '../../components/ProductCard';
import CameraSearchButton from '../../components/CameraSearchButton';
import Rail, { RAIL_ITEM } from '../../components/Rail';
import SectionRenderer from './SectionRenderer';
import { useApi, RetryError } from '../../useApi.jsx';
import { useNotifications } from '../../lib/useNotifications';
import { useProductLiveSync } from '../../lib/useProductLiveSync';
import { useRecentlyViewed } from '../../lib/useRecentlyViewed';
import { normalizeHomeSections } from '../../lib/homeSections';
import { toast } from '../../lib/toast';
import { t as translate } from '../../i18n/core';

// Shown only while /api/products/categories is still loading, so the
// rail never renders empty on first paint. Names match the curated
// Category table.
const FALLBACK_CATS = [
  { name: 'Electronics', icon: 'devices' }, { name: 'Phones', icon: 'smartphone' },
  { name: 'Computer', icon: 'computer' }, { name: 'Fashion', icon: 'checkroom' },
  { name: 'Shoes', icon: 'steps' }, { name: 'Beauty', icon: 'spa' },
  { name: 'Home', icon: 'chair' }, { name: 'Kitchen', icon: 'blender' },
  { name: 'Sports', icon: 'sports_basketball' }, { name: 'Fitness', icon: 'fitness_center' },
  { name: 'Toys', icon: 'toys' }, { name: 'Gaming', icon: 'sports_esports' },
];

export default function Home() {
  const navigate = useNavigate();
  const user = useStore((s) => s.user);
  const { unreadCount } = useNotifications(10);
  const cartCount = useStore((s) => s.cartCount);
  const [q, setQ] = useState('');

  // Admin-configured home. A failure here is not an error state: the
  // fallback derivation below renders the same design from the
  // existing catalogue APIs.
  const homeApi = useApi('/api/home');
  const catsApi = useApi('/api/products/categories');
  const productsApi = useApi('/api/products');
  // Curated rails fetched straight from the server (not only derived
  // from the first catalogue page), so a flagged product always
  // reaches the fallback sections.
  const recentDealsApi = useApi('/api/products?showOnRecentDeals=true&inStock=true&sort=newest&pageSize=10');
  const newArrivalsApi = useApi('/api/products?showOnNewArrivals=true&inStock=true&sort=newest&pageSize=10');
  const flashDealsApi = useApi('/api/products?showOnFlashDeals=true&inStock=true&sort=newest&pageSize=10');

  useProductLiveSync(homeApi.refetch);
  useProductLiveSync(catsApi.refetch, { alsoCategories: true });
  useProductLiveSync(productsApi.refetch);
  useProductLiveSync(recentDealsApi.refetch);
  useProductLiveSync(newArrivalsApi.refetch);
  useProductLiveSync(flashDealsApi.refetch);

  const { ids: recentIds, clear: clearRecent } = useRecentlyViewed();

  const fallbackProducts = useMemo(() => {
    const byId = new Map();
    for (const list of [
      productsApi.data?.products,
      recentDealsApi.data?.products,
      newArrivalsApi.data?.products,
      flashDealsApi.data?.products,
    ]) {
      for (const product of Array.isArray(list) ? list : []) {
        if (product?.id) byId.set(product.id, product);
      }
    }
    return [...byId.values()];
  }, [productsApi.data, recentDealsApi.data, newArrivalsApi.data, flashDealsApi.data]);

  const fallbackCategories = Array.isArray(catsApi.data?.categories) && catsApi.data.categories.length
    ? catsApi.data.categories.filter((c) => c?.name)
    : (catsApi.loading && !catsApi.data ? FALLBACK_CATS : []);

  const { sections, categories } = useMemo(
    () => normalizeHomeSections(homeApi.data, {
      products: fallbackProducts,
      categories: fallbackCategories,
    }),
    [homeApi.data, fallbackProducts, fallbackCategories],
  );

  const sectionProducts = sections.flatMap((s) => (Array.isArray(s.products) ? s.products : [])).filter((p) => p?.id);
  const catalogueLoaded = Boolean(productsApi.data || homeApi.data);
  const emptyCatalogue = catalogueLoaded
    && fallbackProducts.length === 0
    && sectionProducts.length === 0;
  const loadFailed = !catalogueLoaded
    && Boolean(productsApi.error)
    && Boolean(homeApi.error);

  const recentProducts = useMemo(() => {
    const byId = new Map(
      [...fallbackProducts, ...sectionProducts].map((p) => [p.id, p]),
    );
    return recentIds.map((id) => byId.get(id)).filter(Boolean).slice(0, 12);
    // sectionProducts is rebuilt each render; ids are the stable input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recentIds, fallbackProducts, sections]);

  async function quickAdd(product) {
    try {
      await useStore.getState().ensureGuestSession();
      await api('/api/cart', { method: 'POST', body: { productId: product.id, quantity: 1 } });
      await useStore.getState().refreshCartCount();
      // Stay on Home: the cart badge updates and the toast confirms.
      toast.addedToCart(product);
    } catch (e) {
      toast.error(translate('Could not add to cart. Please try again.'));
    }
  }

  return (
    <div className="pb-6">
      {/* Navy brand header (mobile): full Yobou Express logo, greeting,
          notifications, cart, full-width search, cash-on-delivery line.
          Laptops use DesktopHeader instead. */}
      <header className="lg:hidden sticky top-0 z-20 bg-[#091F52] text-white shadow-pop px-4 pt-3 pb-3">
        <div className="flex items-center justify-between gap-2">
          <Link to="/home" className="flex items-center gap-2.5 min-w-0 min-h-[44px]" aria-label={translate('Yobou home')}>
            <img
              src="/yobou-logo-express-horizontal-800.png"
              alt="Yobou Express"
              className="h-11 w-auto max-w-[150px] object-contain rounded-lg bg-white px-1.5 py-1"
            />
            <span className="leading-tight min-w-0">
              <span className="block font-extrabold tracking-tight truncate">
                {translate('Hi,')}{user?.name && user.name !== 'Guest' ? ` ${user.name.split(' ')[0]}` : ''} 👋
              </span>
              <span className="block text-label-sm text-white/75 truncate">
                {translate('Your market, delivered with care.')}
              </span>
            </span>
          </Link>
          <div className="flex items-center shrink-0">
            <HeaderIcon to="/notifications" icon="notifications" label={translate('Notifications')} count={unreadCount} />
            <HeaderIcon to="/cart" icon="shopping_bag" label={translate('Cart')} count={cartCount} />
          </div>
        </div>
        <form
          className="mt-3 relative"
          onSubmit={(e) => { e.preventDefault(); navigate(`/search?q=${encodeURIComponent(q)}`); }}
          role="search"
        >
          <Icon name="search" className="absolute left-4 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]" />
          <input
            className="input rounded-full pl-11 pr-24 h-12 bg-white border-transparent shadow-none text-on-surface"
            placeholder={translate('Search products, brands and categories')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            enterKeyHint="search"
            aria-label={translate('Search products, brands and categories')}
          />
          <CameraSearchButton className="absolute right-[3.25rem] top-1/2 -translate-y-1/2 w-11 h-11 min-w-[44px] !min-h-[44px] rounded-full flex items-center justify-center" />
          <button
            type="submit"
            className="absolute right-1 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-[#F58220] text-white flex items-center justify-center"
            aria-label={translate('Search')}
          >
            <Icon name="arrow_forward" className="text-[18px]" />
          </button>
        </form>
        <p className="mt-2.5 flex items-center gap-1.5 text-label-md text-white/85">
          <Icon name="payments" className="text-[16px] text-[#F58220]" />
          {translate('Cash on delivery · pay when you receive it')}
        </p>
      </header>

      <div className="px-4 pt-4 lg:pt-6 space-y-7 lg:space-y-10">
        {loadFailed ? (
          <RetryError
            message={translate("Couldn't load products.")}
            onRetry={() => { homeApi.refetch(); productsApi.refetch(); catsApi.refetch(); }}
          />
        ) : (
          <SectionRenderer
            sections={sections}
            categories={categories}
            onAdd={quickAdd}
            showEmptyState={emptyCatalogue}
          />
        )}

        {/* Recently viewed — personal, localStorage-backed, hidden when
            empty or when the product left the catalogue. */}
        {!emptyCatalogue && recentProducts.length > 0 && (
          <section className="reveal reveal-slide-right">
            <div className="flex items-center justify-between mb-3">
              <h2 className="section-title flex items-center gap-2">
                <Icon name="history" className="text-on-surface-variant" /> {translate('Recently viewed')}
              </h2>
              <button
                type="button"
                onClick={clearRecent}
                className="min-h-[44px] px-2 text-label-md text-on-surface-variant hover:text-primary"
                aria-label={translate('Clear recently viewed')}
              >
                {translate('Clear')}
              </button>
            </div>
            <Rail label={translate('recently viewed')} className="gap-3 -mx-4 px-4">
              {recentProducts.map((product) => (
                <div key={product.id} className={RAIL_ITEM}>
                  <ProductCard product={product} onAdd={quickAdd} />
                </div>
              ))}
            </Rail>
          </section>
        )}
      </div>
    </div>
  );
}

function HeaderIcon({ to, icon, label, count }) {
  return (
    <Link
      to={to}
      className="relative w-11 h-11 rounded-full flex items-center justify-center hover:bg-white/10"
      aria-label={`${label}${count ? ` (${count})` : ''}`}
    >
      <Icon name={icon} className="text-[24px] text-white" />
      {count > 0 && (
        <span className="absolute top-0.5 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#F58220] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-[#091F52]">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  );
}
