import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { I18nProvider } from './i18n/react.jsx';
import './styles/index.css';
import './i18n/layout.css';

// basename lets the React Router tree match the URL prefix where this app
// is served. Derive it from Vite's base (VITE_BASE_PATH) like the partner
// app: /Yobou_Market/admin/ on GitHub Pages, /admin/ in dev/preview, './'
// for a root deployment. Hard-coding the Pages path rendered a blank page
// in every other production deployment.
const rawBasePath = import.meta.env.BASE_URL;
const basename = (() => {
  if (!rawBasePath || rawBasePath === './' || rawBasePath === '.' || rawBasePath === '/') return '/';
  return rawBasePath.replace(/\/$/, '');
})();

ReactDOM.createRoot(document.getElementById('root')).render(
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
