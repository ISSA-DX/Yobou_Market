// PlacementSection — "Visibility in sections" on the product form
// (admin and partner). One place where every shopper section a product
// can feed is controlled, so editing a product updates all of them:
//
//   1. Category pages — the primary category/department (set above),
//      "Also show in" pins to other category / department pages, and the
//      Category spotlight checkbox.
//   2. Section checkboxes grouped as the shopper home is laid out
//      (Home / Best sellers / New arrivals / Recent deals, Deals of the
//      day / Flash deals, Search) — definitions in lib/placement.js.
//   3. Deal window (dealStartsAt / dealEndsAt) + home pin order
//      (homePinOrder). The promo price itself is the compare-at price
//      in the Pricing section above.
//   4. A live "Appears on" summary of everything the above adds up to.
//
// Partners see `reviewNote` (their changes go through admin approval).
// Kept identical in Internal_Web_Admin and Partner_Web_Vendor by copy.
import { useMemo, useState } from 'react';
import { useApi } from '../useApi';
import Icon from './Icon';
import { SURFACE_GROUPS, describePlacements, pinLabel, pinsFromProduct } from '../lib/placement';
import { t as translate, getLocale } from '../i18n/core';
import { statusLabel } from './StatusBadge';

const MAX_PINS = 10;
const NAVY = '#091F52';
const ORANGE = '#F58220';

/** ISO string -> value for <input type="datetime-local"> (local time). */
export function toLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** datetime-local value -> ISO string (or null when empty/invalid). */
export function fromLocalInput(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function SectionCheckbox({ id, label, helper, icon, checked, onChange }) {
  return (
    <label htmlFor={id} className="flex items-start gap-3 py-2.5 min-h-[44px] cursor-pointer">
      <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${checked ? 'text-white' : 'bg-surface-low text-on-surface-variant'}`}
        style={checked ? { backgroundColor: NAVY } : undefined}>
        <Icon name={icon} className="text-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-on-surface">{label}</span>
        <span className="block text-label-sm text-on-surface-variant mt-0.5">{helper}</span>
      </span>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="shrink-0 w-6 h-6 mt-1 cursor-pointer"
        style={{ accentColor: ORANGE }}
      />
    </label>
  );
}

export default function PlacementSection({ form, update, errors = {}, reviewNote }) {
  const { data, error: fetchErr } = useApi('/api/categories');
  const categories = useMemo(() => (data?.categories || []).filter((c) => c.isActive !== false && c.source !== 'live'), [data]);
  const pins = pinsFromProduct(form);

  const [pinCat, setPinCat] = useState('');
  const [pinSub, setPinSub] = useState('');
  const pinnable = categories.filter((c) => c.name !== form.category && !pins.some((p) => p.name === c.name));
  const pinCatRow = categories.find((c) => c.name === pinCat);
  const pinSubs = (pinCatRow?.subcategories || []).filter((s) => s.isActive !== false);

  function addPin() {
    if (!pinCat || pins.length >= MAX_PINS) return;
    update('extraCategories', [...pins, { name: pinCat, subcategory: pinSub || null }]);
    setPinCat('');
    setPinSub('');
  }

  function removePin(name) {
    update('extraCategories', pins.filter((p) => p.name !== name));
  }

  const summary = describePlacements({ ...form, extraCategories: pins });
  const hasDealPrice = form.compareAtPriceCents != null && Number(form.compareAtPriceCents) > Number(form.priceCents || 0);
  const dealWindowSet = Boolean(form.dealStartsAt || form.dealEndsAt);
  const dealExpired = form.dealEndsAt && new Date(form.dealEndsAt).getTime() < Date.now();
  const fmtWhen = (iso) => new Date(iso).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <section aria-labelledby="pf-placement" className="card border border-outline-variant/30 p-4 space-y-5 bg-surface-low/30">
      <div>
        <h3 id="pf-placement" className="font-bold text-base flex items-center gap-2">
          <Icon name="dashboard_customize" className="text-[20px]" /> {translate("Visibility in sections")}</h3>
        <p className="text-label-md text-on-surface-variant"> {translate("Tick every section this product must appear in. Saving the product updates all of them at once.")} {reviewNote ? ` ${reviewNote}` : ''}
        </p>
      </div>

      <div>
        <GroupTitle icon="category" title={translate("Category pages")} />
        <div className="rounded-xl border border-outline-variant/40 bg-white divide-y divide-outline-variant/30 px-3">
          <div className="flex items-start gap-3 py-2.5">
            <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-white" style={{ backgroundColor: NAVY }}>
              <Icon name="home_pin" className="text-[18px]" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-medium">{translate("Main page")}</div>
              <div className="text-label-sm text-on-surface-variant">
                {form.category
                  ? <><span className="font-semibold text-on-surface">{form.subcategory ? `${form.category} › ${form.subcategory}` : form.category}</span> {translate("— set by Category and Subcategory above.")}</>
                  : translate("Choose a category above.")}
              </div>
            </div>
          </div>

          <div className="py-2.5 space-y-2">
            <div className="flex items-start gap-3">
              <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-surface-low text-on-surface-variant">
                <Icon name="push_pin" className="text-[18px]" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">{translate("Also show in")}</div>
                <div className="text-label-sm text-on-surface-variant"> {translate("Pin this product to other category or department pages — e.g. a skillet under Home › Décor gifts. Up to")} {MAX_PINS}.
                </div>
              </div>
            </div>

            {pins.length > 0 && (
              <ul className="flex flex-wrap gap-1.5 pl-11" aria-label={translate("Pinned pages")}>
                {pins.map((pin) => (
                  <li key={pin.name}>
                    <span className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-full text-xs font-semibold text-white" style={{ backgroundColor: NAVY }}>
                      {pinLabel(pin)}
                      <button type="button" onClick={() => removePin(pin.name)} aria-label={translate('Remove {name}', { name: pinLabel(pin) })} className="w-8 h-8 min-w-[32px] min-h-[32px] rounded-full flex items-center justify-center hover:bg-white/20">
                        <Icon name="close" className="text-[14px]" />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {pins.length < MAX_PINS && (
              <div className="pl-11 grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select className="input min-h-[44px]" value={pinCat} onChange={(e) => { setPinCat(e.target.value); setPinSub(''); }} aria-label={translate("Category to pin to")}>
                  <option value="">{translate("Choose a category…")}</option>
                  {pinnable.map((c) => <option key={c.id || c.name} value={c.name}>{c.name}</option>)}
                </select>
                <select className="input min-h-[44px]" value={pinSub} onChange={(e) => setPinSub(e.target.value)} disabled={!pinCat || pinSubs.length === 0} aria-label={translate("Department to pin to")}>
                  <option value="">{pinCat && pinSubs.length === 0 ? translate("No departments") : translate("Whole category")}</option>
                  {pinSubs.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
                </select>
                <button type="button" className="btn-secondary sm:col-span-2 justify-self-start min-h-[44px]" onClick={addPin} disabled={!pinCat}>
                  <Icon name="push_pin" /> {pinCat ? translate('Pin to {name}', { name: pinSub ? `${pinCat} › ${pinSub}` : pinCat }) : translate("Pin")}
                </button>
              </div>
            )}
            {fetchErr && <div className="pl-11 text-error text-sm">{translate("Couldn’t load categories.")}</div>}
            {errors.extraCategories && <div role="alert" className="pl-11 text-error text-sm">{errors.extraCategories}</div>}
          </div>

          {SURFACE_GROUPS.find((g) => g.key === 'category').items.map((s) => (
            <SectionCheckbox key={s.key} id={`pf-${s.key}`} label={translate(s.label)} helper={translate(s.helper)} icon={s.icon} checked={Boolean(form[s.key])} onChange={(v) => update(s.key, v)} />
          ))}
        </div>
      </div>

      {SURFACE_GROUPS.filter((g) => g.key !== 'category').map((g) => (
        <div key={g.key}>
          <GroupTitle icon={g.icon} title={translate(g.title)} />
          <div className="rounded-xl border border-outline-variant/40 bg-white divide-y divide-outline-variant/30 px-3">
            {g.items.map((s) => (
              <SectionCheckbox key={s.key} id={`pf-${s.key}`} label={translate(s.label)} helper={translate(s.helper)} icon={s.icon} checked={Boolean(form[s.key])} onChange={(v) => update(s.key, v)} />
            ))}
          </div>
        </div>
      ))}

      <div>
        <GroupTitle icon="schedule" title={translate("Deal window & home order")} />
        <div className="rounded-xl border border-outline-variant/40 bg-white p-3 space-y-3">
          <p className="text-label-sm text-on-surface-variant">
            {translate("The promo price is the compare-at price in Pricing above. The window below limits when the deal sections (Deals of the day, Flash deals, Recent deals) show this product; after the end date it disappears from them automatically. Leave empty for no time limit.")}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="pf-dealStartsAt" className="text-label-md text-on-surface-variant">{translate("Deal starts")}</label>
              <input
                id="pf-dealStartsAt"
                type="datetime-local"
                className="input mt-1 min-h-[44px]"
                value={toLocalInput(form.dealStartsAt)}
                onChange={(e) => update('dealStartsAt', fromLocalInput(e.target.value))}
                aria-invalid={Boolean(errors.dealStartsAt) || undefined}
              />
              {errors.dealStartsAt && <div role="alert" className="text-error text-sm mt-1">{errors.dealStartsAt}</div>}
            </div>
            <div>
              <label htmlFor="pf-dealEndsAt" className="text-label-md text-on-surface-variant">{translate("Deal ends (countdown)")}</label>
              <input
                id="pf-dealEndsAt"
                type="datetime-local"
                className="input mt-1 min-h-[44px]"
                value={toLocalInput(form.dealEndsAt)}
                onChange={(e) => update('dealEndsAt', fromLocalInput(e.target.value))}
                aria-invalid={Boolean(errors.dealEndsAt) || undefined}
              />
              {errors.dealEndsAt && <div role="alert" className="text-error text-sm mt-1">{errors.dealEndsAt}</div>}
            </div>
            <div>
              <label htmlFor="pf-homePinOrder" className="text-label-md text-on-surface-variant">{translate("Home pin order")}</label>
              <input
                id="pf-homePinOrder"
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                className="input mt-1 min-h-[44px]"
                value={form.homePinOrder ?? ''}
                placeholder={translate("Automatic")}
                onChange={(e) => {
                  const raw = e.target.value;
                  update('homePinOrder', raw === '' ? null : Math.max(0, Math.trunc(Number(raw) || 0)));
                }}
                aria-invalid={Boolean(errors.homePinOrder) || undefined}
                aria-describedby="pf-homePinOrder-help"
              />
              <div id="pf-homePinOrder-help" className="text-label-sm text-on-surface-variant mt-1">
                {translate("Lower numbers are pinned earlier on the home page. Leave empty for automatic order.")}
              </div>
              {errors.homePinOrder && <div role="alert" className="text-error text-sm mt-1">{errors.homePinOrder}</div>}
            </div>
            {dealWindowSet && (
              <div className="flex items-end">
                <button type="button" className="btn-secondary min-h-[44px]" onClick={() => { update('dealStartsAt', null); update('dealEndsAt', null); }}>
                  <Icon name="event_busy" /> {translate("Clear deal window")}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-xl border p-3" style={{ backgroundColor: 'rgba(9,31,82,0.05)', borderColor: 'rgba(9,31,82,0.25)' }}>
        <div className="text-sm font-semibold flex items-center gap-1.5 mb-2">
          <Icon name="visibility" className="text-[18px]" /> {translate("Appears on")} </div>
        {summary.length === 0 ? (
          <p className="text-label-md text-on-surface-variant">{translate("Nowhere yet — choose a category above.")}</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {summary.map((s) => (
              <li key={s.text} className="inline-flex items-center gap-1 rounded-full bg-white border border-outline-variant/40 px-2.5 py-1 text-xs font-medium">
                <Icon name={s.icon} className="text-[14px] text-primary" /> {s.text}
              </li>
            ))}
          </ul>
        )}
        {(form.showOnDeals || form.showOnFlashDeals || form.showOnRecentDeals) && !hasDealPrice && (
          <p className="text-label-sm text-on-surface-variant mt-2">{translate("Deal sections are ticked, but they only show this product once you set a compare-at (promo) price above the current price in Pricing.")}</p>
        )}
        {dealWindowSet && (
          <p className="text-label-sm text-on-surface-variant mt-2">
            {translate("Deal window:")} {form.dealStartsAt ? fmtWhen(form.dealStartsAt) : translate("now")} → {form.dealEndsAt ? fmtWhen(form.dealEndsAt) : translate("no end date")}
            {dealExpired ? ` · ${translate("already ended — deal sections no longer show it.")}` : ''}
          </p>
        )}
        {form.homePinOrder != null && form.homePinOrder !== '' && (
          <p className="text-label-sm text-on-surface-variant mt-2">{translate("Pinned on the home page at position")} {form.homePinOrder}.</p>
        )}
        {form.status && form.status !== 'LIVE' && (
          <p className="text-label-sm text-on-surface-variant mt-2">{translate('Status is {status} — nothing shows until it is Live.', { status: statusLabel(form.status) })}</p>
        )}
      </div>
    </section>
  );
}

function GroupTitle({ icon, title }) {
  return (
    <div className="flex items-center gap-1.5 mb-1.5 text-label-md font-semibold text-on-surface-variant uppercase tracking-wide">
      <Icon name={icon} className="text-[16px]" /> {title}
    </div>
  );
}
