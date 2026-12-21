import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { I18nProvider } from './i18n/react.jsx';
import './styles/index.css';
import './i18n/layout.css';
import './styles/motion.css';
import { enableMotion } from './lib/motion';

// Before the first paint, so revealed sections never flash in then hide.
enableMotion();

// basename lets the React Router tree match the URL prefix where this app
// is served. In production each build picks the right prefix via the
// VITE_BASE_PATH env var:
//   ./                   → Capacitor Android APK (set by release-apk.yml,
//                          WebView serves the bundle from https://localhost/
//                          with no URL prefix, so basename is just '/').
//   /Yobou_Market/       → GitHub Pages customer app (default if env unset,
//                          set explicitly by deploy-web.yml).
//   /Yobou_Market/web/   → web-version (built from Web_Version_APP).
//
// React Router's basename must start with '/' (or be undefined) — a bare
// '.' or empty string silently breaks route matching and renders nothing
// to the DOM. So when Vite's `base` is './' (APK) we translate it to '/'
// here instead of letting `.replace(/\/$/, '')` collapse it to '.'.
//
// In dev (vite dev) the Vite server still serves at root, so we use '/'.
// Web_Version_APP re-exports this file from its own src/, so it inherits
// the basename logic below.
const rawBasePath = import.meta.env.VITE_BASE_PATH;
const basename = (() => {
  if (!import.meta.env.PROD) return '/';
  if (!rawBasePath || rawBasePath === './' || rawBasePath === '.') return '/';
  return rawBasePath.replace(/\/$/, '');
})();

// Restore SPA deep link bounced via a static redirect page (GitHub Pages
// has no rewrite; e.g. public/assistant-vocal/index.html).
try {
  const redirect = sessionStorage.getItem('yobou-redirect');
  if (redirect) {
    sessionStorage.removeItem('yobou-redirect');
    window.history.replaceState(null, '', `${basename === '/' ? '' : basename}${redirect}`);
  }
} catch { /* private mode */ }

// Defensive: surface JS errors to the screen so a runtime failure (network,
// module load, hydration) never produces a silent blank white wall. The
// pre-JS splash in index.html stays visible as a fallback if even this
// script fails to execute.
window.addEventListener('error', (e) => {
  // eslint-disable-next-line no-console
  console.error('[yobou] window error:', e.error || e.message);
});
window.addEventListener('unhandledrejection', (e) => {
  // eslint-disable-next-line no-console
  console.error('[yobou] unhandled rejection:', e.reason);
});

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <BrowserRouter basename={basename}>
      <I18nProvider><App /></I18nProvider>
    </BrowserRouter>
  </React.StrictMode>
);

// Signal boot synchronously — rAF does not fire in background tabs,
// which previously left the error overlay stuck over a working app.
// The watchdog timer itself lives in index.html (stage-2), so it
// still fires if this bundle fails to load at all.
function markBooted() {
  document.documentElement.setAttribute('data-yobou-booted', 'true');
  document.documentElement.removeAttribute('data-yobou-stuck');
  if (window.__yobouBootTimer) clearTimeout(window.__yobouBootTimer);
}
markBooted();
