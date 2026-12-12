// Yobou i18n runtime (stage 3).
//
// Source-string keys (gettext style): UI code calls t('Add to cart') and
// the French catalogue maps that exact English source to French. This
// keeps fallback behaviour safe by construction — a missing French entry
// renders the English source, never a raw key — and makes coverage
// measurable by comparing catalogues. The nested namespaces shipped in
// PR #6 (fr.json: nav/cart/checkout/…) are preserved and also reachable
// via dotted keys, e.g. t('nav.cart').
//
// Language choice: persisted in localStorage, applied instantly by
// I18nProvider remounting the tree (see react.jsx), and synced to the
// user profile by the store/settings screens when signed in.
import en from './en.json';
import fr from './fr.json';

// One-line config: first-launch fallback when the device language is
// neither French nor English. Issa to confirm (Mali market default).
export const DEFAULT_LANGUAGE = 'fr';
export const SUPPORTED_LANGUAGES = [
  { code: 'fr', name: 'Français' },
  { code: 'en', name: 'English' },
];
const STORAGE_KEY = 'yobou:language';
// Set when the user explicitly picks a language (login / onboarding /
// settings chooser). An explicit choice is the single source of truth:
// it must never be overwritten by the server profile's stored language
// on login, boot session restore, or guest-session creation — instead
// the profile is synced TO the explicit choice (see store.js setUser).
const EXPLICIT_KEY = 'yobou:language-explicit';
const catalogues = { en, fr };
const listeners = new Set();

export function normalizeLanguage(value) {
  const code = String(value || '').toLowerCase().split('-')[0];
  return code === 'fr' || code === 'en' ? code : null;
}

function deviceLanguage() {
  try {
    const candidates = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const candidate of candidates) {
      const code = normalizeLanguage(candidate);
      if (code) return code;
    }
  } catch { /* non-browser (tests) */ }
  return null;
}

function initialLanguage() {
  try {
    const stored = normalizeLanguage(localStorage.getItem(STORAGE_KEY));
    if (stored) return stored;
  } catch { /* storage unavailable */ }
  return deviceLanguage() || DEFAULT_LANGUAGE;
}

let currentLanguage = initialLanguage();

function applyDocumentLanguage() {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = currentLanguage;
  }
}
applyDocumentLanguage();

export function getLanguage() {
  return currentLanguage;
}

export function getLocale(language = currentLanguage) {
  return language === 'fr' ? 'fr-FR' : 'en-US';
}

export function hasExplicitLanguageChoice() {
  try {
    return localStorage.getItem(EXPLICIT_KEY) === '1'
      && normalizeLanguage(localStorage.getItem(STORAGE_KEY)) !== null;
  } catch {
    return false;
  }
}

export function setLanguage(value, { persist = true, explicit = false } = {}) {
  const next = normalizeLanguage(value);
  if (!next) return currentLanguage;
  const changed = next !== currentLanguage;
  currentLanguage = next;
  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, next);
      if (explicit) localStorage.setItem(EXPLICIT_KEY, '1');
    } catch { /* ignore */ }
  }
  applyDocumentLanguage();
  if (changed) {
    for (const listener of [...listeners]) {
      try { listener(next); } catch { /* listener errors must not break switching */ }
    }
  }
  return currentLanguage;
}

export function subscribeLanguage(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function lookup(catalogue, key) {
  if (!catalogue) return undefined;
  if (catalogue.strings && Object.prototype.hasOwnProperty.call(catalogue.strings, key)) {
    return catalogue.strings[key];
  }
  // Dotted namespace keys from PR #6, e.g. t('nav.cart').
  let node = catalogue;
  for (const part of String(key).split('.')) {
    if (!node || typeof node !== 'object') return undefined;
    node = node[part];
  }
  return typeof node === 'string' ? node : undefined;
}

function interpolate(template, vars) {
  if (!vars) return template;
  return String(template).replace(/\{(\w+)\}/g, (match, name) => (
    vars[name] === undefined || vars[name] === null ? match : String(vars[name])
  ));
}

/**
 * Translate a source string (or dotted namespace key).
 * t('Add to cart'), t('{count} items', { count: 3 }),
 * t('nav.cart'), t('cart.subtotal', { count: 2 })
 * Plural: if vars.count === 1 and a `${key}_one` entry exists it wins;
 * count !== 1 prefers `${key}_other` when present.
 */
export function t(key, vars) {
  const catalogue = catalogues[currentLanguage];
  let template;
  if (vars && typeof vars.count === 'number') {
    template = lookup(catalogue, vars.count === 1 ? `${key}_one` : `${key}_other`);
  }
  if (template === undefined) template = lookup(catalogue, key);
  if (template === undefined && currentLanguage !== 'en') template = lookup(en, key);
  if (template === undefined) template = key;
  return interpolate(template, vars);
}

export function formatDate(value, options) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(getLocale(), options || { dateStyle: 'medium' }).format(date);
}

export function formatNumber(value, options) {
  return new Intl.NumberFormat(getLocale(), options).format(Number(value) || 0);
}

export function formatRelativeTime(value) {
  const date = value instanceof Date ? value : new Date(value);
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const abs = Math.abs(seconds);
  const [amount, unit] = abs < 60 ? [seconds, 'second']
    : abs < 3600 ? [Math.round(seconds / 60), 'minute']
    : abs < 86400 ? [Math.round(seconds / 3600), 'hour']
    : [Math.round(seconds / 86400), 'day'];
  try {
    return new Intl.RelativeTimeFormat(getLocale(), { numeric: 'auto' }).format(amount, unit);
  } catch {
    return formatDate(date);
  }
}
