// HomeSections — "Accueil & sections" admin page.
//
// The admin composes the shopper home page here, and every change is
// saved through the API (no fake success: banners only appear after the
// server confirms, errors keep the local edit so nothing is lost):
//
//   0. Home marketing slides — the admin's own carousel slides
//      (HomeSlides.jsx): add/edit/delete, drag + arrow reorder,
//      enable/disable, image upload, FR/EN texts, CTA target,
//      schedule, duration, live 390px preview.
//      API: GET/POST/PATCH/DELETE /api/admin/home-slides,
//           POST /api/admin/home-slides/reorder { ids }
//   1. Home sections — enable/disable, reorder (drag handle or 44px
//      up/down buttons), edit titleFr/titleEn/maxItems, add a custom
//      section, delete a section.
//      API: GET/POST/PATCH/DELETE /api/admin/home-sections,
//           POST /api/admin/home-sections/reorder { ids }
//   2. Deal scheduler — title FR/EN, start/end window, product source
//      (pinned / best_sellers / biggest_discount / new), maxItems,
//      pinned products via search, enable/disable. Expired deals stop
//      showing automatically (server-side); the countdown only exists
//      when an end is programmed.
//      API: GET/POST/PATCH/DELETE /api/admin/deals
//   3. Category manager — order, imageUrl, icon, featured, active.
//      API: PATCH /api/admin/categories/:id,
//           POST /api/admin/categories/reorder { ids }
//   4. Live preview — renders the current local section order/titles
//      (including unsaved edits) with product names resolved by
//      GET /api/home, before publishing.
//
// Product-level visibility (which sections a product feeds) lives in
// the product editor's "Visibility in sections" block; saving a product
// there updates every section configured here.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api';
import Icon from '../../components/Icon';
import { toLocalInput, fromLocalInput } from '../../components/PlacementSection';
import { t as translate, getLanguage, getLocale } from '../../i18n/core';
import HomeSlides from './HomeSlides';

const NAVY = '#091F52';
const ORANGE = '#F58220';

const DEAL_SOURCES = [
  { value: 'pinned', label: 'Pinned by admin' },
  { value: 'best_sellers', label: 'Best sellers (automatic)' },
  { value: 'biggest_discount', label: 'Biggest discount (automatic)' },
  { value: 'new_arrivals', label: 'New arrivals (automatic)' },
];

const SECTION_TYPE_ICONS = {
  categories: 'category',
  category_rail: 'category',
  banner: 'view_carousel',
  hero: 'view_carousel',
  deals: 'bolt',
  flash_deals: 'bolt',
  best_sellers: 'emoji_events',
  new_arrivals: 'new_releases',
  recent_deals: 'history',
  shops: 'storefront',
  trusted_shops: 'storefront',
  custom: 'dashboard_customize',
};

const errText = (e, fallback) => e?.data?.message || e?.data?.error || e?.message || fallback;
const asList = (data, ...keys) => {
  if (Array.isArray(data)) return data;
  for (const k of keys) if (Array.isArray(data?.[k])) return data[k];
  return [];
};
const sectionEnabled = (s) => (s.enabled !== undefined ? Boolean(s.enabled) : s.isActive !== false);
const sectionMaxItems = (s) => s.maxItems ?? s.config?.maxItems ?? 10;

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

export default function HomeSections() {
  const [sections, setSections] = useState(null);
  const [deals, setDeals] = useState(null);
  const [categories, setCategories] = useState(null);
  const [home, setHome] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [banner, setBanner] = useState(null); // { kind: 'ok'|'err', text }
  const [busyKey, setBusyKey] = useState('');
  const [dragId, setDragId] = useState(null);
  const [newSection, setNewSection] = useState(null); // {titleFr,titleEn,maxItems}
  const [dealForm, setDealForm] = useState(null); // editing/creating deal
  const [catEdits, setCatEdits] = useState({}); // id -> partial edits
  const lang = getLanguage();

  const load = useCallback(async () => {
    setLoadErr('');
    const [sec, dl, cat, hm] = await Promise.allSettled([
      api('/api/admin/home-sections'),
      api('/api/admin/deals'),
      api('/api/categories?includeInactive=1&curatedOnly=1'),
      api('/api/home'),
    ]);
    if (sec.status === 'fulfilled') {
      const list = asList(sec.value, 'sections', 'homeSections')
        .slice().sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      setSections(list);
    } else {
      setSections([]);
      setLoadErr(errText(sec.reason, translate("Could not load the home sections.")));
    }
    setDeals(dl.status === 'fulfilled' ? asList(dl.value, 'deals') : []);
    if (dl.status === 'rejected') setBanner({ kind: 'err', text: errText(dl.reason, translate("Could not load the deals.")) });
    setCategories(cat.status === 'fulfilled'
      ? asList(cat.value, 'categories').slice().sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || String(a.name).localeCompare(String(b.name)))
      : []);
    if (cat.status === 'rejected') setBanner({ kind: 'err', text: errText(cat.reason, translate("Could not load the categories.")) });
    setHome(hm.status === 'fulfilled' ? hm.value : null);
  }, []);

  useEffect(() => { load(); }, [load]);

  const ok = (text) => setBanner({ kind: 'ok', text });
  const fail = (e, fallback) => setBanner({ kind: 'err', text: errText(e, fallback) });

  async function refreshPreview() {
    try {
      setHome(await api('/api/home'));
      ok(translate("Preview refreshed from the server."));
    } catch (e) {
      fail(e, translate("Could not refresh the preview."));
    }
  }

  // ── Sections ──────────────────────────────────────────────────────
  function patchLocalSection(id, patch) {
    setSections((list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  async function saveSection(s) {
    setBusyKey(`section-${s.id}`);
    try {
      const body = {
        titleFr: s.titleFr || '',
        titleEn: s.titleEn || '',
        config: { maxItems: Math.max(1, Math.trunc(Number(sectionMaxItems(s)) || 10)) },
        enabled: sectionEnabled(s),
      };
      const res = await api(`/api/admin/home-sections/${s.id}`, { method: 'PATCH', body });
      const saved = res?.section || res?.homeSection;
      if (saved?.id) patchLocalSection(s.id, saved);
      ok(translate("Section saved. Shoppers see it on their next refresh."));
      refreshPreviewQuiet();
    } catch (e) {
      fail(e, translate("Could not save the section. Your edits are kept — try again."));
    } finally { setBusyKey(''); }
  }

  async function toggleSection(s, enabled) {
    setBusyKey(`section-${s.id}`);
    try {
      await api(`/api/admin/home-sections/${s.id}`, { method: 'PATCH', body: { enabled } });
      patchLocalSection(s.id, { enabled });
      ok(enabled ? translate("Section enabled.") : translate("Section disabled — it no longer shows on the home page."));
      refreshPreviewQuiet();
    } catch (e) {
      fail(e, translate("Could not change the section. Nothing was changed on the server."));
    } finally { setBusyKey(''); }
  }

  async function reorderSections(next) {
    const previous = sections;
    setSections(next);
    setBusyKey('sections-reorder');
    try {
      await api('/api/admin/home-sections/reorder', { method: 'POST', body: { ids: next.map((s) => s.id) } });
      ok(translate("Section order saved."));
      refreshPreviewQuiet();
    } catch (e) {
      setSections(previous);
      fail(e, translate("Could not save the new order — the previous order was restored."));
    } finally { setBusyKey(''); }
  }

  function moveSection(index, dir) {
    const next = [...sections];
    const j = index + dir;
    if (j < 0 || j >= next.length) return;
    [next[index], next[j]] = [next[j], next[index]];
    reorderSections(next);
  }

  function dropSection(targetId) {
    if (!dragId || dragId === targetId) return;
    const from = sections.findIndex((s) => s.id === dragId);
    const to = sections.findIndex((s) => s.id === targetId);
    if (from < 0 || to < 0) return;
    const next = [...sections];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setDragId(null);
    reorderSections(next);
  }

  async function createSection() {
    if (!newSection.titleFr.trim() && !newSection.titleEn.trim()) {
      setBanner({ kind: 'err', text: translate("Give the section a title in French or English first.") });
      return;
    }
    setBusyKey('section-new');
    try {
      const res = await api('/api/admin/home-sections', {
        method: 'POST',
        body: {
          type: newSection.type || 'best_sellers',
          titleFr: newSection.titleFr.trim(),
          titleEn: newSection.titleEn.trim(),
          config: { maxItems: Math.max(1, Math.trunc(Number(newSection.maxItems) || 10)) },
          enabled: true,
          sortOrder: sections.length,
        },
      });
      const created = res?.section || res?.homeSection || res;
      setSections((list) => [...list, created?.id ? created : { ...newSection, id: `tmp-${Date.now()}`, type: newSection.type || 'best_sellers', enabled: true }]);
      setNewSection(null);
      ok(translate("Custom section added. Tick products into it from each product's “Visibility in sections”."));
      load();
    } catch (e) {
      fail(e, translate("Could not add the section."));
    } finally { setBusyKey(''); }
  }

  async function deleteSection(s) {
    const title = (lang === 'fr' ? s.titleFr : s.titleEn) || s.titleFr || s.titleEn || s.type;
    if (!window.confirm(`${translate("Delete the section")} “${title}”? ${translate("Products themselves are not deleted.")}`)) return;
    setBusyKey(`section-${s.id}`);
    try {
      await api(`/api/admin/home-sections/${s.id}`, { method: 'DELETE' });
      setSections((list) => list.filter((x) => x.id !== s.id));
      ok(translate("Section deleted."));
      refreshPreviewQuiet();
    } catch (e) {
      fail(e, translate("Could not delete the section."));
    } finally { setBusyKey(''); }
  }

  async function refreshPreviewQuiet() {
    try { setHome(await api('/api/home')); } catch { /* preview keeps last server state */ }
  }

  // ── Deals ─────────────────────────────────────────────────────────
  function dealStatus(d) {
    const now = Date.now();
    if (d.enabled === false || d.isActive === false) return { label: translate("Off"), cls: 'bg-surface-high text-on-surface-variant' };
    if (d.endsAt && new Date(d.endsAt).getTime() < now) return { label: translate("Expired"), cls: 'bg-error/10 text-error' };
    if (d.startsAt && new Date(d.startsAt).getTime() > now) return { label: translate("Scheduled"), cls: 'bg-secondary/20 text-on-surface' };
    return { label: translate("Live"), cls: 'bg-tertiary-container/20 text-tertiary' };
  }

  async function saveDeal() {
    const f = dealForm;
    if (!f.titleFr.trim() && !f.titleEn.trim()) {
      setBanner({ kind: 'err', text: translate("Give the deal a title in French or English first.") });
      return;
    }
    if (f.startsAt && f.endsAt && new Date(f.endsAt).getTime() <= new Date(f.startsAt).getTime()) {
      setBanner({ kind: 'err', text: translate("Deal end must be after the deal start.") });
      return;
    }
    if (f.source === 'pinned' && f.pinned.length === 0) {
      setBanner({ kind: 'err', text: translate("Source is “Pinned by admin” — pin at least one product, or choose an automatic source.") });
      return;
    }
    const body = {
      titleFr: f.titleFr.trim(),
      titleEn: f.titleEn.trim(),
      startsAt: f.startsAt || null,
      endsAt: f.endsAt || null,
      source: f.source,
      maxItems: Math.max(1, Math.trunc(Number(f.maxItems) || 10)),
      productIds: f.pinned.map((p) => p.id),
      enabled: Boolean(f.enabled),
    };
    setBusyKey('deal-save');
    try {
      if (f.id) await api(`/api/admin/deals/${f.id}`, { method: 'PATCH', body });
      else await api('/api/admin/deals', { method: 'POST', body });
      setDealForm(null);
      ok(translate("Deal saved. It expires automatically at its end date."));
      load();
    } catch (e) {
      fail(e, translate("Could not save the deal. Your edits are kept — try again."));
    } finally { setBusyKey(''); }
  }

  async function toggleDeal(d, enabled) {
    setBusyKey(`deal-${d.id}`);
    try {
      await api(`/api/admin/deals/${d.id}`, { method: 'PATCH', body: { enabled } });
      setDeals((list) => list.map((x) => (x.id === d.id ? { ...x, enabled } : x)));
      ok(enabled ? translate("Deal enabled.") : translate("Deal disabled."));
      refreshPreviewQuiet();
    } catch (e) {
      fail(e, translate("Could not change the deal. Nothing was changed on the server."));
    } finally { setBusyKey(''); }
  }

  async function deleteDeal(d) {
    const title = (lang === 'fr' ? d.titleFr : d.titleEn) || d.titleFr || d.titleEn || '';
    if (!window.confirm(`${translate("Delete the deal")} “${title}”?`)) return;
    setBusyKey(`deal-${d.id}`);
    try {
      await api(`/api/admin/deals/${d.id}`, { method: 'DELETE' });
      setDeals((list) => list.filter((x) => x.id !== d.id));
      ok(translate("Deal deleted."));
      refreshPreviewQuiet();
    } catch (e) {
      fail(e, translate("Could not delete the deal."));
    } finally { setBusyKey(''); }
  }

  function editDeal(d) {
    const pinned = Array.isArray(d.products) && d.products.length
      ? d.products.map((p) => ({ id: p.id, name: p.name || p.id }))
      : (d.productIds || []).map((id) => ({ id, name: id }));
    setDealForm({
      id: d.id || null,
      titleFr: d.titleFr || '',
      titleEn: d.titleEn || '',
      startsAt: d.startsAt || null,
      endsAt: d.endsAt || null,
      source: d.source || 'pinned',
      maxItems: d.maxItems ?? 10,
      enabled: d.enabled !== false && d.isActive !== false,
      pinned,
    });
  }

  // ── Categories ────────────────────────────────────────────────────
  const catValue = (c, field) => (catEdits[c.id]?.[field] !== undefined ? catEdits[c.id][field] : c[field]);
  function editCat(id, field, value) {
    setCatEdits((m) => ({ ...m, [id]: { ...m[id], [field]: value } }));
  }

  async function saveCategory(c) {
    setBusyKey(`cat-${c.id}`);
    try {
      const body = {
        imageUrl: catValue(c, 'imageUrl') || null,
        icon: catValue(c, 'icon') || null,
        featured: Boolean(catValue(c, 'featured')),
        isActive: catValue(c, 'isActive') !== false,
        sortOrder: Math.trunc(Number(catValue(c, 'sortOrder') ?? c.sortOrder ?? 0)) || 0,
      };
      const res = await api(`/api/admin/categories/${c.id}`, { method: 'PATCH', body });
      const saved = res?.category || res;
      setCategories((list) => list.map((x) => (x.id === c.id ? { ...x, ...body, ...(saved?.id ? saved : {}) } : x)));
      setCatEdits((m) => { const next = { ...m }; delete next[c.id]; return next; });
      ok(`${translate("Category saved:")} ${c.name}`);
      refreshPreviewQuiet();
    } catch (e) {
      fail(e, translate("Could not save the category. Your edits are kept — try again."));
    } finally { setBusyKey(''); }
  }

  async function moveCategory(index, dir) {
    const next = [...categories];
    const j = index + dir;
    if (j < 0 || j >= next.length) return;
    [next[index], next[j]] = [next[j], next[index]];
    const previous = categories;
    setCategories(next);
    setBusyKey('cats-reorder');
    try {
      await api('/api/admin/categories/reorder', { method: 'POST', body: { ids: next.map((c) => c.id) } });
      ok(translate("Category order saved."));
      refreshPreviewQuiet();
    } catch (e) {
      setCategories(previous);
      fail(e, translate("Could not save the category order — the previous order was restored."));
    } finally { setBusyKey(''); }
  }

  const loading = sections === null || deals === null || categories === null;

  return (
    <div className="space-y-5 max-w-screen-2xl">
      <div className="rounded-2xl p-4 sm:p-5 text-white flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-4" style={{ backgroundColor: NAVY }}>
        <img src={`${import.meta.env.BASE_URL}yobou-admin-express-horizontal-800.png`} alt="Yobou Express" className="h-14 w-auto rounded-lg bg-white/95 p-1" />
        <div className="min-w-0 flex-1">
          <h1 className="text-headline-lg font-bold text-white">{translate("Home & sections")}</h1>
          <p className="text-sm text-white/85">
            {translate("Compose the shopper home page: enable, reorder and title the sections, programme the deals, order the categories — then check the preview. Every save goes to the server; shoppers see it on their next refresh.")}
          </p>
        </div>
        <button type="button" onClick={load} className="min-h-[44px] px-4 rounded-lg font-semibold text-white flex items-center gap-2" style={{ backgroundColor: ORANGE }}>
          <Icon name="refresh" className="text-[20px]" /> {translate("Reload")}
        </button>
      </div>

      {banner && (
        <div role={banner.kind === 'err' ? 'alert' : 'status'} aria-live="polite"
          className={`card p-4 text-sm flex items-start gap-2 ${banner.kind === 'err' ? 'bg-error/10 text-error' : 'bg-tertiary-container/15 text-on-surface'}`}>
          <Icon name={banner.kind === 'err' ? 'error' : 'check_circle'} className="text-[20px] shrink-0" />
          <span className="flex-1">{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} aria-label={translate("Dismiss")} className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center shrink-0">
            <Icon name="close" className="text-[18px]" />
          </button>
        </div>
      )}
      {loadErr && (
        <div role="alert" className="card p-4 bg-error/10 text-error text-sm flex flex-wrap items-center gap-3">
          <span className="flex-1">{loadErr}</span>
          <button type="button" onClick={load} className="btn-secondary min-h-[44px]">{translate("Try again")}</button>
        </div>
      )}

      {loading ? (
        <div className="card p-8 text-center text-on-surface-variant">{translate("Loading…")}</div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start">
          <div className="space-y-5 min-w-0">

            {/* ── Marketing slides (admin's own carousel) ── */}
            <HomeSlides categories={categories} deals={deals} onChanged={refreshPreviewQuiet} />

            {/* ── Sections ── */}
            <section aria-labelledby="hs-sections" className="card p-4 sm:p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3">
                <h2 id="hs-sections" className="text-headline-md font-bold flex items-center gap-2 flex-1 min-w-0">
                  <Icon name="dashboard_customize" className="text-[22px]" /> {translate("Home sections (display order)")}
                </h2>
                <button type="button" className="btn-primary min-h-[44px]" style={{ background: ORANGE }}
                  onClick={() => setNewSection({ titleFr: '', titleEn: '', maxItems: 10, type: 'best_sellers' })}>
                  <Icon name="add" /> {translate("Add a section")}
                </button>
              </div>
              <p className="text-label-md text-on-surface-variant">
                {translate("Drag the handle or use the arrows to reorder. Disabled sections stay configured but disappear from the home page.")}
              </p>

              {newSection && (
                <div className="rounded-xl border-2 border-dashed p-3 space-y-3" style={{ borderColor: ORANGE }}>
                  <div className="font-semibold text-sm">{translate("New custom section")}</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Field label={translate("Title (French)")} value={newSection.titleFr}
                      onChange={(v) => setNewSection({ ...newSection, titleFr: v })} placeholder="Ex. Sélection du marché" />
                    <Field label={translate("Title (English)")} value={newSection.titleEn}
                      onChange={(v) => setNewSection({ ...newSection, titleEn: v })} placeholder="E.g. Market picks" />
                    <div>
                      <label htmlFor="hs-new-type" className="text-label-md text-on-surface-variant">{translate("Section type")}</label>
                      <select id="hs-new-type" className="input mt-1 min-h-[44px] w-full" value={newSection.type || 'best_sellers'}
                        onChange={(e) => setNewSection({ ...newSection, type: e.target.value })}>
                        <option value="deals">{translate("Deals of the day")}</option>
                        <option value="best_sellers">{translate("Best sellers")}</option>
                        <option value="new_arrivals">{translate("New arrivals")}</option>
                        <option value="trusted_stores">{translate("Trusted stores")}</option>
                        <option value="category_rail">{translate("Category rail")}</option>
                      </select>
                    </div>
                    <Field label={translate("Max products")} type="number" min="1" value={newSection.maxItems}
                      onChange={(v) => setNewSection({ ...newSection, maxItems: v })} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn-primary min-h-[44px]" disabled={busyKey === 'section-new'} onClick={createSection}>
                      {busyKey === 'section-new' && <Icon name="progress_activity" className="animate-spin" />} {translate("Add section")}
                    </button>
                    <button type="button" className="btn-secondary min-h-[44px]" onClick={() => setNewSection(null)}>{translate("Cancel")}</button>
                  </div>
                </div>
              )}

              {sections.length === 0 && !loadErr && (
                <p className="text-sm text-on-surface-variant">{translate("No sections yet. Add a custom section, or check that the server has seeded the standard sections.")}</p>
              )}

              <ol className="space-y-3">
                {sections.map((s, i) => {
                  const enabled = sectionEnabled(s);
                  const title = (lang === 'fr' ? s.titleFr : s.titleEn) || s.titleFr || s.titleEn || s.type;
                  return (
                    <li key={s.id}
                      onDragOver={(e) => { if (dragId) e.preventDefault(); }}
                      onDrop={() => dropSection(s.id)}
                      className={`rounded-xl border p-3 ${enabled ? 'border-outline-variant/50 bg-white' : 'border-outline-variant/40 bg-surface-low/60 opacity-80'} ${dragId === s.id ? 'ring-2' : ''}`}
                      style={dragId === s.id ? { '--tw-ring-color': ORANGE } : undefined}>
                      <div className="flex items-start gap-2">
                        <span draggable
                          onDragStart={() => setDragId(s.id)}
                          onDragEnd={() => setDragId(null)}
                          title={translate("Drag to reorder")}
                          aria-hidden="true"
                          className="hidden sm:flex w-11 h-11 items-center justify-center cursor-grab text-on-surface-variant shrink-0">
                          <Icon name="drag_indicator" className="text-[22px]" />
                        </span>
                        <span className="w-11 h-11 rounded-lg flex items-center justify-center text-white shrink-0" style={{ backgroundColor: enabled ? NAVY : '#94a3b8' }}>
                          <Icon name={SECTION_TYPE_ICONS[s.type] || 'dashboard_customize'} className="text-[22px]" />
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="font-semibold text-sm break-words">{title}</div>
                          <div className="text-label-sm text-on-surface-variant">
                            {translate("Type:")} {s.type} · {enabled ? translate("Visible on the home page") : translate("Hidden")}
                          </div>
                        </div>
                        <Toggle checked={enabled} disabled={busyKey === `section-${s.id}`}
                          label={`${translate("Enable section")} ${title}`}
                          onChange={(v) => toggleSection(s, v)} />
                        <MoveButtons name={title}
                          upDisabled={i === 0 || busyKey === 'sections-reorder'}
                          downDisabled={i === sections.length - 1 || busyKey === 'sections-reorder'}
                          onUp={() => moveSection(i, -1)} onDown={() => moveSection(i, 1)} />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_120px_auto_auto] gap-3 mt-3 items-end">
                        <Field label={translate("Title (French)")} value={s.titleFr || ''}
                          onChange={(v) => patchLocalSection(s.id, { titleFr: v })} />
                        <Field label={translate("Title (English)")} value={s.titleEn || ''}
                          onChange={(v) => patchLocalSection(s.id, { titleEn: v })} />
                        <Field label={translate("Max products")} type="number" min="1" value={sectionMaxItems(s)}
                          onChange={(v) => patchLocalSection(s.id, { maxItems: v })} />
                        <button type="button" className="btn-primary min-h-[44px]" disabled={busyKey === `section-${s.id}`} onClick={() => saveSection(s)}>
                          {busyKey === `section-${s.id}` && <Icon name="progress_activity" className="animate-spin" />} {translate("Save")}
                        </button>
                        <button type="button" className="btn-secondary min-h-[44px] text-error" disabled={busyKey === `section-${s.id}`} onClick={() => deleteSection(s)}>
                          <Icon name="delete" /> {translate("Delete")}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>

            {/* ── Deals ── */}
            <section aria-labelledby="hs-deals" className="card p-4 sm:p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3">
                <h2 id="hs-deals" className="text-headline-md font-bold flex items-center gap-2 flex-1 min-w-0">
                  <Icon name="bolt" className="text-[22px]" /> {translate("Deals of the day — scheduler")}
                </h2>
                <button type="button" className="btn-primary min-h-[44px]" style={{ background: ORANGE }}
                  onClick={() => editDeal({ source: 'pinned', maxItems: 10, enabled: true, productIds: [] })}>
                  <Icon name="add" /> {translate("Programme a deal")}
                </button>
              </div>
              <p className="text-label-md text-on-surface-variant">
                {translate("An expired deal disappears automatically. The shopper countdown only shows when an end date is programmed. Discounts come from the real product prices — set the promo price on each product.")}
              </p>

              {dealForm && (
                <DealForm form={dealForm} setForm={setDealForm} busy={busyKey === 'deal-save'}
                  onSave={saveDeal} onCancel={() => setDealForm(null)} />
              )}

              {deals.length === 0 && !dealForm && (
                <p className="text-sm text-on-surface-variant">{translate("No deal programmed yet.")}</p>
              )}
              <ul className="space-y-3">
                {deals.map((d) => {
                  const st = dealStatus(d);
                  const title = (lang === 'fr' ? d.titleFr : d.titleEn) || d.titleFr || d.titleEn || translate("Deal");
                  const sourceLabel = DEAL_SOURCES.find((x) => x.value === d.source)?.label || d.source;
                  const fmt = (iso) => new Date(iso).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' });
                  return (
                    <li key={d.id} className="rounded-xl border border-outline-variant/50 bg-white p-3">
                      <div className="flex items-start gap-2 flex-wrap">
                        <span className="w-11 h-11 rounded-lg flex items-center justify-center text-white shrink-0" style={{ backgroundColor: ORANGE }}>
                          <Icon name="bolt" className="text-[22px]" />
                        </span>
                        <div className="flex-1 min-w-0 basis-[calc(100%-3.5rem)] sm:basis-auto">
                          <div className="font-semibold text-sm break-words">{title} <span className={`chip ${st.cls} ml-1`}>{st.label}</span></div>
                          <div className="text-label-sm text-on-surface-variant break-words">
                            {d.startsAt ? fmt(d.startsAt) : translate("Starts immediately")} → {d.endsAt ? fmt(d.endsAt) : translate("no end date")}
                            {' · '}{translate(sourceLabel)}{' · '}{translate("Max")} {d.maxItems ?? 10} {translate("products")}
                            {Array.isArray(d.productIds) && d.productIds.length > 0 && <> · {d.productIds.length} {translate("pinned")}</>}
                          </div>
                        </div>
                        <Toggle checked={d.enabled !== false && d.isActive !== false} disabled={busyKey === `deal-${d.id}`}
                          label={`${translate("Enable deal")} ${title}`}
                          onChange={(v) => toggleDeal(d, v)} />
                        <button type="button" className="btn-secondary min-h-[44px]" onClick={() => editDeal(d)}>
                          <Icon name="edit" /> {translate("Edit")}
                        </button>
                        <button type="button" className="btn-secondary min-h-[44px] text-error" disabled={busyKey === `deal-${d.id}`} onClick={() => deleteDeal(d)}>
                          <Icon name="delete" /> {translate("Delete")}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>

            {/* ── Categories ── */}
            <section aria-labelledby="hs-categories" className="card p-4 sm:p-5 space-y-3">
              <h2 id="hs-categories" className="text-headline-md font-bold flex items-center gap-2">
                <Icon name="category" className="text-[22px]" /> {translate("Categories — order, image & visibility")}
              </h2>
              <p className="text-label-md text-on-surface-variant">
                {translate("This order is the shopper category rail and grid order. Featured categories are highlighted; inactive ones are hidden from shoppers.")}
              </p>
              {categories.length === 0 && (
                <p className="text-sm text-on-surface-variant">{translate("No categories loaded.")}</p>
              )}
              <ol className="space-y-3">
                {categories.map((c, i) => {
                  const imageUrl = catValue(c, 'imageUrl') || '';
                  const dirty = Boolean(catEdits[c.id]);
                  return (
                    <li key={c.id} className="rounded-xl border border-outline-variant/50 bg-white p-3">
                      <div className="flex items-start gap-2">
                        {imageUrl
                          ? <img src={imageUrl} alt="" className="w-11 h-11 rounded-lg object-cover shrink-0" />
                          : (
                            <span className="w-11 h-11 rounded-lg flex items-center justify-center text-white shrink-0" style={{ backgroundColor: NAVY }}>
                              <Icon name={catValue(c, 'icon') || c.icon || 'category'} className="text-[22px]" />
                            </span>
                          )}
                        <div className="flex-1 min-w-0">
                          <div className="font-semibold text-sm break-words">{c.name}
                            {catValue(c, 'featured') && <span className="chip ml-2 text-white" style={{ backgroundColor: ORANGE }}>{translate("Featured")}</span>}
                            {catValue(c, 'isActive') === false && <span className="chip ml-2 bg-surface-high text-on-surface-variant">{translate("Hidden")}</span>}
                          </div>
                          <div className="text-label-sm text-on-surface-variant">
                            {c.productCount != null && <>{c.productCount} {translate("products")} · </>}{translate("Position")} {i + 1}
                          </div>
                        </div>
                        <MoveButtons name={c.name}
                          upDisabled={i === 0 || busyKey === 'cats-reorder'}
                          downDisabled={i === categories.length - 1 || busyKey === 'cats-reorder'}
                          onUp={() => moveCategory(i, -1)} onDown={() => moveCategory(i, 1)} />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                        <Field label={translate("Image URL")} value={imageUrl} placeholder="https://…"
                          onChange={(v) => editCat(c.id, 'imageUrl', v)} />
                        <Field label={translate("Icon (Material symbol name)")} value={catValue(c, 'icon') || ''} placeholder="smartphone"
                          onChange={(v) => editCat(c.id, 'icon', v)} />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-3">
                        <label className="flex items-center gap-2 min-h-[44px] cursor-pointer text-sm font-medium">
                          <input type="checkbox" className="w-6 h-6" style={{ accentColor: ORANGE }}
                            checked={Boolean(catValue(c, 'featured'))}
                            onChange={(e) => editCat(c.id, 'featured', e.target.checked)} />
                          {translate("Featured")}
                        </label>
                        <label className="flex items-center gap-2 min-h-[44px] cursor-pointer text-sm font-medium">
                          <input type="checkbox" className="w-6 h-6" style={{ accentColor: ORANGE }}
                            checked={catValue(c, 'isActive') !== false}
                            onChange={(e) => editCat(c.id, 'isActive', e.target.checked)} />
                          {translate("Active (visible to shoppers)")}
                        </label>
                        <button type="button" className="btn-primary min-h-[44px] ml-auto" disabled={busyKey === `cat-${c.id}`} onClick={() => saveCategory(c)}>
                          {busyKey === `cat-${c.id}` && <Icon name="progress_activity" className="animate-spin" />}
                          {dirty ? translate("Save category") : translate("Save")}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          </div>

          <PreviewPane sections={sections} categories={categories} deals={deals} home={home}
            lang={lang} onRefresh={refreshPreview} />
        </div>
      )}
    </div>
  );
}

function Field({ label, value, onChange, type = 'text', min, placeholder }) {
  const id = useRef(`hs-${Math.random().toString(36).slice(2, 9)}`).current;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="text-label-md text-on-surface-variant">{label}</label>
      <input id={id} type={type} min={min} className="input mt-1 min-h-[44px] w-full"
        value={value ?? ''} placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function DealForm({ form, setForm, busy, onSave, onCancel }) {
  const set = (k, v) => setForm({ ...form, [k]: v });
  return (
    <div className="rounded-xl border-2 border-dashed p-3 space-y-3" style={{ borderColor: ORANGE }}>
      <div className="font-semibold text-sm">{form.id ? translate("Edit deal") : translate("Programme a deal")}</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label={translate("Title (French)")} value={form.titleFr} onChange={(v) => set('titleFr', v)} placeholder="Ex. Offres du jour" />
        <Field label={translate("Title (English)")} value={form.titleEn} onChange={(v) => set('titleEn', v)} placeholder="E.g. Deals of the day" />
        <div>
          <label htmlFor="hs-deal-start" className="text-label-md text-on-surface-variant">{translate("Deal starts")}</label>
          <input id="hs-deal-start" type="datetime-local" className="input mt-1 min-h-[44px] w-full"
            value={toLocalInput(form.startsAt)} onChange={(e) => set('startsAt', fromLocalInput(e.target.value))} />
        </div>
        <div>
          <label htmlFor="hs-deal-end" className="text-label-md text-on-surface-variant">{translate("Deal ends (countdown)")}</label>
          <input id="hs-deal-end" type="datetime-local" className="input mt-1 min-h-[44px] w-full"
            value={toLocalInput(form.endsAt)} onChange={(e) => set('endsAt', fromLocalInput(e.target.value))} />
        </div>
        <div>
          <label htmlFor="hs-deal-source" className="text-label-md text-on-surface-variant">{translate("Product source")}</label>
          <select id="hs-deal-source" className="input mt-1 min-h-[44px] w-full" value={form.source}
            onChange={(e) => set('source', e.target.value)}>
            {DEAL_SOURCES.map((s) => <option key={s.value} value={s.value}>{translate(s.label)}</option>)}
          </select>
        </div>
        <Field label={translate("Max products")} type="number" min="1" value={form.maxItems}
          onChange={(v) => set('maxItems', v)} />
      </div>

      <ProductPicker pinned={form.pinned} onChange={(pinned) => set('pinned', pinned)} />

      <label className="flex items-center gap-2 min-h-[44px] cursor-pointer text-sm font-medium">
        <input type="checkbox" className="w-6 h-6" style={{ accentColor: ORANGE }}
          checked={Boolean(form.enabled)} onChange={(e) => set('enabled', e.target.checked)} />
        {translate("Enabled")}
      </label>
      <p className="text-label-sm text-on-surface-variant">
        {translate("Auto-expiry: once the end date passes, the deal stops showing on the home page by itself — no manual switch-off needed.")}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary min-h-[44px]" disabled={busy} onClick={onSave}>
          {busy && <Icon name="progress_activity" className="animate-spin" />} {translate("Save deal")}
        </button>
        <button type="button" className="btn-secondary min-h-[44px]" onClick={onCancel}>{translate("Cancel")}</button>
      </div>
    </div>
  );
}

function ProductPicker({ pinned, onChange }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState('');

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setResults([]); setSearchErr(''); return undefined; }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const data = await api(`/api/admin/products?q=${encodeURIComponent(q)}`);
        setResults(asList(data, 'products').slice(0, 12));
        setSearchErr('');
      } catch (e) {
        setResults([]);
        setSearchErr(errText(e, translate("Product search failed.")));
      } finally { setSearching(false); }
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <div className="space-y-2">
      <div className="text-label-md text-on-surface-variant">{translate("Pinned products")}</div>
      {pinned.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={translate("Pinned products")}>
          {pinned.map((p) => (
            <li key={p.id}>
              <span className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-full text-xs font-semibold text-white" style={{ backgroundColor: NAVY }}>
                {p.name}
                <button type="button" aria-label={`${translate("Remove")} ${p.name}`}
                  onClick={() => onChange(pinned.filter((x) => x.id !== p.id))}
                  className="w-9 h-9 min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center hover:bg-white/20">
                  <Icon name="close" className="text-[14px]" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]" />
        <input className="input pl-10 min-h-[44px] w-full" value={query}
          placeholder={translate("Search products to pin…")}
          aria-label={translate("Search products to pin")}
          onChange={(e) => setQuery(e.target.value)} />
      </div>
      {searching && <div className="text-label-md text-on-surface-variant">{translate("Searching…")}</div>}
      {searchErr && <div role="alert" className="text-error text-sm">{searchErr}</div>}
      {!searching && query.trim().length >= 2 && results.length === 0 && !searchErr && (
        <div className="text-label-md text-on-surface-variant">{translate("No product matches this search.")}</div>
      )}
      {results.length > 0 && (
        <ul className="rounded-xl border border-outline-variant/50 divide-y divide-outline-variant/30 bg-white max-h-64 overflow-y-auto">
          {results.map((p) => {
            const already = pinned.some((x) => x.id === p.id);
            return (
              <li key={p.id} className="flex items-center gap-2 px-3 py-1">
                <span className="flex-1 min-w-0 text-sm break-words">{p.name}
                  {p.category && <span className="text-on-surface-variant"> · {p.category}</span>}
                </span>
                <button type="button" disabled={already}
                  className="btn-secondary min-h-[44px] disabled:opacity-40"
                  onClick={() => onChange([...pinned, { id: p.id, name: p.name }])}>
                  <Icon name={already ? 'check' : 'push_pin'} /> {already ? translate("Pinned") : translate("Pin")}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function PreviewPane({ sections, categories, deals, home, lang, onRefresh }) {
  const resolved = useMemo(() => {
    const map = new Map();
    for (const s of asList(home, 'sections', 'homeSections')) {
      const products = asList(s, 'products', 'items');
      if (s.id) map.set(s.id, products);
      if (s.type && !map.has(s.type)) map.set(s.type, products);
    }
    return map;
  }, [home]);
  const homeCategories = asList(home, 'categories');
  const rail = (homeCategories.length ? homeCategories : categories.filter((c) => c.isActive !== false)).slice(0, 12);
  const now = Date.now();
  const liveDeals = deals.filter((d) => d.enabled !== false && d.isActive !== false
    && (!d.startsAt || new Date(d.startsAt).getTime() <= now)
    && (!d.endsAt || new Date(d.endsAt).getTime() > now));

  return (
    <aside aria-labelledby="hs-preview" className="card p-4 space-y-3 xl:sticky xl:top-4">
      <div className="flex items-center gap-2">
        <h2 id="hs-preview" className="text-headline-md font-bold flex items-center gap-2 flex-1">
          <Icon name="visibility" className="text-[22px]" /> {translate("Shopper preview")}
        </h2>
        <button type="button" onClick={onRefresh} className="btn-secondary min-h-[44px]">
          <Icon name="refresh" /> {translate("Refresh")}
        </button>
      </div>
      <p className="text-label-sm text-on-surface-variant">
        {translate("Order and titles below include your unsaved edits; product lists come from the server (GET /api/home) and update after each save.")}
      </p>
      <div className="rounded-[1.75rem] border-4 overflow-hidden" style={{ borderColor: NAVY }}>
        <div className="p-3 text-white" style={{ backgroundColor: NAVY }}>
          <img src={`${import.meta.env.BASE_URL}yobou-admin-express-horizontal-800.png`} alt="Yobou Express" className="h-12 w-auto rounded-md bg-white/95 p-0.5" />
          <div className="mt-2 rounded-full bg-white text-on-surface-variant text-label-md px-3 py-2 flex items-center gap-2">
            <Icon name="search" className="text-[16px]" /> {translate("Search products, shops…")}
          </div>
        </div>
        <div className="bg-surface p-3 space-y-4 max-h-[70vh] overflow-y-auto">
          {rail.length > 0 && (
            <div>
              <div className="text-label-md font-semibold mb-1.5">{translate("Categories")}</div>
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {rail.map((c) => (
                  <span key={c.id || c.name} className="shrink-0 flex flex-col items-center gap-1 w-16 text-center">
                    {c.imageUrl
                      ? <img src={c.imageUrl} alt="" className="w-11 h-11 rounded-full object-cover" />
                      : (
                        <span className="w-11 h-11 rounded-full flex items-center justify-center text-white" style={{ backgroundColor: c.featured ? ORANGE : NAVY }}>
                          <Icon name={c.icon || 'category'} className="text-[20px]" />
                        </span>
                      )}
                    <span className="text-[11px] leading-tight break-words">{c.name}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {liveDeals.map((d) => (
            <div key={d.id} className="rounded-xl p-3 text-white" style={{ backgroundColor: ORANGE }}>
              <div className="font-bold text-sm flex items-center gap-1.5">
                <Icon name="bolt" className="text-[18px]" />
                {(lang === 'fr' ? d.titleFr : d.titleEn) || d.titleFr || d.titleEn || translate("Deals of the day")}
              </div>
              {d.endsAt && (
                <div className="text-label-md text-white/90">
                  {translate("Ends")} {new Date(d.endsAt).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' })}
                </div>
              )}
            </div>
          ))}

          {sections.filter(sectionEnabled).map((s) => {
            const products = resolved.get(s.id) || resolved.get(s.type) || [];
            const title = (lang === 'fr' ? s.titleFr : s.titleEn) || s.titleFr || s.titleEn || s.type;
            return (
              <div key={s.id}>
                <div className="flex items-center gap-1.5 font-bold text-sm">
                  <Icon name={SECTION_TYPE_ICONS[s.type] || 'dashboard_customize'} className="text-[18px]" /> {title}
                  <span className="text-label-sm text-on-surface-variant font-medium">· {translate("max")} {sectionMaxItems(s)}</span>
                </div>
                {products.length === 0 ? (
                  <p className="text-label-md text-on-surface-variant mt-1">
                    {home ? translate("No product resolved for this section yet — tick products into it in the product editor.") : translate("Preview data unavailable — save a change or press Refresh.")}
                  </p>
                ) : (
                  <ul className="mt-1.5 space-y-1">
                    {products.slice(0, Number(sectionMaxItems(s)) || 10).map((p) => (
                      <li key={p.id || p.name} className="flex items-center gap-2 bg-white rounded-lg px-2.5 py-2 text-sm">
                        {(p.imageUrls?.[0] || p.imageUrl)
                          ? <img src={p.imageUrls?.[0] || p.imageUrl} alt="" className="w-9 h-9 rounded-md object-cover shrink-0" />
                          : <span className="w-9 h-9 rounded-md bg-surface-low flex items-center justify-center shrink-0"><Icon name="inventory_2" className="text-[18px] text-on-surface-variant" /></span>}
                        <span className="min-w-0 break-words">{p.name}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
          {sections.filter(sectionEnabled).length === 0 && (
            <p className="text-label-md text-on-surface-variant">{translate("No section is enabled — shoppers would see an empty home page.")}</p>
          )}
        </div>
      </div>
    </aside>
  );
}
