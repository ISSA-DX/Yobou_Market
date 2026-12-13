import { useEffect, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { api } from '../../api';
import { useStore } from '../../store';
import Icon from '../../components/Icon';
import { useApi, RetryError } from '../../useApi.jsx';
import { productImage } from '../../lib/productImage';
import { formatPrice, DEFAULT_CURRENCY } from '../../lib/format';
import {
  hasVariants, isFabric, isReadyMade, minVariantPriceCents, availableVariantStock,
} from '../../lib/variant';
import { t as translate } from '../../i18n/core';

export default function CheckoutSuccess() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const refreshCart = useStore((s) => s.refreshCartCount);
  const currency = useStore((s) => s.user?.currency || DEFAULT_CURRENCY);
  const { data, error, loading, refetch } = useApi(`/api/orders/${orderId}`);
  const { data: recData } = useApi('/api/products?limit=6');
  const order = data?.order;
  const recommended = (Array.isArray(recData?.products) ? recData.products : []).filter((p) => p?.id).slice(0, 6);
  const pendingMobileMoney = order?.paymentMethod === 'MOBILE_MONEY' && order?.status === 'PLACED';
  const isPaid = order?.status === 'PAID' || pendingMobileMoney;

  const ringClass = 'absolute inset-0 rounded-full ' + (pendingMobileMoney ? 'bg-primary/20' : 'bg-tertiary-container/20') + ' animate-ping';
  const middleRingClass = 'absolute inset-2 rounded-full ' + (pendingMobileMoney ? 'bg-primary/30' : 'bg-tertiary-container/30') + ' flex items-center justify-center';
  const innerClass = 'w-20 h-20 rounded-full ' + (pendingMobileMoney ? 'bg-primary' : 'bg-tertiary') + ' flex items-center justify-center shadow-float';
  const statusChipClass = 'chip border-0 ' + (pendingMobileMoney ? 'bg-primary/10 text-primary' : 'bg-tertiary-container/20 text-tertiary');

  useEffect(() => { refreshCart(); }, [refreshCart]);

  if (error && !data) {
    return <RetryError message={translate("Couldn't load your order.")} onRetry={refetch} />;
  }
  if (!order) return <div className="p-8 text-center text-on-surface-variant">{translate("Loading your order…")}</div>;

  return (
    <div className="pt-6 text-center">
      <header className="flex items-center justify-between mb-8">
        <button type="button" onClick={() => navigate('/home')} className="w-11 h-11 -ml-2 flex items-center justify-center shrink-0" aria-label={translate("Close")}><Icon name="close" className="text-[24px]" /></button>
        <img src="/yobou-logo-express-horizontal-800.png" alt="Yobou Express" className="h-10 w-auto max-w-[140px] object-contain rounded-lg bg-white px-1.5 py-1 shadow-pop" />
        <span className="w-10" />
      </header>

      {/* Animated check */}
      <div className="relative mx-auto w-32 h-32">
        <div className={ringClass} />
        <div className={middleRingClass}>
          <div className={innerClass}>
            <Icon name={pendingMobileMoney ? 'phone_iphone' : 'check'} className="text-white text-[44px]" fill />
          </div>
        </div>
      </div>

      <h1 className="mt-8 text-headline-lg font-bold">{pendingMobileMoney ? translate("Approve payment on your phone") : translate("Thank you!")}</h1>
      <p className="mt-2 text-on-surface-variant">
        {pendingMobileMoney
          ? translate("Your order is placed. Check your mobile phone and approve the M-Pesa / MoMo prompt to complete payment.")
          : translate("Your order has been placed successfully.")}
      </p>

      <div className="reveal-stagger stagger-zoom mt-6 grid grid-cols-2 gap-3 text-left" style={{ "--stagger-step": "120ms" }}>
        <div className="card p-4">
          <div className="text-label-md text-on-surface-variant">{translate("Order ID")}</div>
          <div className="font-bold mt-1">#{(order.id || '').slice(-8).toUpperCase()}</div>
        </div>
        <div className="card p-4">
          <div className="text-label-md text-on-surface-variant">{translate("Payment")}</div>
          <div className="font-bold mt-1">{order.paymentMethod === 'COD' ? translate("Cash on delivery") : translate("Delivery fee to be confirmed")}</div>
        </div>
      </div>

      <div className="mt-4 card p-4 text-left">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-label-md text-on-surface-variant">{order.status === 'PAID' ? translate("Total paid") : translate("Total to pay")}</div>
            <div className="text-headline-md font-bold">{formatPrice(order.totalCents, currency)}</div>
          </div>
          <div className={statusChipClass}>
            <Icon name={pendingMobileMoney ? 'phone_iphone' : 'verified'} className="text-[14px]" /> {pendingMobileMoney ? translate("Awaiting payment") : translate("Confirmed")}
          </div>
        </div>
        {order.address?.recipientName && (
          <div className="mt-3 pt-3 border-t border-outline-variant/20">
            <div className="text-label-md text-on-surface-variant">{translate("Shipping to")}</div>
            <div className="font-semibold text-sm mt-0.5">{order.address.recipientName}</div>
            <div className="text-label-md text-on-surface-variant">{order.address.line1}, {order.address.city}</div>
          </div>
        )}
      </div>

      <div className="reveal-stagger stagger-up mt-6 space-y-3">
        <Link to={`/orders/${order.id}/track`} className="btn-primary w-full py-3">
          <Icon name="local_shipping" /> {translate("Track Order")} </Link>
        <Link to="/home" className="btn-secondary w-full py-3">{translate("Continue Shopping")}</Link>
      </div>

      {recommended.length > 0 && (
        <div className="mt-10 text-left">
          <h3 className="font-bold mb-4 flex items-center gap-2">
            <Icon name="recommend" className="text-[20px] text-primary" /> {translate("You might also like")} </h3>
          <div className="reveal-stagger stagger-left flex gap-4 overflow-x-auto no-scrollbar -mx-4 px-4 pb-2">
            {recommended.map((p) => (
              <RecommendedCard key={p.id} product={p} currency={currency} refreshCart={refreshCart} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function RecommendedCard({ product, currency, refreshCart }) {
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  // Defensive: a recommended product from /api/products can lack
  // .stock on the wire (legacy seed data, mid-migration catalog).
  // Without the guard this throws a TypeError that, before the
  // route-level ErrorBoundary was added, blanked the entire
  // /checkout/success/:orderId page right after the shopper
  // completed payment. Treat missing stock as 0 = out-of-stock so
  // the "Add to Cart" CTA correctly disables.
  const cardStock = hasVariants(product)
    ? availableVariantStock(product)
    : (typeof product?.stock === 'number' ? product.stock : 0);
  const outOfStock = cardStock === 0;
  const needsOptions = hasVariants(product) || isFabric(product) || isReadyMade(product);
  const fromPriceCents = minVariantPriceCents(product);
  const rating = 4.0;

  async function addToCart(e) {
    e.preventDefault();
    e.stopPropagation();
    if (outOfStock || adding) return;
    if (needsOptions) {
      navigate(`/product/${product.id}`);
      return;
    }
    if (added) {
      navigate('/cart');
      return;
    }
    setAdding(true);
    try {
      await api('/api/cart', {
        method: 'POST',
        body: { productId: product.id, quantity: 1 },
      });
      await refreshCart();
      setAdded(true);
      setTimeout(() => setAdded(false), 3000);
    } catch {
      // silently fail; user can retry from product page
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="min-w-[168px] sm:min-w-[188px] card p-2.5 flex flex-col overflow-hidden hover:shadow-float transition">
      <Link to={`/product/${product.id}`} className="block">
        <div className="relative w-full aspect-square rounded-lg overflow-hidden bg-surface-low">
          <img
            src={productImage(product)}
            alt={product.name}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
          />
        </div>
        <div className="mt-2.5 px-0.5 text-left">
          <div className="text-sm font-semibold text-on-surface line-clamp-2 leading-snug min-h-[2.5rem]">
            {product.name}
          </div>
          <div className="mt-1 flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((s) => (
              <Icon
                key={s}
                name="star"
                className={`text-[14px] ${s <= Math.round(rating) ? 'text-secondary' : 'text-surface-high'}`}
                fill={s <= Math.round(rating)}
              />
            ))}
            <span className="text-label-md text-on-surface-variant">(12)</span>
          </div>
              <div className="mt-1 text-label-md text-primary font-bold">
            {fromPriceCents !== null && <span className="text-on-surface-variant font-medium">{translate("From")} </span>}
            {formatPrice(fromPriceCents ?? product.priceCents, currency)}
            {isFabric(product) && <span className="text-on-surface-variant font-medium"> {translate("per metre / unit")}</span>}
          </div>
        </div>
      </Link>

      <button
        onClick={addToCart}
        disabled={adding || outOfStock}
        className={`mt-auto w-full py-2 px-3 min-h-[44px] rounded-full text-xs font-semibold border-2 transition flex items-center justify-center ${
          added
            ? 'bg-green-50 border-green-500 text-green-700 hover:bg-green-100'
            : outOfStock
            ? 'bg-surface-low border-outline-variant/40 text-on-surface-variant cursor-not-allowed'
            : 'bg-white border-primary text-primary hover:bg-primary hover:text-white active:scale-[0.98]'
        }`}
      >
        {adding ? (
          <span className="inline-flex items-center gap-1.5 -ml-3">
            <Icon name="progress_activity" className="text-[16px] animate-spin" /> {translate("Adding…")} </span>
        ) : added ? (
          <span className="inline-flex items-center gap-1.5 -ml-3">
            <Icon name="shopping_cart" className="text-[16px]" /> {translate("Go to Cart")} </span>
        ) : outOfStock ? (
          translate("Out of stock")
        ) : needsOptions ? (
          <span className="inline-flex items-center gap-1.5 -ml-3">
            <Icon name="tune" className="text-[16px]" /> {translate("Choose options")} </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 -ml-3">
            <Icon name="add_shopping_cart" className="text-[16px]" /> {translate("Add to Cart")} </span>
        )}
      </button>
    </div>
  );
}
