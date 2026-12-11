import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { I18nProvider } from './i18n/react.jsx';
import './styles/index.css';
import './i18n/layout.css';

// basename lets the React Router tree match the URL prefix where this app
// is served. In production each build picks the right prefix via the
// VITE_BASE_PATH env var:
//   ./                   → Capacitor Android APK (set by release-partner-apk.yml,
//                          WebView serves the bundle from https://localhost/
//                          with no URL prefix, so basename is just '/').
//   /Yobou_Market/partner/  → GitHub Pages production build (set by
//                            deploy-web.yml).
//   /partner/            → dev (Vite serves the partner SPA at that path).
//
// React Router's basename must start with '/' (or be undefined) — a bare
// '.' or empty string silently breaks route matching and renders nothing
// to the DOM. So when Vite's `base` is './' (APK) we translate it to '/'
// here instead of letting `.replace(/\/$/, '')` collapse it to '.'.
//
// Vite exposes its `base` as import.meta.env.BASE_URL in every mode, so we
// derive the basename from it. (Dev used to hard-code '/', but vite.config
// serves dev at /partner/ — deep links such as /partner/products or the
// emailed /partner/reset-password link fell through to the catch-all
// redirect and landed on the dashboard.)
const rawBasePath = import.meta.env.BASE_URL;
const basename = (() => {
  if (!rawBasePath || rawBasePath === './' || rawBasePath === '.' || rawBasePath === '/') return '/';
  return rawBasePath.replace(/\/$/, '');
})();

// Defensive: surface JS errors to the screen so a runtime failure (network,
// module load, hydration) never produces a silent blank white wall. The
// pre-JS splash in index.html stays visible as a fallback if even this
// script fails to execute.
window.addEventListener('error', (e) => {
  // eslint-disable-next-line no-console
  console.error('[yobou-partner] window error:', e.error || e.message);
});
window.addEventListener('unhandledrejection', (e) => {
  // eslint-disable-next-line no-console
  console.error('[yobou-partner] unhandled rejection:', e.reason);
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
