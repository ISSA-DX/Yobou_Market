# Yobou Admin — Cloudflare Pages (free)

Admin website only. API/database stay on Render for now:
`https://yobou-server.onrender.com` (temporary disk — data can still be
wiped; this does not fix hosting persistence).

## Issa one-time setup (Cloudflare account owner must do this)

1. Go to https://dash.cloudflare.com → sign up / log in (free plan).
2. Workers & Pages → Create → Pages → Connect to Git.
3. Authorise Cloudflare GitHub app, select `ISSA-DX/Yobou_Market`.
4. Project name: `yobou-admin`  → URL `https://yobou-admin.pages.dev`
5. Production branch: `main`
6. Build settings:
   - Framework preset: None (or Vite)
   - Root directory: `Internal_Web_Admin`
   - Build command: `npm run build`
   - Build output directory: `dist`
7. Environment variables (Production and Preview):
   - `VITE_BASE_PATH` = `/`
   - `VITE_API_BASE` = `https://yobou-server.onrender.com`
   - `NODE_VERSION` = `20`
8. Save and Deploy. Wait for green deployment.
9. Open exact link: https://yobou-admin.pages.dev/login
   Check desktop layout, refresh on /login, /products, /orders.
10. Render still required for admin access: Render → yobou-server →
    Environment → `BOOTSTRAP_ADMIN_EMAILS=issamaiga438@gmail.com` → Save.
    Then sign in on admin (existing shopping account: sign in, do not
    create admin account — login promotes listed email). Remove the
    Render variable once in and hosting is persistent.

## Already prepared in repo

- `Internal_Web_Admin/public/_redirects`: SPA fallback `/* /index.html 200`
- `Internal_Web_Admin/public/_headers`: immutable asset cache + nosniff
- `Internal_Web_Admin/wrangler.toml`: project `yobou-admin`, output `dist`
- `Internal_Web_Admin/.env.example`: Pages env values above
- Server CORS allows `https://yobou-admin.pages.dev` and preview
  `https://<hash>.yobou-admin.pages.dev`, credentials included.
  No Render `CORS_ORIGIN` change needed for these origins.
- Admin router basename derives from `VITE_BASE_PATH=/` → `/`.

## Verify after deploy

- https://yobou-admin.pages.dev/ and /login show desktop admin, not customer app
- Refresh /products works (SPA fallback)
- Login reaches Render API (first request may take ~30-60s wake-up)
- Preview deployment URL from a PR also logs in (CORS preview allowed)

## Limits (free)

500 builds/month, unlimited static requests/bandwidth, 20,000 files,
25 MiB/file. Far above admin needs.
