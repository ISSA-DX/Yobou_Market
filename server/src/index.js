require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const cookieParser = require('cookie-parser');
const compression = require('compression');
// Read the version directly from package.json so /api/health can't
// drift from the truth after the next `npm version bump`.
const { version: SERVER_VERSION } = require('../package.json');

const authRoutes = require('./auth/routes');
const productsRoutes = require('./routes/products');
const productChangesRoutes = require('./routes/productChanges');
const cartRoutes = require('./routes/cart');
const ordersRoutes = require('./routes/orders');
const vendorOrdersRoutes = require('./routes/vendorOrders');
const vendorAnalyticsRoutes = require('./routes/vendorAnalytics');
const vendorsRoutes = require('./routes/vendors');
const adminRoutes = require('./routes/admin');
const refundsRoutes = require('./routes/refunds');
const addressesRoutes = require('./routes/addresses');
const paymentsRoutes = require('./routes/payments');
const categoriesRoutes = require('./routes/categories');
const eventsRoutes = require('./routes/events');
const reviewsRoutes = require('./routes/reviews');
const deliveriesRoutes = require('./routes/deliveries');
const driverRoutes = require('./routes/driver');
const financeRoutes = require('./routes/finance');
const couponsRoutes = require('./routes/coupons');
const { rateLimit } = require('./lib/rateLimit');
const { securityHeaders } = require('./lib/securityHeaders');

const app = express();

// Behind a reverse proxy (Render, Railway, Fly, nginx), trust X-Forwarded-*
// so req.ip, rate limiters, and security middleware see the real client IP.
// `trust proxy` also tells Express to honor X-Forwarded-Proto, which in
// turn lets helmet's HSTS header only fire when the request is actually
// HTTPS (preventing a stale HSTS cache on a dev http instance). Required
// for Render — without this, every request looks like 127.0.0.1.
app.set('trust proxy', 1);

// Security headers — applied to every request, before routing.
app.use(securityHeaders);

const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || './uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// CORS — accept the dev origins, the bundled-into-API admin SPA, any
// localhost/127.0.0.1 origin (handles emulators, LAN testing, and the
// single-host prod layout where the API serves the SPAs itself), the
// Capacitor/Ionic mobile WebView schemes, and the GitHub Pages origin for
// the deployed pilot web apps. Anything else must be allow-listed via the
// CORS_ORIGIN env var (comma-separated).
//
// IMPORTANT: a rejected origin returns a structured 403 (with a JSON body
// the client can render), NOT a 500. Earlier versions threw inside the
// `cors` library and Express turned the throw into a generic 500, which
// surfaced on the client as the unhelpful "Something went wrong" — masking
// the real cause (an unlisted origin).
const ALLOWED_ORIGINS = new Set([
  'http://localhost:5173',                  // shopper web (dev)
  'http://127.0.0.1:5173',
  'http://localhost:5174',                  // admin web (dev)
  'http://127.0.0.1:5174',
  'http://localhost:5175',                  // web-only shopper build (dev)
  'http://127.0.0.1:5175',
  'http://localhost:5176',                  // partner (vendor) web (dev)
  'http://127.0.0.1:5176',
  'http://localhost:4000',                  // admin SPA served by the API itself in single-host prod
  'http://127.0.0.1:4000',
  'http://localhost',
  'http://127.0.0.1',
  'https://localhost',                      // Capacitor's Android WebView scheme
  'capacitor://localhost',                  // Capacitor iOS + generic
  'ionic://localhost',                      // Ionic WebView fallback
  // GitHub Pages origin for the deployed pilot. Subpaths under this host
  // (/Yobou_Market/, /Yobou_Market/admin/) share the same origin so they're
  // covered by the single entry below.
  'https://issa-dx.github.io',
  'https://yobou-admin.pages.dev',          // Cloudflare Pages admin (production)
  ...(process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean) : []),
]);

// Localhost-ish origin = dev convenience. Lets emulators (`http://10.0.2.2:*`
// on Android Studio), LAN IPs (`http://192.168.x.x:*` for testing the APK on
// a phone over Wi-Fi), and any custom port just work without re-deploying.
function isLocalishOrigin(origin) {
  if (!origin) return false;
  let u;
  try { u = new URL(origin); } catch { return false; }
  const httpish = u.protocol === 'http:' || u.protocol === 'https:';
  if (!httpish) return false;
  const host = u.hostname;
  // Loopback names + the Android emulator host alias + RFC1918 LAN ranges.
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '10.0.2.2') return true;
  // 192.168.0.0/16, 10.0.0.0/8, 172.16.0.0/12 — common LAN ranges for phone-on-Wi-Fi testing.
  const parts = host.split('.').map(Number);
  if (parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 10) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  }
  return false;
}

function isOriginAllowed(origin) {
  if (!origin) return true;            // no Origin header — same-origin or native client, allow
  if (ALLOWED_ORIGINS.has(origin)) return true;
  // Cloudflare Pages preview deployments: <hash>.yobou-admin.pages.dev
  try {
    const u = new URL(origin);
    if (u.protocol === 'https:' && u.hostname.endsWith('.yobou-admin.pages.dev')) return true;
  } catch { /* fall through */ }
  // LAN/loopback convenience origins are dev/test only: in production
  // (or when NODE_ENV is unset) they must not receive credentialed CORS,
  // otherwise any site on a user's LAN could call the API with cookies.
  if ((process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test') && isLocalishOrigin(origin)) return true;
  return false;
}

// Custom CORS middleware (replaces the `cors` package). It always answers
// preflight cleanly, never throws, and never returns 500. Disallowed origins
// get a 403 with a JSON body that names the unlisted origin so the operator
// knows exactly what to add to CORS_ORIGIN.
app.use((req, res, next) => {
  const origin = req.headers.origin;
  const allowed = isOriginAllowed(origin);

  // Always advertise CORS so the browser sees our policy up front.
  if (allowed && origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }

  if (req.method === 'OPTIONS') {
    // Preflight — answer immediately so the browser can finish the handshake.
    if (!allowed) {
      return res.status(403).json({
        error: 'CORS_BLOCKED',
        message: `Origin "${origin || '(none)'}" is not allowed. Add it to CORS_ORIGIN in server/.env (comma-separated).`,
      });
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    // Capacitor WebViews can add cache directives to cross-origin requests
    // when fetch() is called with cache: 'no-store'. Allow them on preflight
    // so Android devices do not surface a misleading generic network error.
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Cache-Control, Pragma, Idempotency-Key');
    res.setHeader('Access-Control-Max-Age', '86400');
    return res.status(204).end();
  }

  // Real (non-preflight) request — if disallowed, send a clean 403 only on
  // /api/* (so static SPA assets keep working for cross-origin embedding).
  if (!allowed && origin && req.path.startsWith('/api/')) {
    return res.status(403).json({
      error: 'CORS_BLOCKED',
      message: `Origin "${origin}" is not allowed. Add it to CORS_ORIGIN in server/.env (comma-separated).`,
    });
  }

  next();
});
// IMPORTANT: Stripe webhook MUST be mounted BEFORE express.json()
// so the raw request body survives for Stripe's signature
// verification. The /api/payments router below applies requireAuth
// to the auth-gated routes (PaymentMethod CRUD, /intent); the
// webhook handler itself does its own checks via the Stripe SDK.
app.post(
  '/api/payments/webhook',
  express.raw({ type: 'application/json' }),
  require('./routes/payments').webhookHandler
);

app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

// Static uploads — user-supplied files, served defensively:
// nosniff stops MIME confusion, CSP sandbox neutralises any legacy
// script-bearing file (e.g. an SVG uploaded before hardening),
// disposition inline keeps <img> working.
app.use('/uploads', express.static(UPLOAD_DIR, {
  index: false,
  setHeaders: (res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "sandbox");
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  },
}));

// Static public assets (privacy policy, terms, robots.txt)
const publicDir = path.resolve(__dirname, '../public');
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir));
}

// Health — extended to include version (sourced from package.json) +
// uptime so uptime monitors can scrape a single endpoint and so the
// frontend can show a heartbeat that doesn't lie after a version bump.
app.get('/api/health', (_req, res) =>
  res.json({
    ok: true,
    version: SERVER_VERSION,
    uptime: Math.round(process.uptime()),
    time: new Date().toISOString(),
  })
);

// Rate limits (in-memory; swap for Redis in multi-instance production).
// Per IP — and in Mali many phones share one carrier IP — so these only
// cover the actions worth slowing down. Session refresh, "who am I",
// order lists and tracking polls are not limited: counting them locked
// whole neighbourhoods (and busy partners) out after a few page loads.
// Sign-in, sign-up, guest and reset routes carry their own limits in
// auth/routes.js.
const only = (match, limiter) => (req, res, next) => (match(req) ? limiter(req, res, next) : next());
const passwordRateLimit = only(
  (req) => (req.method === 'POST' && req.path === '/change-password') || (req.method === 'PATCH' && req.path === '/me'),
  rateLimit({ category: 'password', windowMs: 15 * 60_000, maxRequests: 30 }),
);
const orderRateLimit = only(
  (req) => req.method === 'POST' && req.path === '/',
  rateLimit({ category: 'orders', windowMs: 60_000, maxRequests: 30 }),
);
const paymentRateLimit = only(
  (req) => req.method !== 'GET',
  rateLimit({ category: 'payments', windowMs: 60_000, maxRequests: 15 }),
);

// Routes
app.use('/api/auth', passwordRateLimit, authRoutes);
app.use('/api/products', productsRoutes);
app.use('/api/product-changes', productChangesRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRateLimit, ordersRoutes);
app.use('/api/orders/vendor', vendorOrdersRoutes);
app.use('/api/vendor', vendorAnalyticsRoutes);
app.use('/api/vendor', require('./routes/vendorOperations'));
app.use('/api/vendors', vendorsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/admin', deliveriesRoutes);
app.use('/api/admin', financeRoutes.adminRouter);
app.use('/api/vendor', financeRoutes.vendorRouter);
app.use('/api/coupons', couponsRoutes);
app.use('/api/driver', driverRoutes);
app.use('/api/refunds', refundsRoutes);
app.use('/api/addresses', addressesRoutes);
app.use('/api/payments', paymentRateLimit, paymentsRoutes);
app.use('/api/categories', categoriesRoutes);
app.use('/api', eventsRoutes);
// Mounted after /api/products so the products router's `/` list and
// `/:id` single-product routes still win. Reviews has no overlap with
// any product route, so it picks up `/products/:id/reviews` and
// `/reviews/:id` cleanly.
app.use('/api', reviewsRoutes);
// Category merchandising: store + collection pages, campaign banners,
// curated collections (routes/merch.js). Mounted after the other
// /api/admin and /api/vendor routers.
const merchRoutes = require('./routes/merch');
app.use('/api', merchRoutes.publicRouter);
app.use('/api/admin', merchRoutes.adminRouter);
app.use('/api/vendor', merchRoutes.vendorRouter);
// Home page sections + deals (routes/home.js): public GET /api/home,
// admin CRUD under /api/admin/home-sections, /deals, /categories.
const homeRoutes = require('./routes/home');
app.use('/api', homeRoutes.publicRouter);
app.use('/api/admin', homeRoutes.adminRouter);
// Bambara voice shopping (routes/voice.js).
app.use('/api/voice', require('./routes/voice'));
// Search by photo (routes/visualSearch.js).
const visualSearchRoutes = require('./routes/visualSearch');
app.use('/api', visualSearchRoutes.publicRouter);
app.use('/api/admin', visualSearchRoutes.adminRouter);
app.use('/api/vendor', visualSearchRoutes.vendorRouter);

// Serve the built React apps in production (single-deploy mode).
// The shopper portal has two build targets: APP_shopper_and_buyer (the Capacitor /
// Android APK source, whose Vite build also works as a web SPA) and Web_Version_APP
// (browser-only build of the same source). The API prefers the APK build since
// that's what the Play Store uses; if it's missing, fall back to the web build.
const shopperDist = path.resolve(__dirname, '../../APP_shopper_and_buyer/dist');
const webDist = path.resolve(__dirname, '../../Web_Version_APP/dist');
const adminDist = path.resolve(__dirname, '../../Internal_Web_Admin/dist');
const partnerDist = path.resolve(__dirname, '../../Partner_Web_Vendor/dist');
const clientDist = fs.existsSync(shopperDist) ? shopperDist : webDist;

// Partner (vendor) SPA — served at /partner/* (also serves /partner as index.html).
if (fs.existsSync(partnerDist)) {
  app.use('/partner', express.static(partnerDist));
  app.get('/partner', (_req, res) => res.sendFile(path.join(partnerDist, 'index.html')));
  app.get('/partner/*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(partnerDist, 'index.html'));
  });
}

// Admin SPA — served at /admin/* (also serves /admin as index.html).
if (fs.existsSync(adminDist)) {
  app.use('/admin', express.static(adminDist));
  app.get('/admin', (_req, res) => res.sendFile(path.join(adminDist, 'index.html')));
  app.get('/admin/*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(adminDist, 'index.html'));
  });
}

// Shopper SPA — serves everything else.
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// 404 handler for unknown API routes.
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'NOT_FOUND' });
});

// Error handler — production-safe. In dev we surface the real
// err.message + a small stack slice so the terminal is useful; in
// production we only log to the server console and return a
// generic 500 body so we never leak Prisma error messages,
// internal paths, or schema details to the public.
app.use((err, _req, res, _next) => {
  // Client-side body errors are 4xx, not 500s.
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'INVALID_JSON' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'PAYLOAD_TOO_LARGE' });
  }
  console.error('[server error]', err);
  const isDev = process.env.NODE_ENV === 'development'; // debug/stack only when explicitly in dev
  res.status(500).json({
    error: 'INTERNAL',
    message: isDev ? err.message : 'An internal server error occurred',
    ...(isDev && err.stack ? { stack: err.stack.split('\n').slice(0, 8).join('\n') } : {}),
  });
});

const port = Number(process.env.PORT || 4000);
if (require.main === module) {
  app.listen(port, () => {
    console.log(`[yobou] api listening on http://localhost:${port}`);
  });
  // Pre-compute photo-search fingerprints once the server has settled.
  setTimeout(() => require('./lib/visualSearch').warmInBackground(), 10_000).unref();
}

module.exports = app;
