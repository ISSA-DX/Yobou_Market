// Search filters (category, brand, price, in stock). Shared by the phone
// bottom sheet (FilterSheet in Search.jsx — applied with its Apply
// button) and the laptop sidebar (SearchSidebar — applied as you tick;
// the price range applies with its Go button, `onApplyPrice`).
import Icon from '../../components/Icon';
import { t as translate } from '../../i18n/core';
import { categoryLabel } from '../../lib/categoryName';
import { formatPrice } from '../../lib/format';
import { colorToHex } from '../../lib/colorSwatch';
import {
  AUDIENCES, GENDERS, audienceLabel, genderLabel,
} from '../../lib/variant';

export default function FilterSections({ facets, draft, setDraft, onApplyPrice }) {
  const toggle = (key, v) => setDraft({
    ...draft,
    [key]: (draft[key] || []).includes(v)
      ? draft[key].filter((x) => x !== v)
      : [...(draft[key] || []), v],
  });

  return (
    <div className="space-y-6">
      {Array.isArray(facets.categories) && facets.categories.length > 0 && (
        <section>
          <h3 className="text-title-md font-bold mb-2">{translate("Category")}</h3>
          <ul className="space-y-1.5">
            {facets.categories.map((c) => (
              <li key={c.name}>
                <label className="flex items-center gap-3 py-1.5 min-h-[44px] cursor-pointer">
                  <input type="checkbox" checked={draft.category.includes(c.name)} onChange={() => toggle('category', c.name)} className="w-5 h-5 accent-primary" />
                  <span className="flex-1">{categoryLabel(c.name)}</span>
                  <span className="text-label-md text-on-surface-variant tabular-nums">{c.count}</span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Clothes demographics — single-select (the API takes one
          audience / one gender); tapping the active chip clears it. */}
      <section>
        <h3 className="text-title-md font-bold mb-2">{translate("Audience")}</h3>
        <div className="flex flex-wrap gap-2">
          {AUDIENCES.map((a) => (
            <button
              key={a}
              type="button"
              aria-pressed={draft.audience === a}
              onClick={() => setDraft({ ...draft, audience: draft.audience === a ? '' : a })}
              className={`min-h-[44px] px-3 rounded-full border text-sm font-medium transition ${
                draft.audience === a
                  ? 'border-primary bg-primary text-white'
                  : 'border-outline-variant/40 bg-white text-on-surface'
              }`}
            >
              {audienceLabel(a, translate)}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h3 className="text-title-md font-bold mb-2">{translate("Gender")}</h3>
        <div className="flex flex-wrap gap-2">
          {GENDERS.map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={draft.gender === g}
              onClick={() => setDraft({ ...draft, gender: draft.gender === g ? '' : g })}
              className={`min-h-[44px] px-3 rounded-full border text-sm font-medium transition ${
                draft.gender === g
                  ? 'border-primary bg-primary text-white'
                  : 'border-outline-variant/40 bg-white text-on-surface'
              }`}
            >
              {genderLabel(g, translate)}
            </button>
          ))}
        </div>
      </section>

      {Array.isArray(facets.colors) && facets.colors.length > 0 && (
        <section>
          <h3 className="text-title-md font-bold mb-2">{translate("Color")}</h3>
          <ul className="space-y-1.5">
            {facets.colors.map((c) => (
              <li key={c.name}>
                <label className="flex items-center gap-3 py-1.5 min-h-[44px] cursor-pointer">
                  <input type="checkbox" checked={(draft.color || []).includes(c.name)} onChange={() => toggle('color', c.name)} className="w-5 h-5 accent-primary" />
                  <span
                    className="w-5 h-5 rounded-full border border-outline-variant/50 shrink-0"
                    style={{ background: colorToHex(c.name) }}
                    aria-hidden="true"
                  />
                  <span className="flex-1">{c.name}</span>
                  {typeof c.count === 'number' && (
                    <span className="text-label-md text-on-surface-variant tabular-nums">{c.count}</span>
                  )}
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}

      {Array.isArray(facets.vendors) && facets.vendors.length > 0 && (
        <section>
          <h3 className="text-title-md font-bold mb-2">{translate("Brand")}</h3>
          <ul className="space-y-1.5">
            {facets.vendors.map((v) => (
              <li key={v.id}>
                <label className="flex items-center gap-3 py-1.5 min-h-[44px] cursor-pointer">
                  <input type="checkbox" checked={draft.vendor.includes(v.id)} onChange={() => toggle('vendor', v.id)} className="w-5 h-5 accent-primary" />
                  <span className="flex-1">{v.name}</span>
                  <span className="text-label-md text-on-surface-variant tabular-nums">{v.count}</span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Price inputs are whole FCFA, matching the stored priceCents
          amounts (FCFA integers — see lib/currency.js). No $ prefix. */}
      <section>
        <h3 className="text-title-md font-bold mb-2">{translate("Price")}</h3>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => { e.preventDefault(); onApplyPrice?.(); }}
        >
          <PriceInput placeholder={translate("Min")} label={translate("Minimum price (FCFA)")} value={draft.minPrice} onChange={(v) => setDraft({ ...draft, minPrice: v })} />
          <span className="text-on-surface-variant">–</span>
          <PriceInput placeholder={translate("Max")} label={translate("Maximum price (FCFA)")} value={draft.maxPrice} onChange={(v) => setDraft({ ...draft, maxPrice: v })} />
          {onApplyPrice && (
            <button type="submit" className="h-11 px-3 rounded-lg bg-primary text-white text-sm font-semibold shrink-0" aria-label={translate("Apply price range")}>{translate("Go")}</button>
          )}
        </form>
        {facets.priceRange && facets.priceRange.min != null && facets.priceRange.max != null && (
          <p className="text-label-md text-on-surface-variant mt-2"> {translate("In this shop:")} {formatPrice(facets.priceRange.min, 'XOF')}–{formatPrice(facets.priceRange.max, 'XOF')}
          </p>
        )}
      </section>

      <section>
        <div className="flex items-center justify-between cursor-pointer gap-3 min-h-[44px]">
          <span className="text-title-md font-bold flex-1">{translate("In stock only")}</span>
          <button
            type="button"
            role="switch"
            aria-checked={draft.inStock}
            aria-label={translate("In stock only")}
            onClick={() => setDraft({ ...draft, inStock: !draft.inStock })}
            className="relative w-11 h-11 flex items-center justify-center flex-none"
          >
            <span className={`relative block w-11 h-6 rounded-full transition-colors ${draft.inStock ? 'bg-primary' : 'bg-outline-variant'}`}>
              <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${draft.inStock ? 'translate-x-5' : ''}`} />
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}

function PriceInput({ placeholder, label, value, onChange }) {
  return (
    <div className="flex-1 relative min-w-0">
      <input
        type="number"
        inputMode="numeric"
        min="0"
        step="1"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="input pr-14 w-full min-h-[44px]"
        aria-label={label}
      />
      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-label-md text-on-surface-variant pointer-events-none">FCFA</span>
    </div>
  );
}

// Laptop filter column beside the results (hidden on phones, which use
// the bottom sheet).
export function SearchSidebar({ facets, draft, activeFilterCount, onChange, onApplyPrice, onClear }) {
  if (!facets) return null;
  return (
    <aside aria-label={translate("Filters")} className="hidden lg:block sticky top-[148px] max-h-[calc(100vh-170px)] overflow-y-auto card p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-title-lg font-bold flex items-center gap-2"><Icon name="tune" className="text-[22px]" /> {translate("Filters")}</h2>
        {activeFilterCount > 0 && (
          <button type="button" onClick={onClear} className="text-sm text-primary font-semibold min-h-[44px] px-2 -my-2 inline-flex items-center">{translate("Clear all")}</button>
        )}
      </div>
      <FilterSections facets={facets} draft={draft} setDraft={onChange} onApplyPrice={onApplyPrice} />
    </aside>
  );
}
