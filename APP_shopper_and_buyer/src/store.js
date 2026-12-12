import { create } from 'zustand';
import { api, setAccessToken, onAuthChange, refreshAccessToken } from './api';
import { toast } from './lib/toast';
import { getLanguage, setLanguage as setI18nLanguage, normalizeLanguage, hasExplicitLanguageChoice } from './i18n/core';
import { t as translate } from './i18n/core';

const THEME_KEY = 'yobou:theme';
const DARK_KEY = 'yobou:dark';
const WISHLIST_KEY = 'yobou:wishlist';
const DATA_SAVER_KEY = 'yobou:data-saver';

function safeGet(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : raw;
  } catch {
    return fallback;
  }
}

function safeSet(key, value) {
  try { localStorage.setItem(key, value); } catch {}
}

function safeParse(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed === null ? fallback : parsed;
  } catch {
    return fallback;
  }
}

function readWishlist() {
  const parsed = safeParse(WISHLIST_KEY, []);
  return Array.isArray(parsed) ? parsed : [];
}

function writeWishlist(ids) {
  safeSet(WISHLIST_KEY, JSON.stringify(ids));
}

function systemPrefersDark() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function themeToDark(theme, fallback = false) {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  return systemPrefersDark() || fallback;
}

function initialTheme() {
  // Legacy: if a boolean dark value was stored, migrate it to a theme string.
  const legacyDark = safeGet(DARK_KEY, null);
  if (legacyDark === '1') {
    safeSet(THEME_KEY, 'dark');
    try { localStorage.removeItem(DARK_KEY); } catch {}
    return 'dark';
  }
  if (legacyDark === '0') {
    safeSet(THEME_KEY, 'light');
    try { localStorage.removeItem(DARK_KEY); } catch {}
    return 'light';
  }
  // Default = 'light' (white + blue brand). Users can opt-in to dark via the
  // preferences page. Existing users who explicitly chose 'dark' or 'light'
  // keep their choice — the fallback only applies on first launch.
  const stored = safeGet(THEME_KEY, 'light');
  if (['light', 'dark', 'system'].includes(stored)) return stored;
  return 'light';
}

function applyDark(dark) {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', dark);
  }
}

// v0.3.13 stale-response dedup token. Monotonic per-module id so
// refreshCartCount() can discard older in-flight responses. Lives
// at module scope rather than inside the create() closure because
// the object literal that create() returns can't host a `let` —
// putting it here keeps the dedup state co-located with the store
// and avoids leaking the variable into any future HMR reload.
let cartReqId = 0;

// Session lifecycle singletons. `bootPromise` makes boot() run once per
// page load even though React StrictMode mounts effects twice in dev;
// `guestPromise` makes concurrent ensureGuestSession() callers share one
// POST /api/auth/guest instead of each minting their own guest.
let bootPromise = null;
let guestPromise = null;

export const useStore = create((set, get) => ({
  user: null,
  bootDone: false,
  cartCount: 0,
  theme: initialTheme(),
  dark: themeToDark(initialTheme(), safeGet(DARK_KEY, '0') === '1'),
  wishlist: readWishlist(),
  dataSaver: safeGet(DATA_SAVER_KEY, '0') === '1',
  language: getLanguage(),

  setUser(user) {
    set({ user });
    const profileLang = normalizeLanguage(user?.language);
    if (!profileLang) return;
    if (hasExplicitLanguageChoice()) {
      // The language picked on the login/onboarding/settings screen is
      // the default everywhere. Never let the profile's stored language
      // (server default 'en' for most accounts) overwrite it on login,
      // boot restore, or guest creation — sync the profile to the
      // explicit choice instead so every device agrees.
      const chosen = getLanguage();
      set({ language: chosen });
      if (user && profileLang !== chosen) {
        api('/api/auth/me', { method: 'PATCH', body: { language: chosen } })
          .then((data) => { if (data?.user) set({ user: data.user }); })
          .catch(() => { /* offline: local choice still stands, retried next sign-in */ });
      }
      return;
    }
    // No explicit choice on this device yet: adopt the profile language
    // (returning user on a new device). Device/French-fallback default
    // from i18n/core.js stands when the profile has none.
    get()._applyLanguage(profileLang, false);
  },

  _applyLanguage(language, persist = true) {
    const applied = setI18nLanguage(language, { explicit: persist });
    set({ language: applied });
    if (persist && get().user) {
      return api('/api/auth/me', { method: 'PATCH', body: { language: applied } })
        .then((data) => { if (data?.user) get().setUser(data.user); return applied; });
    }
    return Promise.resolve(applied);
  },

  setLanguage(language, persist = true) {
    return get()._applyLanguage(language, persist);
  },

  setBootDone(v) {
    set({ bootDone: v });
  },

  _applyTheme(theme, persist = true) {
    const dark = themeToDark(theme);
    safeSet(THEME_KEY, theme);
    applyDark(dark);
    set({ theme, dark });
    if (persist && get().user) {
      return api('/api/auth/me', { method: 'PATCH', body: { theme } });
    }
    return Promise.resolve();
  },

  setTheme(theme, persist = true) {
    return get()._applyTheme(theme, persist);
  },

  toggleDark() {
    const nextTheme = get().theme === 'dark' ? 'light' : get().theme === 'light' ? 'system' : 'dark';
    return get()._applyTheme(nextTheme, true);
  },

  toggleWishlist(productId, { silent = false } = {}) {
    const list = get().wishlist;
    const removing = list.includes(productId);
    const next = removing
      ? list.filter((id) => id !== productId)
      : [...list, productId];
    writeWishlist(next);
    set({ wishlist: next });
    if (!silent) {
      if (removing) toast.info(translate("Removed from wishlist"));
      else toast.success(translate("Saved to wishlist"), { action: { label: translate("View"), to: '/wishlist' } });
    }
    return !removing;
  },

  isWishlisted(productId) {
    return get().wishlist.includes(productId);
  },

  setDataSaver(v) {
    safeSet(DATA_SAVER_KEY, v ? '1' : '0');
    set({ dataSaver: v });
  },

  toggleDataSaver() {
    const next = !get().dataSaver;
    safeSet(DATA_SAVER_KEY, next ? '1' : '0');
    set({ dataSaver: next });
  },

  async login(email, password) {
    // Login is safe to retry when a phone briefly loses the API connection
    // (for example while a free hosting instance is waking up).
    const data = await api('/api/auth/login', { method: 'POST', body: { email, password }, auth: false, retryNetwork: true });
    if (!data?.accessToken || !data?.user) {
      const err = new Error(data?.error || 'LOGIN_FAILED');
      err.data = data;
      throw err;
    }
    setAccessToken(data.accessToken);
    if (data.user.theme && ['light', 'dark', 'system'].includes(data.user.theme)) {
      get()._applyTheme(data.user.theme, false);
    }
    get().setUser(data.user);
    return data.user;
  },

  async register(payload) {
    const data = await api('/api/auth/register', { method: 'POST', body: payload, auth: false });
    if (!data?.accessToken || !data?.user) {
      const err = new Error(data?.error || 'REGISTER_FAILED');
      err.data = data;
      throw err;
    }
    setAccessToken(data.accessToken);
    get().setUser(data.user);
    return data.user;
  },

  async logout() {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch {}
    setAccessToken(null);
    // Set user=null FIRST so App.jsx's ProtectedRoute guard instantly
    // routes to /login, THEN flip the theme — the Login screen mounts
    // already in light mode with zero whitewash flash on the previous
    // screen. (Reversed order would briefly render the home/cart in
    // light theme before the route guard fires, reading as a bug.)
    set({ user: null, cartCount: 0 });
    get()._applyTheme('light', false);
  },

  async updateProfile(payload) {
    const data = await api('/api/auth/me', { method: 'PATCH', body: payload });
    if (!data?.user) throw new Error(data?.error || 'UPDATE_FAILED');
    if (data.user.theme && data.user.theme !== get().theme) {
      get()._applyTheme(data.user.theme, false);
    }
    get().setUser(data.user);
    return data.user;
  },

  async updatePreferences(payload) {
    return get().updateProfile(payload);
  },

  // v0.3.13 stale-response dedup (see module-scope `let cartReqId`
  // at the top of this file). MobileShell's user-change useEffect
  // and quickAdd's explicit post-add call fire in parallel — the
  // EARLIER (empty-cart) response can resolve after the LATER
  // (populated-cart) one and overwrite the count back to 0, leaving
  // the badge empty even though the item is on the server. Only
  // the newest call's response may write to zustand.
  async refreshCartCount() {
    // Concurrent callers (shell, cart page, add-to-cart) share the GET via
    // api()'s in-flight de-duplication; cartReqId still guarantees only the
    // newest response writes the badge.
    const myId = ++cartReqId;
    const user = get().user;
    // Guests have a server-side User row (created via /api/auth/guest)
    // and a valid access token, so /api/cart works for them too. The
    // ensureGuestSession helper handles the silent-signin if no user
    // is in zustand yet (e.g. boot just finished with no refresh cookie).
    if (!user) {
      const ensured = await get().ensureGuestSession();
      if (!ensured) {
        if (myId === cartReqId) set({ cartCount: 0 });
        return;
      }
    }
    try {
      const { items } = await api('/api/cart');
      if (myId !== cartReqId) return; // stale — newer call took over
      set({ cartCount: items.reduce((s, i) => s + i.quantity, 0) });
    } catch {
      if (myId === cartReqId) set({ cartCount: 0 });
    }
  },

  // Mint a silent guest user on the server so anonymous shoppers can
  // hit any auth-gated route (/api/cart, /api/orders, /api/checkout)
  // without an account. The server stores the resulting refresh token
  // in a cookie so subsequent page loads stay signed in as the same
  // guest. Idempotent — calling this when a real user is already
  // signed in is a no-op.
  async ensureGuestSession() {
    // Never decide "nobody is signed in" before boot has restored the
    // session — that race used to mint a new guest on every page load
    // that touched the cart, wiping the previous guest's cart.
    await get().boot();
    if (get().user) return get().user;
    if (!guestPromise) {
      guestPromise = (async () => {
        try {
          // The server returns the CURRENT session if one exists, so this
          // can never replace a live guest or account.
          const data = await api('/api/auth/guest', { method: 'POST', auth: false });
          if (!data?.accessToken || !data?.user) return null;
          setAccessToken(data.accessToken);
          get().setUser(data.user);
          return data.user;
        } catch {
          return null;
        } finally {
          guestPromise = null;
        }
      })();
    }
    return guestPromise;
  },

  // Called once on boot to restore the session from the refresh cookie.
  boot() {
    if (!bootPromise) bootPromise = get()._boot();
    return bootPromise;
  },

  async _boot() {
    // Pre-auth theme is ALWAYS light so the Sign-In / Register /
    // AppleConfirm / GooglePicker screens are predictably bright.
    // After the refresh resolves with a valid user, their stored theme
    // takes over — see below.
    if (!get().user) {
      get()._applyTheme('light', false);
    }
    // Subscribe first so the refresh below (and any later background
    // refresh) keeps zustand's user in sync.
    onAuthChange(({ user }) => set({ user }));
    try {
      // Shared with api()'s 401 handler, so a page request that 401s
      // while boot is refreshing waits for this one instead of firing a
      // second refresh.
      const data = await refreshAccessToken();
      if (data?.user) {
        if (data.user.theme && ['light', 'dark', 'system'].includes(data.user.theme)) {
          get()._applyTheme(data.user.theme, false);
        }
        get().setUser(data.user);
      }
    } catch { /* no session — the shopper browses anonymously until a guest is needed */ }

    applyDark(get().dark);

    // Keep dark mode in sync when the user changes OS theme while on 'system'.
    if (typeof window !== 'undefined' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const handler = () => {
        if (get().theme === 'system') {
          set({ dark: themeToDark('system') });
          applyDark(get().dark);
        }
      };
      if (mq.addEventListener) mq.addEventListener('change', handler);
      else if (mq.addListener) mq.addListener(handler);
    }

    set({ bootDone: true });
    // The cart badge loads once MobileShell sees the user (refreshCartCount
    // is de-duplicated), so boot doesn't fetch the cart itself.
  },
}));
