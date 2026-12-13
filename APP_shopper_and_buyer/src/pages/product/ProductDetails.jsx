import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import { api } from '../../api';
import { useStore } from '../../store';
import Icon from '../../components/Icon';
import { categoryPath } from '../../lib/categoryTheme';
import { toast } from '../../lib/toast';
import { useApi, RetryError } from '../../useApi.jsx';
import { productImages, imageUrlsOf } from '../../lib/productImage';
import { colorToHex } from '../../lib/colorSwatch';
import { formatPrice, DEFAULT_CURRENCY } from '../../lib/format';
import { useCatalogStream } from '../../lib/useSse';
import { useRecentlyViewed } from '../../lib/useRecentlyViewed';
import ProductDescriptionTabs from './ProductDescriptionTabs';
import RelatedProducts from './RelatedProducts';
import {
  variantsOf, presentDimensions, dimensionOptions, dimensionValue,
  defaultVariant as pickDefaultVariant, picksOf, findVariant,
  isOptionAvailable, pickOption, isVariantAvailable, variantStock,
  variantUnitPriceCents, variantLabel, qualityLabel, isFabric, isReadyMade,
  demographicLabel,
} from '../../lib/variant';
import { t as translate } from '../../i18n/core';

export default function ProductDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const refreshCart = useStore((s) => s.refreshCartCount);
  const toggleWishlist = useStore((s) => s.toggleWishlist);
  const wishlist = useStore((s) => s.wishlist);
  const currency = useStore((s) => s.user?.currency || DEFAULT_CURRENCY);
  const { data, error, loading, refetch } = useApi(`/api/products/${id}`);
  // Record this view for the "Recently viewed" rail on Home. Fires once
  // per product load — we don't track on every refetch so a live-sync
  // event doesn't bubble the same product back to the top.
  const { track: trackRecent } = useRecentlyViewed();
  const trackedRef = useRef(null);
  // Live sync — refetch when an event targets THIS product. Includes
  // product_variants_changed so a vendor/admin editing the variant
  // matrix updates the storefront without a manual refresh.
  useCatalogStream((frame) => {
    if (!frame?.event) return;
    if (
      frame.event !== 'product_updated'
      && frame.event !== 'product_deleted'
      && frame.event !== 'product_variants_changed'
    ) return;
    const targetId = frame.productId || frame.meta?.productId;
    if (targetId && targetId !== id) return;
    refetch();
  });
  const p = data?.product;
  // Record the view in the recently-viewed list once the product is
  // resolved. The ref guard prevents re-tracking on live-sync refetches
  // for the same product, which would otherwise bubble it to the top
  // every time a vendor edits a variant.
  useEffect(() => {
    if (p?.id && trackedRef.current !== p.id) {
      trackedRef.current = p.id;
      trackRecent(p.id);
    }
  }, [p?.id, trackRecent]);
  const [qty, setQty] = useState(1);
  const [activeImage, setActiveImage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const carouselRef = useRef(null);

  // Variant selection state: one pick per dimension present on the
  // product (colour → size/format → material → quality). Ready-made
  // clothes and fabric share this matrix; STANDARD products with legacy
  // colour/size rows keep working through the same code.
  // Memoised on the product object: a fresh array per render would
  // churn the carousel-image identity and reset the swipe position.
  const variants = useMemo(() => variantsOf(p), [p]);
  const dimensions = useMemo(() => presentDimensions(variants), [variants]);
  const [picks, setPicks] = useState({});
  const fabric = isFabric(p);
  const readyMade = isReadyMade(p);

  // Open on the best-stocked buyable row so the auto-picked combination
  // actually exists and can be added immediately. Derived synchronously
  // (not in an effect) so the first paint already shows that row's
  // price/photo: until the shopper taps, or after a live-sync refetch
  // deletes their row, effectivePicks falls back to the default row.
  // A sold-out-but-existing combo the shopper picked stays selected so
  // they see "Sold out" for what they chose.
  const defaultRow = useMemo(() => pickDefaultVariant(variants), [variants]);
  const matchedVariant = useMemo(
    () => (dimensions.every((d) => d in picks)
      ? findVariant(variants, picks, dimensions)
      : null),
    [variants, picks, dimensions],
  );
  const selectedVariant = matchedVariant || defaultRow;
  const effectivePicks = useMemo(
    () => (matchedVariant ? picks : picksOf(defaultRow, dimensions)),
    [matchedVariant, picks, defaultRow, dimensions],
  );
  const hasVariants = variants.length > 0;
  const variantAvailable = isVariantAvailable(selectedVariant);
  const stock = hasVariants ? variantStock(selectedVariant) : (p?.stock || 0);
  // Defensive: derived constants above the `if (!p)` early-exit must
  // tolerate p === undefined during the first render (see git history:
  // an unguarded p.stock blanked the PDP). Optional chaining keeps the
  // loading flash safe; the early-exit renders Loading… anyway.
  const outOfStock = hasVariants ? !variantAvailable : p?.stock === 0;
  const unitPriceCents = variantUnitPriceCents(p, selectedVariant);
  const showStockUrgency = stock > 0 && stock <= 5 && (!hasVariants || variantAvailable);

  // Tapping an option snaps downstream picks to a buyable combination
  // (see lib/variant.js pickOption) — the shopper is never left on a
  // dead combination, and sold-out/inactive downstream options render
  // greyed + disabled below.
  function choose(dimension, value) {
    setPicks(pickOption(variants, dimensions, dimension, value, effectivePicks));
  }

  // Carousel images follow the selection: the exact variant's photos,
  // else any photo for the picked colour ("see the red shirt when you
  // pick Red"), else the product gallery.
  const pickedVariantImages = useMemo(() => {
    if (!hasVariants) return null;
    const exact = imageUrlsOf(selectedVariant?.imageUrls);
    if (exact.length > 0) return exact;
    if (!effectivePicks.color) return null;
    const sameColor = variants
      .filter((v) => dimensionValue(v, 'color') === effectivePicks.color)
      .sort((a, b) => Number(isVariantAvailable(b)) - Number(isVariantAvailable(a)));
    for (const v of sameColor) {
      const urls = imageUrlsOf(v.imageUrls);
      if (urls.length > 0) return urls;
    }
    return null;
  }, [hasVariants, selectedVariant, effectivePicks.color, variants]);

  useEffect(() => {
    const el = carouselRef.current;
    if (!el) return;
    const onScroll = () => {
      const idx = Math.round(el.scrollLeft / el.clientWidth);
      setActiveImage(idx);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [p]);

  useEffect(() => {
    // Reset quantity when switching products.
    if (p) setQty(1);
  }, [p?.id]);

  // Keep quantity inside the selected variant's stock when the shopper
  // switches to a scarcer combination (metres for fabric).
  useEffect(() => {
    if (stock > 0) setQty((q) => Math.min(Math.max(1, q), stock));
  }, [stock, selectedVariant?.id]);

  // Image list for the carousel: per-color override when available,
  // otherwise the product-level gallery. Memoised so the swipe state
  // (`activeImage`) only resets when the array identity changes.
  const images = useMemo(
    () => pickedVariantImages || productImages(p),
    [pickedVariantImages, p],
  );

  // Reset the active-image pointer when the gallery changes so the
  // shopper doesn't see a stale "page 3 of 4" indicator after switching
  // to a color with fewer photos.
  useEffect(() => {
    setActiveImage(0);
    const el = carouselRef.current;
    if (el) el.scrollLeft = 0;
  }, [images]);

  if (error && !data) {
    return <RetryError message={translate("Couldn't load this product.")} onRetry={refetch} />;
  }
  if (!p) return <div className="p-8 text-center text-on-surface-variant">{translate("Loading…")}</div>;

  const saved = wishlist.includes(p.id);

  // Send exactly the variant the shopper picked. The picker snaps to a
  // buyable combination on every tap, so no silent substitution: if the
  // selected row is sold out/inactive the CTA is disabled instead of
  // adding a different colour/size/material than the one on screen.
  function pickVariantToSend() {
    return hasVariants ? selectedVariant : null;
  }

  async function add(e) {
    // Defensive: in Capacitor/Android WebViews a <button> without an
    // explicit type can trigger a form submission or a native reload
    // on tap. Preventing default here guarantees the click is handled
    // purely by React.
    e?.preventDefault?.();
    if (busy) return;
    setErr(''); setBusy(true);
    try {
      // Guests get a silent server-side user on first cart-add so the
      // existing /api/cart endpoint handles both logged-in customers
      // and guests without client-side branching. On 401 we re-mint
      // once via ensureGuestSession and retry — this covers the rare
      // case where the access token expired mid-session (refresh
      // cookie blown away). The orphan User row from the old guest
      // identity gets cleaned up by the 30-day purge cron.
      const sendVariant = pickVariantToSend();
      await withGuestRetry(() => api('/api/cart', {
        method: 'POST',
        body: {
          productId: p.id,
          variantId: sendVariant ? sendVariant.id : null,
          quantity: qty,
        },
      }));
      await refreshCart();
      toast.addedToCart(p);
      // v0.3.16: no longer navigate to /cart. The cart badge in
      // MobileShell updates via refreshCartCount() above, the sticky
      // CTA flips to a "Added" state for 3s, and the in-page Quick
      // add button mirrors the same confirmation. The user stays on
      // the PDP so they can keep shopping (or tap the cart icon in
      // the bottom nav to checkout). The "Buy Now" button below
      // (handled by `buy()`) still navigates to /checkout/shipping
      // because that flow is an explicit intent to purchase.
    } catch (ex) {
      handleError(ex);
    } finally {
      setBusy(false);
    }
  }

  // Share: the native sheet where the browser/OS has one; otherwise copy
  // the link and offer WhatsApp — the shopper always sees a result.
  async function share() {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: p.name, text: `${p.name} on Yobou`, url });
        return;
      } catch (ex) {
        if (ex?.name === 'AbortError') return; // shopper closed the sheet
      }
    }
    const whatsapp = { label: translate("WhatsApp"), href: `https://wa.me/?text=${encodeURIComponent(`${p.name} — ${url}`)}` };
    try {
      await navigator.clipboard.writeText(url);
      toast.success(translate("Link copied"), { action: whatsapp });
    } catch {
      toast.info(translate("Share this product on WhatsApp"), { action: whatsapp });
    }
  }

  // Run `fn` once. If it returns a 401, run ensureGuestSession (which
  // re-mints a server-side user if zustand is empty, or is a no-op if
  // a user exists) and retry once. Anything non-401 surfaces as-is.
  async function withGuestRetry(fn) {
    try {
      return await fn();
    } catch (ex) {
      if (ex?.status !== 401) throw ex;
      await useStore.getState().ensureGuestSession();
      return await fn();
    }
  }

  async function buy(e) {
    e?.preventDefault?.();
    if (busy) return;
    setErr(''); setBusy(true);
    try {
      const sendVariant = pickVariantToSend();
      await withGuestRetry(() => api('/api/cart', {
        method: 'POST',
        body: {
          productId: p.id,
          variantId: sendVariant ? sendVariant.id : null,
          quantity: qty,
        },
      }));
      await refreshCart();
      navigate('/checkout/shipping');
    } catch (ex) {
      handleError(ex);
    } finally {
      setBusy(false);
    }
  }

  function handleError(e) {
    // The previous behavior of redirecting to /login on 401 is removed
    // \u2014 guests can add to cart and start checkout without an account.
    // ensureGuestSession runs *before* the cart write, so by the time we
    // get a 401 it's a real out-of-the-ordinary failure. Surface the
    // humanized message so the shopper knows what to do next.
    setErr(humanizeCartError(e.data?.error));
  }

  // Add to cart / Buy now — in the sticky bottom bar on phones, inline in
  // the details column on laptops.
  const ctaDisabled = busy || outOfStock;
  const ctaButtons = (
    <>
      <button type="button" onClick={add} disabled={ctaDisabled} className="btn-secondary py-3 disabled:opacity-60">
        <Icon name="shopping_bag" />
        {outOfStock ? translate("Sold out") : translate("Add to Cart")}
      </button>
      <button type="button" onClick={buy} disabled={ctaDisabled} className="btn-primary py-3 disabled:opacity-60"> {translate("Buy Now")} </button>
    </>
  );
  const showImage = (i) => {
    const el = carouselRef.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };

  return (
    <div className="pb-32 lg:pb-4 lg:pt-6 lg:px-4">
      {/* Laptops: breadcrumb instead of the floating back button. */}
      <nav aria-label={translate("Breadcrumb")} className="hidden lg:flex items-center gap-1 text-sm text-on-surface-variant mb-5 min-w-0">
        <Link to="/home" className="hover:text-primary">{translate("Home")}</Link>
        <Icon name="chevron_right" className="text-[18px]" />
        <Link to={categoryPath({ name: p.category })} className="hover:text-primary">{p.category}</Link>
        {p.subcategory && (
          <>
            <Icon name="chevron_right" className="text-[18px]" />
            <Link to={categoryPath({ name: p.category }, { name: p.subcategory })} className="hover:text-primary">{p.subcategory}</Link>
          </>
        )}
        <Icon name="chevron_right" className="text-[18px]" />
        <span className="text-on-surface truncate">{p.name}</span>
      </nav>

      <div className="lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-10 xl:gap-14 lg:items-start">
      {/* Image carousel */}
      <div className="lg:sticky lg:top-[148px]">
      <div className="relative lg:rounded-3xl lg:overflow-hidden lg:ring-1 lg:ring-outline-variant/40">
        <div ref={carouselRef} className="reveal reveal-blur aspect-square bg-surface-low overflow-x-auto no-scrollbar snap-x snap-mandatory flex">
          {images.map((src, i) => (
            <img
              key={i}
              src={src}
              alt=""
              loading={i === 0 ? 'eager' : 'lazy'}
              decoding="async"
              className="w-full h-full object-cover snap-center shrink-0"
              onError={(e) => { e.currentTarget.src = '/seed-images/placeholder.svg'; }}
            />
          ))}
        </div>
        <div className="absolute top-3 inset-x-3 flex items-center justify-between">
          {/* Defensive type="button" on every PDP button. Sticky
              CTA was already fixed in the v0.3.9 patch; these close
              the same `type="submit"` WebView quirk for the rest of
              the page so no PDP button can reload the WebView. */}
          <button type="button" onClick={() => navigate(-1)} className="w-11 h-11 rounded-full bg-white/90 backdrop-blur flex items-center justify-center lg:invisible" aria-label={translate("Back")}>
            <Icon name="arrow_back" />
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={share} className="w-11 h-11 rounded-full bg-white/90 backdrop-blur flex items-center justify-center" aria-label={translate("Share")}>
              <Icon name="share" />
            </button>
            <button
              type="button"
              onClick={() => toggleWishlist(p.id)}
              className="w-11 h-11 rounded-full bg-white/90 backdrop-blur flex items-center justify-center"
              aria-label={saved ? translate("Remove from saved") : translate("Save")}
            >
              <Icon name="favorite" fill={saved} className={saved ? 'text-error' : 'text-on-surface'} />
            </button>
          </div>
        </div>
        <div className="absolute bottom-3 inset-x-0 flex justify-center gap-1.5">
          {images.map((_, i) => (
            <div key={i} className={`h-1.5 rounded-full transition-all ${i === activeImage ? 'w-4 bg-white' : 'w-1.5 bg-white/60'}`} />
          ))}
        </div>
        {images.length > 1 && (
          <>
            <button type="button" onClick={() => showImage(Math.max(0, activeImage - 1))} disabled={activeImage === 0} aria-label={translate("Previous photo")} className="hidden lg:flex absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/90 shadow-card items-center justify-center disabled:opacity-0 transition-opacity">
              <Icon name="chevron_left" className="text-[26px]" />
            </button>
            <button type="button" onClick={() => showImage(Math.min(images.length - 1, activeImage + 1))} disabled={activeImage === images.length - 1} aria-label={translate("Next photo")} className="hidden lg:flex absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/90 shadow-card items-center justify-center disabled:opacity-0 transition-opacity">
              <Icon name="chevron_right" className="text-[26px]" />
            </button>
          </>
        )}
      </div>
      {/* Laptops: thumbnail strip. */}
      {images.length > 1 && (
        <div className="hidden lg:flex gap-3 mt-3 overflow-x-auto no-scrollbar">
          {images.map((src, i) => (
            <button
              key={i}
              type="button"
              onClick={() => showImage(i)}
              aria-label={translate('Photo {n}', { n: i + 1 })}
              aria-current={i === activeImage}
              className={`shrink-0 w-20 h-20 rounded-xl overflow-hidden bg-surface-low ring-2 transition ${i === activeImage ? 'ring-primary' : 'ring-transparent hover:ring-outline-variant'}`}
            >
              <img src={src} alt="" loading="lazy" className="w-full h-full object-cover" onError={(e) => { e.currentTarget.src = '/seed-images/placeholder.svg'; }} />
            </button>
          ))}
        </div>
      )}
      </div>

      <div className="px-4 pt-5 lg:px-0 lg:pt-0 space-y-4 lg:space-y-5">
        <div className="reveal reveal-fade-up">
          <div className="eyebrow flex flex-wrap items-center gap-x-1">
            {p.vendor?.businessName && <span>{p.vendor.businessName} ·</span>}
            <Link to={categoryPath({ name: p.category })} className="hover:text-primary">{p.category}</Link>
            {p.subcategory && (
              <>
                <span aria-hidden="true">›</span>
                <Link to={categoryPath({ name: p.category }, { name: p.subcategory })} className="hover:text-primary">{p.subcategory}</Link>
              </>
            )}
          </div>
          {/* Product names read in ink (page titles elsewhere keep the brand blue). */}
          <h1 className="mt-1 text-headline-lg lg:text-[2rem] font-bold text-on-surface leading-tight">{p.name}</h1>
          {((fabric || readyMade) || demographicLabel(p, translate)) && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(fabric || readyMade) && (
                <span className="chip bg-primary-container/40 text-primary text-label-md font-semibold">
                  <Icon name={fabric ? 'straighten' : 'checkroom'} className="text-[14px]" />
                  {fabric ? translate("Fabric sold by length") : translate("Ready-made clothing")}
                </span>
              )}
              {demographicLabel(p, translate) && (
                <span className="chip bg-surface-low text-on-surface-variant text-label-md font-semibold">
                  <Icon name="groups" className="text-[14px]" />
                  {demographicLabel(p, translate)}
                </span>
              )}
            </div>
          )}
          <div className="mt-2 flex items-center gap-3">
            {typeof p.rating === 'number' && p.rating > 0 ? (
              <>
                <div className="flex items-center gap-0.5 text-secondary">
                  {[1,2,3,4,5].map((s) => (
                    <Icon key={s} name="star" fill={s <= Math.round(p.rating)} className="text-[16px]" />
                  ))}
                </div>
                <a href="#reviews" className="text-label-md text-on-surface-variant hover:text-primary">
                  {p.rating.toFixed(1)}{typeof p.reviewCount === 'number' && p.reviewCount > 0 ? translate(' ({count} reviews)', { count: p.reviewCount }) : ''}
                </a>
              </>
            ) : (
              <a href="#reviews" className="text-label-md text-on-surface-variant hover:text-primary"> {translate("No reviews yet — be the first")} </a>
            )}
          </div>
          {/* Price block. Amazon/Temu style: when there's a deal,
              the previous price is shown struck-through next to the
              current one and a percent-off chip turns the saving into
              a single scannable token. Without a deal we keep the
              baseline quiet so non-deal products don't get visual
              noise above the fold. Compare-at values come from the
              server's `compareAtPriceCents` which the admin/partner
              apps set in the deal-price workflow. */}
          <div className="mt-3 flex items-baseline gap-2 flex-wrap" aria-live="polite">
            <span className={`text-[28px] leading-8 font-extrabold tracking-tight ${p.compareAtPriceCents > unitPriceCents ? 'text-sale' : 'text-on-surface'}`}>
              {formatPrice(unitPriceCents, currency)}
            </span>
            {fabric && (
              <span className="text-label-md text-on-surface-variant font-medium">
                {translate("per metre / unit")}
              </span>
            )}
            {p.compareAtPriceCents && p.compareAtPriceCents > unitPriceCents && (
              <>
                <span className="text-on-surface-variant line-through text-base">
                  {formatPrice(p.compareAtPriceCents, currency)}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-sale text-white text-label-md font-black">
                  -{Math.round((1 - unitPriceCents / p.compareAtPriceCents) * 100)}%
                </span>
              </>
            )}
          </div>
          <div className="mt-2 flex items-center gap-2 text-label-md font-semibold flex-wrap">
            {!outOfStock ? (
              <span className={stock <= 5 ? 'text-amber-600' : 'text-tertiary'}>
                <Icon name={stock <= 5 ? 'local_fire_department' : 'check_circle'} className="text-[16px] align-text-bottom" fill />{' '}
                {stock <= 5
                  ? translate('Only {count} left — order soon', { count: stock })
                  : translate("In stock")}
              </span>
            ) : (
              <span className="text-error">{translate("Out of stock")}</span>
            )}
            <span className="text-on-surface-variant font-medium">
              · {translate("Delivery fee to be confirmed")}
            </span>
          </div>
        </div>

        {/* Variant pickers: colour (swatch + photo follows), size or
            fabric format, material, quality. Options whose combination
            with the upstream picks is sold out, inactive or not stocked
            are greyed, struck through and disabled; tapping an upstream
            option (e.g. another colour) snaps the rest to a buyable
            combination, so the shopper can never dead-end. */}
        {hasVariants && dimensions.map((dimension, dimIndex) => {
          const label = dimension === 'color'
            ? translate("Color")
            : dimension === 'size'
              ? (fabric ? translate("Format") : translate("Size"))
              : dimension === 'material'
                ? translate("Material")
                : translate("Quality");
          const pickedLabel = dimension === 'quality'
            ? qualityLabel(effectivePicks[dimension], translate)
            : effectivePicks[dimension];
          return (
            <div
              key={dimension}
              className="reveal reveal-slide-left"
              style={{ "--reveal-delay": `${80 + dimIndex * 60}ms` }}
            >
              <div className="flex items-center justify-between mb-2 gap-2">
                <div className="text-label-md text-on-surface-variant">
                  {label}
                  {pickedLabel && <span className="text-on-surface font-semibold"> · {pickedLabel}</span>}
                </div>
                {dimIndex === dimensions.length - 1 && (
                  <div
                    className={`text-label-md font-medium ${variantAvailable ? 'text-tertiary' : 'text-error'}`}
                    aria-live="polite"
                  >
                    {variantAvailable
                      ? translate('{count} in stock', { count: stock })
                      : translate("Sold out")}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
                {dimensionOptions(variants, dimension).map((value) => {
                  const isPicked = effectivePicks[dimension] === value;
                  const available = isOptionAvailable(variants, dimensions, dimension, value, effectivePicks);
                  const disabled = !available && !isPicked;
                  const text = dimension === 'quality' ? qualityLabel(value, translate) : value;
                  // Colour options carry the colour's own photo when a
                  // variant of that colour has one, else a swatch dot.
                  const colorPhoto = dimension === 'color'
                    ? variants
                      .filter((v) => dimensionValue(v, 'color') === value)
                      .map((v) => imageUrlsOf(v.imageUrls)[0])
                      .find(Boolean)
                    : null;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => choose(dimension, value)}
                      disabled={disabled}
                      aria-pressed={isPicked}
                      title={disabled ? translate("Sold out") : undefined}
                      aria-label={disabled
                        ? translate('{option} (sold out)', { option: text })
                        : text}
                      className={`flex items-center gap-2 px-3 min-h-[44px] rounded-full border text-sm font-medium transition ${
                        isPicked
                          ? 'border-primary bg-primary text-white'
                          : disabled
                            ? 'border-outline-variant/30 bg-surface-low text-on-surface-variant/40 line-through cursor-not-allowed'
                            : 'border-outline-variant/40 bg-white text-on-surface hover:border-primary/60'
                      }`}
                    >
                      {dimension === 'color' && (
                        colorPhoto ? (
                          <img
                            src={colorPhoto}
                            alt=""
                            loading="lazy"
                            className={`w-6 h-6 rounded-full object-cover border border-outline-variant/40 shrink-0 ${disabled ? 'grayscale opacity-50' : ''}`}
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          />
                        ) : (
                          <span
                            className={`w-5 h-5 rounded-full border border-outline-variant/40 shrink-0 ${disabled ? 'grayscale opacity-50' : ''}`}
                            style={{ background: colorToHex(value) }}
                            aria-hidden="true"
                          />
                        )
                      )}
                      <span>{text}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        {hasVariants && selectedVariant && (
          <div className="text-label-md text-on-surface-variant" aria-live="polite">
            {translate("Your choice:")} <span className="text-on-surface font-semibold">{variantLabel(selectedVariant, translate)}</span>
            {selectedVariant.sku && <span> · {translate("Ref.")} {selectedVariant.sku}</span>}
          </div>
        )}

        {/* Quantity — metres/units for fabric, with the running total so
            the shopper sees the full price before adding to cart. */}
        <div>
          <div className="flex items-center justify-between gap-3">
            <div className="text-label-md text-on-surface-variant">
              {fabric ? translate("Length (metres / units)") : translate("Quantity")}
            </div>
            <div className="flex items-center gap-3 bg-surface-low rounded-full px-3 py-1.5">
              <button
                type="button"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                disabled={qty <= 1}
                aria-label={translate("Decrease quantity")}
                className="w-11 h-11 rounded-full bg-white shadow-card flex items-center justify-center disabled:opacity-50"
              >
                <Icon name="remove" className="text-[16px]" />
              </button>
              <span className="font-semibold min-w-10 text-center">
                {qty}{fabric ? ` ${translate("m")}` : ''}
              </span>
              <button
                type="button"
                onClick={() => setQty((q) => Math.min(stock || 99, q + 1))}
                disabled={qty >= (stock || 99) || outOfStock}
                aria-label={translate("Increase quantity")}
                className="w-11 h-11 rounded-full bg-white shadow-card flex items-center justify-center disabled:opacity-50"
              >
                <Icon name="add" className="text-[16px]" />
              </button>
            </div>
          </div>
          {(fabric || qty > 1) && (
            <div className="mt-2 flex items-baseline justify-between gap-3" aria-live="polite">
              <span className="text-label-md text-on-surface-variant">
                {formatPrice(unitPriceCents, currency)}
                {fabric ? ` ${translate("per metre / unit")}` : ''} × {qty}
              </span>
              <span className="font-extrabold text-on-surface">
                {translate("Total:")} {formatPrice(unitPriceCents * qty, currency)}
              </span>
            </div>
          )}
          {showStockUrgency && (
            <div className="mt-1.5 text-label-md text-amber-600 font-semibold flex items-center gap-1">
              <Icon name="local_fire_department" className="text-[14px]" />
              {fabric
                ? translate('Only {count} m left — order soon', { count: stock })
                : translate('Only {count} left — order soon', { count: stock })}
            </div>
          )}
        </div>

        <div className="hidden lg:grid grid-cols-2 gap-3">{ctaButtons}</div>

        <div className="reveal reveal-flip"><ProductDescriptionTabs product={p} onChanged={() => refetch()} /></div>

        {/* Delivery card — expanded with cash-on-delivery (a Yobou
            selling point) and a stock urgency hint when stock is
            running low. Temu and Amazon both surface "Only N left,
            order soon" right above the variant picker; we put it on
            the delivery line so the value-prop stays consistent. */}
        <div className="reveal reveal-slide-right card p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-tertiary-container/20 flex items-center justify-center">
            <Icon name="local_shipping" className="text-tertiary" />
          </div>
          <div className="flex-1">
            <div className="font-semibold text-sm">
              {translate("Delivery fee to be confirmed")}
            </div>
            <div className="text-label-md text-on-surface-variant">{translate("Pay in cash when your order arrives.")}</div>
            {/* Stock urgency — appears only when stock is low (
                either the variant's, or the product's if no
                variants). Keeps the value-prop honest without
                inventing urgency the data doesn't support. */}
            {showStockUrgency && (
              <div className="mt-1 text-label-md text-error font-semibold flex items-center gap-1">
                <Icon name="bolt" className="text-[14px]" /> {translate("Only")} {stock} {translate("left — order soon")} </div>
            )}
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className="chip bg-secondary-container text-on-secondary-container text-label-md font-semibold">
              <Icon name="payments" className="text-[14px]" /> {translate("Cash on delivery")} </span>
          </div>
        </div>

        {/* Trust badges row — a thin strip under the delivery card
            that gives the shopper three single-glance guarantees.
            Amazon-style "Secure transaction / Returns / Authentic"
            chips; Temu-style "All Yobou purchases are protected".
            Pure presentational — no API calls. Sub-text uses
            text-label-md (12px) rather than 11px so it stays legible
            on VoiceOver/Narrator at 200% magnification and meets
            WCAG-AA contrast against surface-low without a separate
            fontweight bump. */}
        <div className="reveal-stagger stagger-pop grid grid-cols-3 gap-2 text-center" style={{ "--stagger-step": "100ms" }}>
          <div className="card p-3 flex flex-col items-center gap-1">
            <Icon name="lock" className="text-primary text-[20px]" />
            <span className="text-label-md font-semibold">{translate("Secure checkout")}</span>
            <span className="text-label-md text-on-surface-variant">{translate("256-bit SSL")}</span>
          </div>
          <div className="card p-3 flex flex-col items-center gap-1">
            <Icon name="assignment_return" className="text-primary text-[20px]" />
            <span className="text-label-md font-semibold">{translate("Easy returns")}</span>
            <span className="text-label-md text-on-surface-variant">{translate("15-day policy")}</span>
          </div>
          <div className="card p-3 flex flex-col items-center gap-1">
            <Icon name="verified" className="text-primary text-[20px]" />
            <span className="text-label-md font-semibold">{translate("Authentic")}</span>
            <span className="text-label-md text-on-surface-variant">{translate("Verified sellers")}</span>
          </div>
        </div>

        {err && <div className="text-error text-sm">{err}</div>}

        {/* Vendor mini-card. Amazon surfaces the seller under
            "Featured from our brands" / "Visit the [store] Store";
            Temu shows the shipper with a Verified chip. We don't
            have a follow/storefront screen yet, so this card
            renders as informational rather than actionable — just
            the business name + a Verified chip so the shopper sees
            who they're buying from. The link doesn't navigate
            anywhere; it’s a transparent "trust anchor" pattern that
            Amazon uses for its brand storefront widgets. */}
        {p.vendor && (
          <div className="reveal reveal-tilt card p-4 flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-primary-container/40 flex items-center justify-center">
              <Icon name="storefront" className="text-primary text-[24px]" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-sm">{p.vendor.businessName || translate("Yobou seller")}</div>
              <div className="text-label-md text-on-surface-variant flex items-center gap-1">
                <Icon name="verified" className="text-tertiary text-[14px]" /> {translate("Verified seller")} </div>
            </div>
            <Link
              to={`/categories`}
              className="text-label-md text-primary font-semibold whitespace-nowrap inline-flex items-center min-h-[44px] px-2 -my-2"
              aria-label={translate("Browse product categories")}
            > {translate("Browse categories →")} </Link>
          </div>
        )}

        {/* Shipping / Returns / Payment accordions. The single
            delivery card above already covers headline delivery
            cost; these <details> elements expand on demand for the
            edge-case questions. Amazon and Temu both keep these
            answers one tap away — not in a separate Help screen —
            because the abandonment cart rate is heavily influenced
            by what the shopper can learn at the moment of purchase.
            Pure HTML <details>/<summary> — no portal/aria-expanded
            state machinery needed. */}
        <div className="reveal reveal-wipe card divide-y divide-outline-variant/30">
          <details className="group p-4">
            <summary className="flex items-center justify-between cursor-pointer list-none min-h-[44px]">
              <span className="flex items-center gap-2 font-semibold text-sm">
                <Icon name="local_shipping" className="text-primary text-[18px]" /> {translate("Shipping")} </span>
              <Icon name="expand_more" className="text-on-surface-variant group-open:rotate-180 transition-transform" />
            </summary>
            <div className="mt-2 text-sm text-on-surface-variant space-y-1.5 pl-7">
                            <div>{translate("• Delivery fee to be confirmed")}</div>
              <div>{translate("• Tracking updated by SMS and in-app notifications")}</div>
            </div>
          </details>
          <details className="group p-4">
            <summary className="flex items-center justify-between cursor-pointer list-none min-h-[44px]">
              <span className="flex items-center gap-2 font-semibold text-sm">
                <Icon name="assignment_return" className="text-primary text-[18px]" /> {translate("Returns")} </span>
              <Icon name="expand_more" className="text-on-surface-variant group-open:rotate-180 transition-transform" />
            </summary>
            <div className="mt-2 text-sm text-on-surface-variant space-y-1.5 pl-7">
              <div>{translate("• Returns within 15 days of delivery")}</div>
              <div>{translate("• Items must be unworn/unused with original packaging")}</div>
              <div>{translate("• Refund processed within 5 business days of receipt")}</div>
              <div>{translate("• Start a return from Profile → Orders → Request return")}</div>
            </div>
          </details>
          <details className="group p-4">
            <summary className="flex items-center justify-between cursor-pointer list-none min-h-[44px]">
              <span className="flex items-center gap-2 font-semibold text-sm">
                <Icon name="credit_card" className="text-primary text-[18px]" /> {translate("Payment options")} </span>
              <Icon name="expand_more" className="text-on-surface-variant group-open:rotate-180 transition-transform" />
            </summary>
            <div className="mt-2 text-sm text-on-surface-variant space-y-1.5 pl-7">
              <div>{translate("• Cash on delivery — the only payment method available right now")}</div>
              <div>{translate("• Card, PayPal and mobile money are paused")}</div>
            </div>
          </details>
        </div>
      </div>
      </div>

      <div className="px-4 pt-4 lg:px-0 lg:pt-12">
        <div className="reveal reveal-fade-up"><RelatedProducts productId={p.id} onAdd={add} /></div>
      </div>

      {/* Sticky CTA. Layered with `z-40` so it sits ABOVE the bottom
          nav (which is `z-30` in MobileShell) — without this, the nav
          covers the CTA's hit area even though both are fixed to
          `bottom-0`, and the shopper's tap on Add-to-Cart lands on
          the Home/Categories tab underneath, feeling like the page
          "refreshes". Safe-area bottom padding is added inline so the
          CTA clears the iOS/Android gesture pill and the bottom nav
          never overlaps the buttons either. type="button" is set
          explicitly on both buttons because the HTML default of
          `type="submit"` will, in some Android WebView builds, submit
          the page even without an enclosing <form> — the symptom is
          identical from the user's POV ("nothing happened, page
          refreshed"). Forcing the type locks the click into our React
          handler which then calls add() / buy() and navigates to
          /cart or /checkout/shipping as expected. */}
      <div
        className="lg:hidden fixed bottom-0 inset-x-0 px-4 pt-3 glass border-t border-outline-variant/50 shadow-nav z-40"
        style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
      >
        <div className="max-w-screen-md mx-auto grid grid-cols-2 gap-3">
          {ctaButtons}
        </div>
      </div>
    </div>
  );
}

function humanizeCartError(code) {
  switch (code) {
    case 'UNAUTHENTICATED': return translate('Couldn\u2019t start a guest session \u2014 please try again in a moment.');
    case 'INSUFFICIENT_STOCK': return translate('Not enough stock for the requested quantity.');
    case 'PRODUCT_NOT_AVAILABLE': return translate('This product is no longer available.');
    case 'INVALID_VARIANT': return translate('That combination is no longer available.');
    default: return translate('Could not add to cart.');
  }
}
