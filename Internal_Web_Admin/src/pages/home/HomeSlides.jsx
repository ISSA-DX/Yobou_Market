// HomeSlides — "Slides marketing" manager inside "Accueil & sections".
//
// The admin adds their own home marketing slides here (product in use,
// deal, new arrivals, local shops, category spotlight, trust/COD,
// seller recruitment, seasonal): list with drag + arrow reorder,
// enable/disable, add/edit/delete, image upload with 16:10 crop
// guidance, FR/EN title/body/CTA, CTA target picker, schedule window,
// display duration and a live 390px shopper preview (FR/EN toggle).
//
// API: GET/POST/PATCH/DELETE /api/admin/home-slides,
//      POST /api/admin/home-slides/reorder { ids }
// Image upload reuses the existing admin/partner pipeline
// (POST /api/products/upload, same as ImageField); a pasted image URL
// works too. No fake success: banners only appear after the server
// confirms, and a missing/failing API shows an error state while the
// local edit is kept.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, apiForm } from '../../api';
import Icon from '../../components/Icon';
import { assetUrl } from '../../components/ImageField';
import { toLocalInput, fromLocalInput } from '../../components/PlacementSection';
import { t as translate, getLanguage, getLocale } from '../../i18n/core';

const NAVY = '#091F52';
const ORANGE = '#F58220';

const SLIDE_TYPES = [
  'lifestyle', 'deal', 'new_arrivals', 'local_shops',
  'category_spotlight', 'trust_cod', 'seller_recruitment', 'seasonal',
];
const TYPE_ICONS = {
  lifestyle: 'photo_camera',
  deal: 'bolt',
  new_arrivals: 'new_releases',
  local_shops: 'storefront',
  category_spotlight: 'category',
  trust_cod: 'payments',
  seller_recruitment: 'person_add',
  seasonal: 'event',
};
const LINK_TYPES = ['category', 'product', 'deal', 'shop', 'page'];
// Shopper route shapes (APP_shopper_and_buyer): /categories/:slug,
// /product/:id, /stores/:id. Deals have no dedicated route (they are a
// section of /home). The server derives the slide `to` from
// linkType+linkId; deriveTo mirrors it for the preview only. For
// linkType=page, linkId itself is the in-app path.
const PAGE_PRESETS = ['/categories', '/search', '/help', '/wishlist', '/home'];

function typeLabel(type) {
  switch (type) {
    case 'lifestyle': return translate("Product in use (lifestyle)");
    case 'deal': return translate("Deal of the day");
    case 'new_arrivals': return translate("New arrivals");
    case 'local_shops': return translate("Local / trusted shops");
    case 'category_spotlight': return translate("Category spotlight");
    case 'trust_cod': return translate("Trust / cash on delivery");
    case 'seller_recruitment': return translate("Seller recruitment");
    case 'seasonal': return translate("Seasonal");
    default: return type || '';
  }
}

function linkTypeLabel(linkType) {
  switch (linkType) {
    case 'category': return translate("Category");
    case 'product': return translate("Product");
    case 'deal': return translate("Deal");
    case 'shop': return translate("Shop");
    case 'page': return translate("Page (path)");
    default: return translate("No link");
  }
}

const errText = (e, fallback) => e?.data?.message || e?.data?.error || e?.message || fallback;
const asList = (data, ...keys) => {
  if (Array.isArray(data)) return data;
  for (const k of keys) if (Array.isArray(data?.[k])) return data[k];
  return [];
};
const slideActive = (s) => s.isActive !== false && s.enabled !== false;

function slideStatus(s) {
  const now = Date.now();
  if (!slideActive(s)) return { label: translate("Off"), cls: 'bg-surface-high text-on-surface-variant' };
  if (s.endsAt && new Date(s.endsAt).getTime() < now) return { label: translate("Expired"), cls: 'bg-error/10 text-error' };
  if (s.startsAt && new Date(s.startsAt).getTime() > now) return { label: translate("Scheduled"), cls: 'bg-secondary/20 text-on-surface' };
  return { label: translate("Live"), cls: 'bg-tertiary-container/20 text-tertiary' };
}

function deriveTo(linkType, linkId) {
  if (!linkId) return null;
  switch (linkType) {
    case 'category': return `/categories/${linkId}`;
    case 'product': return `/product/${linkId}`;
    case 'shop': return `/stores/${linkId}`;
    case 'page': return linkId;
    case 'deal': return '/home';
    default: return null;
  }
}

const blankSlide = (sortOrder) => ({
  id: null,
  type: 'lifestyle',
  imageUrl: '',
  titleFr: '', titleEn: '',
  bodyFr: '', bodyEn: '',
  ctaFr: '', ctaEn: '',
  linkType: '',
  linkId: '',
  startsAt: null,
  endsAt: null,
  durationSec: 4,
  sortOrder,
  isActive: true,
});

function Toggle({ checked, onChange, label, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="shrink-0 w-11 h-11 flex items-center justify-center disabled:opacity-40"
    >
      <span className="w-11 h-6 rounded-full relative transition-colors" style={{ backgroundColor: checked ? ORANGE : '#cbd5e1' }}>
        <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  );
}

function MoveButtons({ onUp, onDown, upDisabled, downDisabled, name }) {
  const cls = 'w-11 h-11 rounded-lg border border-outline-variant/50 bg-white flex items-center justify-center disabled:opacity-30 hover:bg-surface-low';
  return (
    <span className="flex sm:flex-col gap-1 shrink-0">
      <button type="button" className={cls} onClick={onUp} disabled={upDisabled} aria-label={`${translate("Move up")} — ${name}`}>
        <Icon name="arrow_upward" className="text-[20px]" />
      </button>
      <button type="button" className={cls} onClick={onDown} disabled={downDisabled} aria-label={`${translate("Move down")} — ${name}`}>
        <Icon name="arrow_downward" className="text-[20px]" />
      </button>
    </span>
  );
}

function Field({ label, value, onChange, type = 'text', min, max, placeholder, hint, maxLength }) {
  const id = useRef(`hslide-${Math.random().toString(36).slice(2, 9)}`).current;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="text-label-md text-on-surface-variant">{label}</label>
      <input id={id} type={type} min={min} max={max} maxLength={maxLength} className="input mt-1 min-h-[44px] w-full"
        value={value ?? ''} placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)} />
      {hint && <p className="text-label-sm text-on-surface-variant mt-1">{hint}</p>}
    </div>
  );
}

function TextArea({ label, value, onChange, placeholder, maxLength }) {
  const id = useRef(`hslide-${Math.random().toString(36).slice(2, 9)}`).current;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="text-label-md text-on-surface-variant">{label}</label>
      <textarea id={id} rows={2} maxLength={maxLength} className="input mt-1 min-h-[44px] w-full"
        value={value ?? ''} placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export default function HomeSlides({ categories = [], deals = [], onChanged }) {
  const [slides, setSlides] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [banner, setBanner] = useState(null); // { kind: 'ok'|'err', text }
  const [busyKey, setBusyKey] = useState('');
  const [dragId, setDragId] = useState(null);
  const [form, setForm] = useState(null); // editing/creating slide draft
  const [previewLang, setPreviewLang] = useState(getLanguage() === 'en' ? 'en' : 'fr');
  const lang = getLanguage();

  const load = useCallback(async () => {
    setLoadErr('');
    try {
      const data = await api('/api/admin/home-slides');
      const list = asList(data, 'slides', 'homeSlides')
        .slice().sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      setSlides(list);
    } catch (e) {
      setSlides([]);
      setLoadErr(errText(e, translate("Could not load the home slides.")));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const ok = (text) => setBanner({ kind: 'ok', text });
  const fail = (e, fallback) => setBanner({ kind: 'err', text: errText(e, fallback) });
  const changed = () => { if (onChanged) onChanged(); };
  const slideTitle = (s) => (lang === 'fr' ? s.titleFr : s.titleEn) || s.titleFr || s.titleEn || typeLabel(s.type);

  async function toggleSlide(s, isActive) {
    setBusyKey(`slide-${s.id}`);
    try {
      await api(`/api/admin/home-slides/${s.id}`, { method: 'PATCH', body: { isActive } });
      setSlides((list) => list.map((x) => (x.id === s.id ? { ...x, isActive } : x)));
      ok(isActive ? translate("Slide enabled — shoppers see it in the home carousel.") : translate("Slide disabled — it no longer shows on the home page."));
      changed();
    } catch (e) {
      fail(e, translate("Could not change the slide. Nothing was changed on the server."));
    } finally { setBusyKey(''); }
  }

  async function reorderSlides(next) {
    const previous = slides;
    setSlides(next);
    setBusyKey('slides-reorder');
    try {
      await api('/api/admin/home-slides/reorder', { method: 'POST', body: { ids: next.map((s) => s.id) } });
      ok(translate("Slide order saved."));
      changed();
    } catch (e) {
      setSlides(previous);
      fail(e, translate("Could not save the new order — the previous order was restored."));
    } finally { setBusyKey(''); }
  }

  function moveSlide(index, dir) {
    const next = [...slides];
    const j = index + dir;
    if (j < 0 || j >= next.length) return;
    [next[index], next[j]] = [next[j], next[index]];
    reorderSlides(next);
  }

  function dropSlide(targetId) {
    if (!dragId || dragId === targetId) return;
    const from = slides.findIndex((s) => s.id === dragId);
    const to = slides.findIndex((s) => s.id === targetId);
    if (from < 0 || to < 0) return;
    const next = [...slides];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setDragId(null);
    reorderSlides(next);
  }

  function editSlide(s) {
    setForm({
      id: s.id,
      type: SLIDE_TYPES.includes(s.type) ? s.type : 'lifestyle',
      imageUrl: s.imageUrl || '',
      titleFr: s.titleFr || '', titleEn: s.titleEn || '',
      bodyFr: s.bodyFr || '', bodyEn: s.bodyEn || '',
      ctaFr: s.ctaFr || '', ctaEn: s.ctaEn || '',
      linkType: LINK_TYPES.includes(s.linkType) ? s.linkType : '',
      // linkId is the target id, or the in-app path for linkType=page.
      linkId: s.linkId || (s.linkType === 'page' ? (s.to || '') : ''),
      startsAt: s.startsAt || null,
      endsAt: s.endsAt || null,
      durationSec: s.durationSec ?? 4,
      sortOrder: s.sortOrder ?? 0,
      isActive: slideActive(s),
    });
    setBanner(null);
  }

  async function saveSlide() {
    const f = form;
    const pair = (fr, en, label) => {
      if (!fr.trim() && !en.trim()) return null;
      if (!fr.trim() || !en.trim()) return label;
      return null;
    };
    if (!f.titleFr.trim() || !f.titleEn.trim()) {
      setBanner({ kind: 'err', text: translate("Give the slide a title in French and in English — both are required.") });
      return;
    }
    const incomplete = pair(f.bodyFr, f.bodyEn, translate("Slide text"))
      || pair(f.ctaFr, f.ctaEn, translate("Button label"));
    if (incomplete) {
      setBanner({ kind: 'err', text: `${incomplete}: ${translate("fill in both French and English, or leave both empty.")}` });
      return;
    }
    if (f.startsAt && f.endsAt && new Date(f.endsAt).getTime() <= new Date(f.startsAt).getTime()) {
      setBanner({ kind: 'err', text: translate("Slide end must be after the slide start.") });
      return;
    }
    const durationSec = Math.trunc(Number(f.durationSec));
    if (!Number.isFinite(durationSec) || durationSec < 2 || durationSec > 15) {
      setBanner({ kind: 'err', text: translate("Display duration must be between 2 and 15 seconds.") });
      return;
    }
    const linkId = String(f.linkId || '').trim();
    if (f.linkType && !linkId) {
      setBanner({ kind: 'err', text: translate("Choose the button target, or set the link type to “No link”.") });
      return;
    }
    if (f.linkType === 'page' && !linkId.startsWith('/')) {
      setBanner({ kind: 'err', text: translate("Page path must start with / — for example /categories.") });
      return;
    }
    const body = {
      type: f.type,
      imageUrl: f.imageUrl.trim() || null,
      titleFr: f.titleFr.trim(),
      titleEn: f.titleEn.trim(),
      bodyFr: f.bodyFr.trim() || null,
      bodyEn: f.bodyEn.trim() || null,
      ctaFr: f.ctaFr.trim() || null,
      ctaEn: f.ctaEn.trim() || null,
      linkType: f.linkType || null,
      linkId: f.linkType ? linkId : null,
      durationSec,
      sortOrder: f.sortOrder ?? slides.length,
      isActive: Boolean(f.isActive),
      startsAt: f.startsAt || null,
      endsAt: f.endsAt || null,
    };
    setBusyKey('slide-save');
    try {
      const res = f.id
        ? await api(`/api/admin/home-slides/${f.id}`, { method: 'PATCH', body })
        : await api('/api/admin/home-slides', { method: 'POST', body });
      const saved = res?.slide || res?.homeSlide || res;
      if (saved?.id) {
        setSlides((list) => {
          const base = list || [];
          const next = f.id ? base.map((x) => (x.id === f.id ? { ...x, ...saved } : x)) : [...base, saved];
          return next.slice().sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        });
      } else {
        await load();
      }
      setForm(null);
      ok(f.id ? translate("Slide saved. Shoppers see it on their next refresh.") : translate("Slide added to the home carousel."));
      changed();
    } catch (e) {
      fail(e, translate("Could not save the slide. Your edits are kept — try again."));
    } finally { setBusyKey(''); }
  }

  async function deleteSlide(s) {
    if (!window.confirm(`${translate("Delete the slide")} “${slideTitle(s)}”?`)) return;
    setBusyKey(`slide-${s.id}`);
    try {
      await api(`/api/admin/home-slides/${s.id}`, { method: 'DELETE' });
      setSlides((list) => list.filter((x) => x.id !== s.id));
      if (form?.id === s.id) setForm(null);
      ok(translate("Slide deleted."));
      changed();
    } catch (e) {
      fail(e, translate("Could not delete the slide."));
    } finally { setBusyKey(''); }
  }

  const previewSlide = form || (slides || []).find(slideActive) || (slides || [])[0] || null;
  const previewIndex = previewSlide?.id ? Math.max(0, (slides || []).findIndex((s) => s.id === previewSlide.id)) : (slides || []).length;

  return (
    <section aria-labelledby="hs-slides" className="card p-4 sm:p-5 space-y-3">
      <style>{`
        @keyframes hslide-progress { from { width: 0%; } to { width: 100%; } }
        .hslide-progress { animation-name: hslide-progress; animation-timing-function: linear; animation-iteration-count: infinite; }
        @media (prefers-reduced-motion: reduce) { .hslide-progress { animation: none; width: 100%; } }
      `}</style>
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3">
        <h2 id="hs-slides" className="text-headline-md font-bold flex items-center gap-2 flex-1 min-w-0">
          <Icon name="view_carousel" className="text-[22px]" /> {translate("Home marketing slides")}
          {slides && <span className="text-label-md text-on-surface-variant font-medium">({slides.length})</span>}
        </h2>
        <button type="button" className="btn-primary min-h-[44px]" style={{ background: ORANGE }}
          onClick={() => { setForm(blankSlide((slides || []).length)); setBanner(null); }}>
          <Icon name="add" /> {translate("Add a slide")}
        </button>
      </div>
      <p className="text-label-md text-on-surface-variant">
        {translate("Your own slides for the shopper home carousel: a photo of the product in use, an offer, new arrivals… Drag the handle or use the arrows to reorder; only active slides inside their schedule window show to shoppers.")}
      </p>

      {banner && (
        <div role={banner.kind === 'err' ? 'alert' : 'status'} aria-live="polite"
          className={`rounded-xl p-3 text-sm flex items-start gap-2 ${banner.kind === 'err' ? 'bg-error/10 text-error' : 'bg-tertiary-container/15 text-on-surface'}`}>
          <Icon name={banner.kind === 'err' ? 'error' : 'check_circle'} className="text-[20px] shrink-0" />
          <span className="flex-1 break-words">{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} aria-label={translate("Dismiss")} className="w-11 h-11 -my-2 flex items-center justify-center shrink-0">
            <Icon name="close" className="text-[18px]" />
          </button>
        </div>
      )}

      {slides === null ? (
        <div className="p-6 text-center text-on-surface-variant">{translate("Loading…")}</div>
      ) : (
        <>
          {loadErr && (
            <div role="alert" className="rounded-xl p-3 bg-error/10 text-error text-sm flex flex-wrap items-center gap-3">
              <span className="flex-1 break-words">
                {loadErr} {translate("If the slides API is not deployed on the server yet, this list stays empty and saving will fail with the same error — nothing is faked.")}
              </span>
              <button type="button" onClick={load} className="btn-secondary min-h-[44px]">{translate("Try again")}</button>
            </div>
          )}

          {slides.length === 0 && !loadErr && !form && (
            <p className="text-sm text-on-surface-variant">
              {translate("No slide yet. Add your first slide — for example a photo of a client using the product, with a button to its category.")}
            </p>
          )}

          <ol className="space-y-3">
            {slides.map((s, i) => {
              const st = slideStatus(s);
              const title = slideTitle(s);
              const fmt = (iso) => new Date(iso).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' });
              return (
                <li key={s.id}
                  onDragOver={(e) => { if (dragId) e.preventDefault(); }}
                  onDrop={() => dropSlide(s.id)}
                  className={`rounded-xl border p-3 ${slideActive(s) ? 'border-outline-variant/50 bg-white' : 'border-outline-variant/40 bg-surface-low/60 opacity-80'} ${dragId === s.id ? 'ring-2' : ''} ${form?.id === s.id ? 'outline outline-2' : ''}`}
                  style={{ ...(dragId === s.id ? { '--tw-ring-color': ORANGE } : {}), ...(form?.id === s.id ? { outlineColor: NAVY } : {}) }}>
                  <div className="flex items-start gap-2">
                    <span draggable
                      onDragStart={() => setDragId(s.id)}
                      onDragEnd={() => setDragId(null)}
                      title={translate("Drag to reorder")}
                      aria-hidden="true"
                      className="hidden sm:flex w-11 h-11 items-center justify-center cursor-grab text-on-surface-variant shrink-0">
                      <Icon name="drag_indicator" className="text-[22px]" />
                    </span>
                    {s.imageUrl
                      ? <img src={assetUrl(s.imageUrl)} alt="" className="w-[74px] aspect-[16/10] rounded-lg object-cover shrink-0" />
                      : (
                        <span className="w-[74px] aspect-[16/10] rounded-lg flex items-center justify-center text-white shrink-0"
                          style={{ background: `linear-gradient(135deg, ${NAVY}, ${ORANGE} 160%)` }}>
                          <Icon name={TYPE_ICONS[s.type] || 'view_carousel'} className="text-[24px]" />
                        </span>
                      )}
                    <div className="flex-1 min-w-0 basis-[calc(100%-6rem)] sm:basis-auto">
                      <div className="font-semibold text-sm break-words">
                        {title} <span className={`chip ${st.cls} ml-1`}>{st.label}</span>
                      </div>
                      <div className="text-label-sm text-on-surface-variant break-words">
                        {typeLabel(s.type)}
                        {' · '}{s.startsAt ? fmt(s.startsAt) : translate("Starts immediately")} → {s.endsAt ? fmt(s.endsAt) : translate("no end date")}
                        {' · '}{s.durationSec ?? 4} {translate("seconds")}
                        {s.linkType && <> {' · '}{linkTypeLabel(s.linkType)}{s.linkId || s.to ? `: ${s.linkId || s.to}` : ''}</>}
                      </div>
                    </div>
                    <Toggle checked={slideActive(s)} disabled={busyKey === `slide-${s.id}`}
                      label={`${translate("Enable slide")} ${title}`}
                      onChange={(v) => toggleSlide(s, v)} />
                    <MoveButtons name={title}
                      upDisabled={i === 0 || busyKey === 'slides-reorder'}
                      downDisabled={i === slides.length - 1 || busyKey === 'slides-reorder'}
                      onUp={() => moveSlide(i, -1)} onDown={() => moveSlide(i, 1)} />
                  </div>
                  <div className="flex flex-wrap gap-2 mt-2">
                    <button type="button" className="btn-secondary min-h-[44px]" onClick={() => editSlide(s)}>
                      <Icon name="edit" /> {translate("Edit")}
                    </button>
                    <button type="button" className="btn-secondary min-h-[44px] text-error" disabled={busyKey === `slide-${s.id}`} onClick={() => deleteSlide(s)}>
                      <Icon name="delete" /> {translate("Delete")}
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>

          {form && (
            <SlideEditor
              form={form}
              setForm={setForm}
              categories={categories}
              deals={deals}
              busy={busyKey === 'slide-save'}
              onSave={saveSlide}
              onCancel={() => setForm(null)}
            />
          )}

          {previewSlide && (
            <SlidePreview
              slide={previewSlide}
              isDraft={Boolean(form)}
              previewLang={previewLang}
              setPreviewLang={setPreviewLang}
              dots={Math.max(1, (slides || []).length + (form && !form.id ? 1 : 0))}
              activeDot={Math.min(previewIndex, Math.max(0, (slides || []).length + (form && !form.id ? 1 : 0) - 1))}
            />
          )}
        </>
      )}
    </section>
  );
}

function SlideEditor({ form, setForm, categories, deals, busy, onSave, onCancel }) {
  const set = (k, v) => setForm({ ...form, [k]: v });
  return (
    <div className="rounded-xl border-2 border-dashed p-3 sm:p-4 space-y-4" style={{ borderColor: ORANGE }}>
      <div className="font-semibold text-sm">
        {form.id ? translate("Edit slide") : translate("New slide")}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="hslide-type" className="text-label-md text-on-surface-variant">{translate("Slide type")}</label>
          <select id="hslide-type" className="input mt-1 min-h-[44px] w-full" value={form.type}
            onChange={(e) => set('type', e.target.value)}>
            {SLIDE_TYPES.map((type) => <option key={type} value={type}>{typeLabel(type)}</option>)}
          </select>
        </div>
        <label className="flex items-center gap-2 min-h-[44px] sm:mt-6 cursor-pointer text-sm font-medium">
          <input type="checkbox" className="w-6 h-6" style={{ accentColor: ORANGE }}
            checked={Boolean(form.isActive)} onChange={(e) => set('isActive', e.target.checked)} />
          {translate("Active (visible to shoppers)")}
        </label>
      </div>

      <SlideImageField value={form.imageUrl} type={form.type} onChange={(v) => set('imageUrl', v)} />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label={translate("Title (French)")} value={form.titleFr} maxLength={120}
          onChange={(v) => set('titleFr', v)} placeholder="Ex. Votre nouveau téléphone, déjà dans votre main" />
        <Field label={translate("Title (English)")} value={form.titleEn} maxLength={120}
          onChange={(v) => set('titleEn', v)} placeholder="E.g. Your new phone, already in your hand" />
        <TextArea label={translate("Slide text (French)")} value={form.bodyFr} maxLength={240}
          onChange={(v) => set('bodyFr', v)} placeholder="Ex. Payez en espèces à la livraison." />
        <TextArea label={translate("Slide text (English)")} value={form.bodyEn} maxLength={240}
          onChange={(v) => set('bodyEn', v)} placeholder="E.g. Pay cash on delivery." />
        <Field label={translate("Button label (French)")} value={form.ctaFr} maxLength={40}
          onChange={(v) => set('ctaFr', v)} placeholder="Ex. Découvrir" />
        <Field label={translate("Button label (English)")} value={form.ctaEn} maxLength={40}
          onChange={(v) => set('ctaEn', v)} placeholder="E.g. Discover" />
      </div>
      <p className="text-label-sm text-on-surface-variant">
        {translate("French and English are both required for the title; text and button must be filled in both languages or left empty in both.")}
      </p>

      <TargetPicker form={form} set={set} setForm={setForm} categories={categories} deals={deals} />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label htmlFor="hslide-start" className="text-label-md text-on-surface-variant">{translate("Slide starts")}</label>
          <input id="hslide-start" type="datetime-local" className="input mt-1 min-h-[44px] w-full"
            value={toLocalInput(form.startsAt)} onChange={(e) => set('startsAt', fromLocalInput(e.target.value))} />
          <p className="text-label-sm text-on-surface-variant mt-1">{translate("Empty = starts immediately.")}</p>
        </div>
        <div>
          <label htmlFor="hslide-end" className="text-label-md text-on-surface-variant">{translate("Slide ends")}</label>
          <input id="hslide-end" type="datetime-local" className="input mt-1 min-h-[44px] w-full"
            value={toLocalInput(form.endsAt)} onChange={(e) => set('endsAt', fromLocalInput(e.target.value))} />
          <p className="text-label-sm text-on-surface-variant mt-1">{translate("Empty = no end date. An expired slide stops showing by itself.")}</p>
        </div>
        <Field label={translate("Display duration (seconds)")} type="number" min="2" max="15"
          value={form.durationSec} onChange={(v) => set('durationSec', v)}
          hint={translate("How long this slide stays before the carousel moves on (2–15).")} />
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary min-h-[44px]" style={{ background: ORANGE }} disabled={busy} onClick={onSave}>
          {busy && <Icon name="progress_activity" className="animate-spin" />}
          {form.id ? translate("Save slide") : translate("Add slide")}
        </button>
        <button type="button" className="btn-secondary min-h-[44px]" onClick={onCancel}>{translate("Cancel")}</button>
      </div>
    </div>
  );
}

function SlideImageField({ value, type, onChange }) {
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [dims, setDims] = useState(null); // { w, h } of the loaded preview

  async function upload(file) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setErr(translate("Choose a JPG, PNG or WebP image."));
      if (fileRef.current) fileRef.current.value = '';
      return;
    }
    setBusy(true); setErr('');
    try {
      const send = (path) => {
        const fd = new FormData();
        fd.append('image', file);
        return apiForm(path, { body: fd });
      };
      // Dedicated slide upload (audited); on a server without it yet,
      // fall back to the existing admin upload pipeline (same endpoint
      // as product and campaign images, see ImageField).
      let res;
      try {
        res = await send('/api/admin/home-slides/upload');
      } catch (e) {
        if (e?.status !== 404) throw e;
        res = await send('/api/products/upload');
      }
      if (res?.url) {
        onChange(res.url);
      } else {
        setErr(translate("The server did not return an image URL. Paste an image URL instead."));
      }
    } catch (e) {
      setErr(`${errText(e, translate("Could not upload the image."))} ${translate("You can paste an image URL instead.")}`);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const ratio = dims ? dims.w / dims.h : null;
  const offRatio = ratio !== null && Math.abs(ratio - 1.6) / 1.6 > 0.15;

  return (
    <div className="space-y-2">
      <div className="text-label-md text-on-surface-variant">{translate("Slide image (product in use)")}</div>
      <div className="relative aspect-[16/10] w-full max-w-[560px] rounded-xl overflow-hidden border border-dashed border-outline-variant bg-surface-low">
        {value ? (
          <img src={assetUrl(value)} alt="" className="absolute inset-0 w-full h-full object-cover"
            onLoad={(e) => setDims({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            onError={() => setDims(null)} />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center text-on-surface-variant text-sm px-4"
            style={{ background: `linear-gradient(135deg, ${NAVY}, ${ORANGE} 170%)`, color: '#fff' }}>
            <Icon name={TYPE_ICONS[type] || 'image'} className="text-[32px]" />
            <div>{busy ? translate("Uploading…") : translate("No image — the navy/orange slide background is used")}</div>
          </div>
        )}
        {/* 16:10 crop guidance: safe zone + text zone */}
        <div aria-hidden="true" className="absolute inset-[7%] border-2 border-dashed border-white/70 rounded-lg pointer-events-none" />
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-2/5 pointer-events-none"
          style={{ background: 'linear-gradient(to top, rgba(9,31,82,0.55), transparent)' }} />
        <span aria-hidden="true" className="absolute top-2 left-2 bg-white text-[10px] font-black tracking-widest px-1.5 py-0.5 rounded" style={{ color: NAVY }}>
          16:10
        </span>
      </div>
      <p className="text-label-sm text-on-surface-variant max-w-[560px]">
        {translate("16:10 crop: the dashed frame is the safe zone — keep the client and the product inside it, and leave the bottom free for the title and button. JPG, PNG or WebP; 1200×750 or larger recommended.")}
        {dims && <> {translate("Current image:")} {dims.w}×{dims.h}.</>}
      </p>
      {offRatio && (
        <p role="alert" className="text-sm text-error max-w-[560px]">
          {translate("This image is not close to 16:10 — its edges will be cropped on the home carousel.")}
        </p>
      )}
      <div className="flex flex-wrap gap-2 items-center">
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
          onChange={(e) => upload(e.target.files?.[0])} />
        <button type="button" className="btn-secondary min-h-[44px]" onClick={() => fileRef.current?.click()} disabled={busy}>
          <Icon name="upload" /> {busy ? translate("Uploading…") : value ? translate("Replace") : translate("Upload")}
        </button>
        {value && (
          <button type="button" className="btn-secondary min-h-[44px] text-error" onClick={() => { onChange(''); setDims(null); }} disabled={busy}>
            <Icon name="delete" /> {translate("Remove")}
          </button>
        )}
        <input
          className="input flex-1 min-w-[180px] min-h-[44px]"
          placeholder={translate("…or paste an image URL")}
          value={value || ''}
          onChange={(e) => onChange(e.target.value.trim())}
          aria-label={translate("Image URL")}
        />
      </div>
      {err && <p role="alert" className="text-error text-sm break-words">{err}</p>}
    </div>
  );
}

function TargetPicker({ form, set, setForm, categories, deals }) {
  const lang = getLanguage();
  const [shops, setShops] = useState(null);
  const [shopErr, setShopErr] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState('');

  // Shops come from the existing vendors list (businessName = shop name).
  useEffect(() => {
    if (form.linkType !== 'shop' || shops !== null) return;
    let cancelled = false;
    api('/api/vendors')
      .then((data) => { if (!cancelled) setShops(asList(data, 'vendors', 'shops', 'stores')); })
      .catch((e) => {
        if (!cancelled) {
          setShops([]);
          setShopErr(errText(e, translate("Could not load the shops.")));
        }
      });
    return () => { cancelled = true; };
  }, [form.linkType, shops]);

  useEffect(() => {
    if (form.linkType !== 'product') return undefined;
    const q = query.trim();
    if (q.length < 2) { setResults([]); setSearchErr(''); return undefined; }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const data = await api(`/api/admin/products?q=${encodeURIComponent(q)}`);
        setResults(asList(data, 'products').slice(0, 8));
        setSearchErr('');
      } catch (e) {
        setResults([]);
        setSearchErr(errText(e, translate("Product search failed.")));
      } finally { setSearching(false); }
    }, 300);
    return () => clearTimeout(timer);
  }, [query, form.linkType]);

  // Only approved shops are linkable; if none is approved yet, show
  // them all rather than an empty picker (manual id stays possible).
  const approvedShops = (shops || []).filter((v) => v.status === 'APPROVED');
  const shopOptions = approvedShops.length ? approvedShops : (shops || []);
  const selectCls = 'input mt-1 min-h-[44px] w-full';
  const labelCls = 'text-label-md text-on-surface-variant';

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <label htmlFor="hslide-link-type" className={labelCls}>{translate("Button link type")}</label>
        <select id="hslide-link-type" className={selectCls} value={form.linkType}
          onChange={(e) => setForm({ ...form, linkType: e.target.value, linkId: '' })}>
          <option value="">{translate("No link")}</option>
          {LINK_TYPES.map((lt) => <option key={lt} value={lt}>{linkTypeLabel(lt)}</option>)}
        </select>
      </div>

      {form.linkType === 'category' && (
        <div>
          <label htmlFor="hslide-link-category" className={labelCls}>{translate("Target category")}</label>
          <select id="hslide-link-category" className={selectCls} value={form.linkId}
            onChange={(e) => set('linkId', e.target.value)}>
            <option value="">{translate("Choose a category…")}</option>
            {form.linkId && !categories.some((c) => (c.slug || c.id) === form.linkId) && (
              <option value={form.linkId}>{form.linkId}</option>
            )}
            {categories.map((c) => (
              <option key={c.id} value={c.slug || c.id}>{c.name}</option>
            ))}
          </select>
          {categories.length === 0 && (
            <p className="text-label-sm text-on-surface-variant mt-1">{translate("No categories loaded — type the category slug below.")}</p>
          )}
        </div>
      )}

      {form.linkType === 'deal' && (
        <div>
          <label htmlFor="hslide-link-deal" className={labelCls}>{translate("Target deal")}</label>
          <select id="hslide-link-deal" className={selectCls} value={form.linkId}
            onChange={(e) => set('linkId', e.target.value)}>
            <option value="">{translate("Choose a deal…")}</option>
            {form.linkId && !deals.some((d) => d.id === form.linkId) && (
              <option value={form.linkId}>{form.linkId}</option>
            )}
            {deals.map((d) => (
              <option key={d.id} value={d.id}>
                {(lang === 'fr' ? d.titleFr : d.titleEn) || d.titleFr || d.titleEn || d.id}
              </option>
            ))}
          </select>
          {deals.length === 0 && (
            <p className="text-label-sm text-on-surface-variant mt-1">{translate("No deal programmed yet — programme one below, or type its id.")}</p>
          )}
        </div>
      )}

      {form.linkType === 'shop' && (
        <div>
          <label htmlFor="hslide-link-shop" className={labelCls}>{translate("Target shop")}</label>
          <select id="hslide-link-shop" className={selectCls} value={form.linkId}
            onChange={(e) => set('linkId', e.target.value)}>
            <option value="">{shops === null ? translate("Loading…") : translate("Choose a shop…")}</option>
            {form.linkId && !(shops || []).some((v) => v.id === form.linkId) && (
              <option value={form.linkId}>{form.linkId}</option>
            )}
            {shopOptions.map((v) => (
              <option key={v.id} value={v.id}>{v.businessName || v.name || v.id}</option>
            ))}
          </select>
          {shopErr && <p role="alert" className="text-error text-sm mt-1 break-words">{shopErr}</p>}
          {shops !== null && shops.length === 0 && !shopErr && (
            <p className="text-label-sm text-on-surface-variant mt-1">{translate("No shop loaded — type the shop id below.")}</p>
          )}
        </div>
      )}

      {form.linkType === 'product' && (
        <div className="space-y-2">
          <div className={labelCls}>{translate("Target product")}</div>
          <div className="relative">
            <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]" />
            <input className="input pl-10 min-h-[44px] w-full" value={query}
              placeholder={translate("Search products…")}
              aria-label={translate("Search products")}
              onChange={(e) => setQuery(e.target.value)} />
          </div>
          {searching && <div className="text-label-md text-on-surface-variant">{translate("Searching…")}</div>}
          {searchErr && <div role="alert" className="text-error text-sm break-words">{searchErr}</div>}
          {!searching && query.trim().length >= 2 && results.length === 0 && !searchErr && (
            <div className="text-label-md text-on-surface-variant">{translate("No product matches this search.")}</div>
          )}
          {results.length > 0 && (
            <ul className="rounded-xl border border-outline-variant/50 divide-y divide-outline-variant/30 bg-white max-h-64 overflow-y-auto">
              {results.map((p) => {
                const selected = form.linkId === p.id;
                return (
                  <li key={p.id} className="flex items-center gap-2 px-3 py-1">
                    <span className="flex-1 min-w-0 text-sm break-words">{p.name}
                      {p.category && <span className="text-on-surface-variant"> · {p.category}</span>}
                    </span>
                    <button type="button" disabled={selected}
                      className="btn-secondary min-h-[44px] disabled:opacity-40"
                      onClick={() => set('linkId', p.id)}>
                      <Icon name={selected ? 'check' : 'link'} /> {selected ? translate("Selected") : translate("Select")}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {form.linkType && (
        <div className="sm:col-span-2">
          <Field
            label={form.linkType === 'page' ? translate("Page path") : translate("Target id (filled by the picker above, editable)")}
            value={form.linkId}
            onChange={(v) => set('linkId', v)}
            placeholder={form.linkType === 'page' ? '/categories' : ''}
            hint={form.linkType === 'page'
              ? `${translate("Shopper path, for example")} ${PAGE_PRESETS.join(', ')}.`
              : deriveTo(form.linkType, String(form.linkId || '').trim())
                ? `${translate("Button opens:")} ${deriveTo(form.linkType, String(form.linkId || '').trim())}`
                : undefined}
          />
        </div>
      )}
    </div>
  );
}

function SlidePreview({ slide, isDraft, previewLang, setPreviewLang, dots, activeDot }) {
  const title = (previewLang === 'fr' ? slide.titleFr : slide.titleEn) || slide.titleFr || slide.titleEn;
  const body = (previewLang === 'fr' ? slide.bodyFr : slide.bodyEn) || slide.bodyFr || slide.bodyEn;
  const cta = (previewLang === 'fr' ? slide.ctaFr : slide.ctaEn) || slide.ctaFr || slide.ctaEn;
  const duration = Math.min(15, Math.max(2, Math.trunc(Number(slide.durationSec)) || 4));
  const langBtn = (code, label) => (
    <button type="button" aria-pressed={previewLang === code}
      onClick={() => setPreviewLang(code)}
      className="min-h-[44px] px-4 rounded-full text-sm font-semibold"
      style={previewLang === code
        ? { backgroundColor: NAVY, color: '#fff' }
        : { backgroundColor: '#e8edf7', color: NAVY }}>
      {label}
    </button>
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-sm flex items-center gap-2 flex-1 min-w-0">
          <Icon name="visibility" className="text-[20px]" />
          {isDraft ? translate("Live preview (unsaved edits)") : translate("Shopper preview")}
        </h3>
        {langBtn('fr', 'Français')}
        {langBtn('en', 'English')}
      </div>
      <div className="w-full max-w-[390px] rounded-[24px] overflow-hidden text-white relative shadow-lg"
        style={{ background: `linear-gradient(135deg, ${NAVY}, #1450b4 60%, ${ORANGE} 150%)` }}>
        <div className="relative aspect-[16/10]">
          {slide.imageUrl
            ? <img src={assetUrl(slide.imageUrl)} alt="" className="absolute inset-0 w-full h-full object-cover" />
            : (
              <span className="absolute inset-0 flex items-center justify-center">
                <Icon name={TYPE_ICONS[slide.type] || 'view_carousel'} className="text-[56px] text-white/70" />
              </span>
            )}
          <div aria-hidden="true" className="absolute inset-0"
            style={{ background: 'linear-gradient(to top, rgba(9,31,82,0.88) 0%, rgba(9,31,82,0.25) 55%, transparent 80%)' }} />
          <span className="absolute top-3 left-3 bg-white text-[10px] font-black tracking-widest px-2 py-1 rounded-md uppercase" style={{ color: NAVY }}>
            {typeLabel(slide.type)}
          </span>
          <div className="absolute inset-x-0 bottom-0 p-4 space-y-1.5">
            <div className="text-xl font-extrabold leading-tight break-words">
              {title || translate("Your slide title")}
            </div>
            {body && <p className="text-sm text-white/90 break-words">{body}</p>}
            {cta && (
              <span className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-full font-bold text-sm mt-1"
                style={{ backgroundColor: ORANGE }}>
                {cta} <Icon name="arrow_forward" className="text-[18px]" />
              </span>
            )}
          </div>
        </div>
        <div className="px-4 pb-3 pt-2 flex items-center gap-2" style={{ backgroundColor: NAVY }}>
          <span className="flex gap-1.5" aria-hidden="true">
            {Array.from({ length: dots }).map((_, i) => (
              <span key={i} className="h-1.5 rounded-full"
                style={{ width: i === activeDot ? 18 : 6, backgroundColor: i === activeDot ? ORANGE : 'rgba(255,255,255,0.45)' }} />
            ))}
          </span>
          <span className="flex-1 h-1 rounded-full bg-white/20 overflow-hidden" aria-hidden="true">
            <span key={`${slide.id || 'draft'}-${duration}`} className="hslide-progress block h-full rounded-full"
              style={{ backgroundColor: ORANGE, animationDuration: `${duration}s` }} />
          </span>
          <span className="text-label-sm text-white/80">{duration} {translate("seconds")}</span>
        </div>
      </div>
      <p className="text-label-sm text-on-surface-variant max-w-[390px]">
        {translate("390px shopper card. The progress bar shows the display duration; shoppers can swipe and the carousel pauses on touch.")}
        {slide.linkType && <> {translate("Button opens:")} {deriveTo(slide.linkType, String(slide.linkId || slide.to || '').trim()) || `${linkTypeLabel(slide.linkType)} ${slide.linkId || ''}`}</>}
      </p>
    </div>
  );
}
