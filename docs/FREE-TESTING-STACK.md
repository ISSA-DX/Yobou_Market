# Yobou — free testing stack (pilot only, approved by Issa 2026-12-15)

No money invested yet. This stack is for **testing/pilot**, not a
production launch with real cash: free tiers sleep, have quotas, and
can change terms. Revisit paid hosting before real customers.

| Layer | Service | Notes |
|---|---|---|
| Admin web | Cloudflare Pages `yobou-admin.pages.dev` | Already live |
| Customer web | GitHub Pages (current) | Move to Cloudflare Pages later if wanted |
| API | Render free `yobou-server` | Sleeps when idle (cold start) |
| Database | **Neon free Postgres** | Replaces ephemeral SQLite — accounts/orders survive redeploys |
| Photos | **Cloudflare R2 free** | `STORAGE_PROVIDER=r2`, wired in `server/src/lib/storage.js` |
| Email | **Brevo free SMTP** (or any free SMTP) | Verification + reset + order mail via `SMTP_URL` |

## Accounts Issa must create himself (login approval — Muse cannot sign up for him)

1. **Neon** (neon.tech) — sign in with GitHub/Google → create project
   `yobou` → copy the **pooled** connection string (`DATABASE_URL`,
   host contains `-pooler`) and the **direct** one (`DIRECT_URL`).
2. **Cloudflare R2** (already has Cloudflare) — R2 → create bucket
   `yobou-photos` → enable public access (r2.dev subdomain or custom
   domain) → Manage R2 API Tokens → create token with Object Read &
   Write on that bucket. Note: Account ID, Access Key ID, Secret
   Access Key, public base URL.
3. **Brevo** (brevo.com) free — SMTP & API → SMTP key. Sender domain
   verification (SPF/DKIM) needs a domain Issa owns; until then use a
   verified single sender and expect spam-folder risk.

Secrets go **only** into Render → yobou-server → Environment. Never in
chat, never in git.

## Render environment variables

```
DATABASE_URL=postgresql://…-pooler…/yobou?sslmode=require
DIRECT_URL=postgresql://…/yobou?sslmode=require
MAIN_ADMIN_EMAIL=issamaiga438@gmail.com
STORAGE_PROVIDER=r2
R2_ACCOUNT_ID=…
R2_BUCKET=yobou-photos
R2_ACCESS_KEY_ID=…
R2_SECRET_ACCESS_KEY=…
R2_PUBLIC_BASE_URL=https://pub-….r2.dev
SMTP_URL=smtps://<brevo-login>:<smtp-key>@smtp-relay.brevo.com:465
MAIL_FROM="Yobou <no-reply@…>"
ADMIN_URL=https://yobou-admin.pages.dev/
SHOPPER_URL=https://issa-dx.github.io/Yobou_Market/
DELIVERY_CODE_SECRET=<long random string>
```

Remove `BOOTSTRAP_ADMIN_EMAILS` once `MAIN_ADMIN_EMAIL` is set and Issa
has claimed MAIN (verified email + login). It no longer promotes
anyone by itself.

## Switching Prisma SQLite → Neon Postgres (one-time, at deploy)

The repo schema stays `sqlite` so local tests keep working. For the
Neon deploy, in a dedicated change:

1. `server/prisma/schema.prisma`: `provider = "postgresql"`,
   `url = env("DATABASE_URL")`, add `directUrl = env("DIRECT_URL")`.
2. `npx prisma migrate deploy` against Neon (or `db push` for the
   first pilot sync), then verify `/api/health`.
3. Add the Postgres partial unique index for single MAIN:
   `CREATE UNIQUE INDEX one_main_admin ON "AdminGrant" (tier) WHERE tier='MAIN' AND status='ACTIVE';`
4. Existing SQLite pilot data is **not** migrated automatically —
   catalogue was 1 zero-price product; start clean on Neon, Issa
   re-registers, verifies email, claims MAIN on login.

`render.neon.yaml` is a template only (Render reads `render.yaml`);
do not rename it until the Neon variables above are set and verified
on a staging service first.

## Verification checklist after accounts exist

- [ ] Register customer → verification email arrives → link confirms
- [ ] Issa registers main email → verifies → login shows ADMIN, MAIN grant exists
- [ ] MAIN creates invite → delegate accepts key → verifies → admin access; revoke works
- [ ] Add product with photo → photo URL is R2 public URL, survives Render redeploy
- [ ] COD order with phone/quartier → assign courier → customer sees 6-digit code
- [ ] Redeploy Render → accounts/products/orders still there (Neon persistence)
