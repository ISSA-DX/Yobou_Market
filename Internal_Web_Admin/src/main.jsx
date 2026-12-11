import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { I18nProvider } from './i18n/react.jsx';
import './styles/index.css';
import './i18n/layout.css';

// basename lets the React Router tree match the URL prefix where this app
// is served:
//   /Yobou_Market/admin  → production (GitHub Pages)
//   /admin                → dev (Vite serves the admin SPA at that path)
//
// The basename is intentionally hard-coded rather than env-driven because
// the admin app is always built standalone and the path is known.
const basename = import.meta.env.PROD ? '/Yobou_Market/admin' : '/admin';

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
