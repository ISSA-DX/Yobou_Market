import { create } from 'zustand';
import { api, setAccessToken, onAuthChange } from './api';
import { getLanguage, hasExplicitLanguageChoice, setLanguage, normalizeLanguage } from './i18n/core';

const THEME_KEY = 'yobou-admin:theme';
const DARK_KEY = 'yobou-admin:dark';
const SESSION_HINT_KEY = 'yobou-admin:has-session'; // boolean only, never a token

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
  const stored = safeGet(THEME_KEY, 'system');
  return ['light', 'dark', 'system'].includes(stored) ? stored : 'system';
}

function applyDark(dark) {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', dark);
  }
}


// The login/settings chooser is the source of truth once the user has
// picked a language explicitly: keep it and sync the profile TO it.
// With no explicit choice, adopt the saved profile language.
function applyProfileLanguage(user) {
  const profile = normalizeLanguage(user?.language);
  if (hasExplicitLanguageChoice()) {
    if (profile && profile !== getLanguage()) {
      api('/api/auth/me', { method: 'PATCH', body: { language: getLanguage() } }).catch(() => {});
    }
  } else if (profile) {
    setLanguage(profile);
  }
}

export const useStore = create((set, get) => ({
  user: null,
  bootDone: false,
  sessionPending: false,
  hasSessionHint: safeGet(SESSION_HINT_KEY, '0') === '1',
  theme: initialTheme(),
  dark: themeToDark(initialTheme(), safeGet(DARK_KEY, '0') === '1'),

  setUser(user) { set({ user }); },
  setBootDone(v) { set({ bootDone: v }); },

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
    // Flip the current look. Cycling light -> system -> dark could
    // appear dead when the system look matched the current one.
    return get()._applyTheme(get().dark ? 'light' : 'dark', true);
  },

  async login(email, password, remember = true) {
    const data = await api('/api/auth/login', { method: 'POST', body: { email, password, remember }, auth: false, timeoutMs: 75000 });
    return get()._adoptSession(data);
  },

  // Admin access is invite-only: key created by the main admin,
  // bound to this email, single-use. Grant activates after the
  // invitee confirms their email address.
  async registerAdmin(name, email, password, key, remember = true) {
    const data = await api('/api/auth/admin-invite/accept', { method: 'POST', body: { name, email, password, key, remember }, auth: false });
    return get()._adoptSession(data);
  },

  _adoptSession(data) {
    if (!data?.accessToken || !data?.user) {
      const err = new Error(data?.error || 'LOGIN_FAILED');
      err.data = data;
      throw err;
    }
    setAccessToken(data.accessToken);
    safeSet(SESSION_HINT_KEY, '1'); set({ hasSessionHint: true, sessionPending: false });
    if (data.user.theme && ['light', 'dark', 'system'].includes(data.user.theme)) {
      get()._applyTheme(data.user.theme, false);
    }
    applyProfileLanguage(data.user);
    set({ user: data.user });
    return data.user;
  },

  async logout() {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch {}
    setAccessToken(null);
    safeSet(SESSION_HINT_KEY, '0');
    set({ user: null, hasSessionHint: false, sessionPending: false });
  },

  // Pull the current user from the server and store it. Used by the
  // preferences page after a PATCH so the in-memory user reflects the
  // saved booleans without a full re-login.
  async refresh() {
    try {
      const { user } = await api('/api/auth/me');
      if (user) set({ user });
    } catch { /* unauth -> leave user alone */ }
  },

  // Called once on boot to restore the session from the refresh cookie.
  // Never block first paint on a sleeping API: after 3.5s the UI is
  // released (login instantly, or a waking skeleton if a session hint
  // exists) while the refresh continues in the background.
  async boot() {
    if (get().bootDone || get()._booting) return;
    set({ _booting: true, sessionPending: true });
    const refresh = (async () => {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 60000);
        const r = await fetch(
          (import.meta.env.VITE_API_BASE || '') + '/api/auth/refresh',
          { method: 'POST', credentials: 'include', signal: ctrl.signal }
        ).finally(() => clearTimeout(timer));
        if (r.ok) {
          const data = await r.json();
          if (data?.accessToken && data?.user) {
            setAccessToken(data.accessToken);
            safeSet(SESSION_HINT_KEY, '1');
            if (data.user.theme && ['light', 'dark', 'system'].includes(data.user.theme)) {
              get()._applyTheme(data.user.theme, false);
            }
            applyProfileLanguage(data.user);
            set({ user: data.user, hasSessionHint: true });
            return;
          }
        }
        if (r.status === 401 || r.status === 403) {
          safeSet(SESSION_HINT_KEY, '0'); set({ hasSessionHint: false });
        }
      } catch { /* offline/slow: keep hint, login still usable */ }
      finally { set({ sessionPending: false, bootDone: true }); }
    })();
    await Promise.race([refresh, new Promise((res) => setTimeout(res, 3500))]);
    set({ bootDone: true });

    applyDark(get().dark);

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

    onAuthChange(({ user }) => set({ user }));
  },
}));