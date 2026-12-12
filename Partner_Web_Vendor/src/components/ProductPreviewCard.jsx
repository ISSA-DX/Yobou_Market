// Vendor-aware preview card — same data shape as the admin preview
// but the brand pill shows the vendor's business name (instead of
// "Yobou Direct") and the brand banner/logo is rendered at the top
// when set.
//
// Reuses productImage so the same image-render fix applies here.
import Icon from './Icon';
import { productImage } from '../lib/productImage';
import { colorToHex } from '../lib/colorSwatch';
import { useStore } from '../store';
import { t as translate } from '../i18n/core';
import { categoryLabel } from '../lib/categoryName';
import { statusLabel } from './StatusBadge';
import { formatPrice } from '../lib/format';

const FALLBACK = `${import.meta.env.BASE_URL || '/'}seed-images/placeholder.svg`;

export default function ProductPreviewCard({ form }) {
  const user = useStore((s) => s.user);
  const vendorName = user?.vendor?.businessName || user?.name || translate('Your store');

  const fake = {
    imageUrls: form.imageUrls || [],
    category: form.category,
  };
  const img = productImage(fake);
  const price = form.priceCents > 0 ? formatPrice(form.priceCents, 'XOF') : '—';
  const compareAt = (typeof form.compareAtPriceCents === 'number' && form.compareAtPriceCents > (form.priceCents || 0))
    ? form.compareAtPriceCents
    : null;
  const discount = compareAt ? Math.round(((compareAt - form.priceCents) / compareAt) * 100) : 0;
  const variantCount = Array.isArray(form.variants) ? form.variants.length : 0;
  const status = form.status || 'LIVE';

  return (
    <div className="card overflow-hidden" aria-label={translate("Live product preview")}>
      <div className="aspect-square bg-surface-low overflow-hidden">
        <img
          src={img}
          alt=""
          className="w-full h-full object-cover"
          onError={(e) => { e.currentTarget.src = FALLBACK; }}
        />
      </div>
      <div className="p-3 space-y-1">
        <div className="font-semibold line-clamp-2 min-h-[2.5rem]">
          {form.name?.trim() || <span className="text-on-surface-variant italic">{translate("Product name")}</span>}
        </div>
        <div className="text-label-md text-on-surface-variant line-clamp-1">
          {form.category?.trim() ? categoryLabel(form.category.trim()) : <span className="italic">{translate("Category")}</span>}{form.subcategory ? ` › ${categoryLabel(form.subcategory)}` : ''}
        </div>
        <div className="flex items-center justify-between pt-1 gap-2">
          <div className="font-bold text-base flex items-baseline gap-2">
            <span>{price}</span>
            {compareAt && (
              <span className="text-xs line-through text-on-surface-variant">
                {formatPrice(compareAt, 'XOF')}
              </span>
            )}
          </div>
          {form.stock > 0 ? (
            <span className="chip bg-tertiary-container/20 text-tertiary">
              <Icon name="check_circle" className="text-[14px]" /> {translate("In stock")} </span>
          ) : (
            <span className="chip bg-error/10 text-error">
              <Icon name="remove_circle" className="text-[14px]" /> {translate("Out")} </span>
          )}
        </div>
        {compareAt && (
          <div className="text-label-sm text-primary font-medium">{translate('Save {percent}%', { percent: discount })}</div>
        )}
        {variantCount > 0 && (
          <div className="text-label-sm text-on-surface-variant">{translate('{count} variant option(s)', { count: variantCount })}</div>
        )}
        <div className="text-label-sm text-on-surface-variant pt-1 flex items-center justify-between gap-2">
          <span className="truncate">{vendorName}</span>
          <span className={`chip ${status === 'LIVE' ? 'bg-tertiary-container/20 text-tertiary' : status === 'DRAFT' ? 'bg-secondary/20 text-secondary' : 'bg-error/10 text-error'}`}>
            {statusLabel(status)}
          </span>
        </div>
      </div>
    </div>
  );
}