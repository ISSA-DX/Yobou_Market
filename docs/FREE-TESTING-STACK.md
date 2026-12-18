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
| Photos | **Neon Object Storage** (S3-compatible) | `STORAGE_PROVIDER=s3`, wired in `server/src/lib/storage.js` |
| Email | **Brevo free SMTP** | Verification + reset + order mail via `SMTP_URL` |

> Photos were first planned on Cloudflare R2, but R2 activation
> requires a payment card, which Issa declined (2026-12-18). Neon
> Object Storage needs no card: 5 GB free per project, same project
> and region as the database. The `r2` provider stays in the code if
> R2 is ever wanted later.

## Accounts — status 2026-12-18 (all created, no card anywhere)

1. **Neon** ✅ — project `yobou`, Frankfurt (`eu-central-1`),
   PostgreSQL 18, database `yobou`. Pooled + direct connection strings
   exist (copy into Render only).
2. **Neon Object Storage** ✅ — bucket `yobou-photos`, public-read,
   endpoint
   `https://br-frosty-cell-bgegky0a.storage.c-9.eu-central-1.aws.neon.tech`,
   region `eu-central-1`. S3 access key/secret exist in the Neon
   console (Connect → Storage), masked.
3. **Brevo** ✅ — free account, sender `Yobou <issamaiga438@gmail.com>`
   verified, SMTP host `smtp-relay.brevo.com:587`, login
   `c9538c001@smtp-brevo.com`, SMTP key "Yobou pilot" generated
   (expires 2027-12-18). Sender domain verification (SPF/DKIM) needs a
   domain Issa owns; until then the verified single sender is used and
   some mail may land in spam.

Secrets go **only** into Render → yobou-server → Environment. Never in
chat, never in git. The Brevo key dialog shows the key once — copy it
straight into Render; if it is lost, generate a new key in Brevo.

## Render environment variables (exact list at deploy)

```
DATABASE_URL=postgresql://…-pooler…/yobou?sslmode=require
DIRECT_URL=postgresql://…/yobou?sslmode=require
MAIN_ADMIN_EMAIL=issamaiga438@gmail.com
STORAGE_PROVIDER=s3
S3_ENDPOINT=https://br-frosty-cell-bgegky0a.storage.c-9.eu-central-1.aws.neon.tech
S3_BUCKET=yobou-photos
S3_REGION=eu-central-1
S3_ACCESS_KEY_ID=…            (Neon console → Connect → Storage)
S3_SECRET_ACCESS_KEY=…        (same place, masked)
S3_PUBLIC_BASE_URL=https://br-frosty-cell-bgegky0a.storage.c-9.eu-central-1.aws.neon.tech/yobou-photos
SMTP_URL=smtps://c9538c001@smtp-brevo.com:<brevo-smtp-key>@smtp-relay.brevo.com:465
MAIL_FROM="Yobou <issamaiga438@gmail.com>"
ADMIN_URL=https://yobou-admin.pages.dev/
SHOPPER_URL=https://issa-dx.github.io/Yobou_Market/
DELIVERY_CODE_SECRET=<long random string>
JWT_ACCESS_SECRET=<long random string>
JWT_REFRESH_SECRET=<long random string>
SEED_DEMO_ACCOUNTS=0
ALLOW_LOCAL_ORIGINS=0
NODE_ENV=production
```

`S3_PUBLIC_BASE_URL` may be omitted (it defaults to
`S3_ENDPOINT/S3_BUCKET`), but setting it explicitly keeps the public
photo URL obvious. Remove `BOOTSTRAP_ADMIN_EMAILS` once
`MAIN_ADMIN_EMAIL` is set and Issa has claimed MAIN (verified email +
login). It no longer promotes anyone by itself. Also remove the old
SQLite `DATABASE_URL=file:…` / `UPLOAD_DIR` fallbacks if present.

## Prisma SQLite → Neon Postgres (implemented, least-breaking path)

The committed `server/prisma/schema.prisma` stays `sqlite`, so local
dev and the test suite are unchanged. The Postgres schema is derived
mechanically — never hand-edited, never committed:

- `server/scripts/make-postgres-schema.js` writes
  `prisma/schema.postgres.prisma` (provider `postgresql` +
  `directUrl = env("DIRECT_URL")`). Models use no SQLite-only types,
  so the derived schema is valid Postgres as-is.
- Build (see `render.neon.yaml`):
  `npm install && node scripts/make-postgres-schema.js && npx prisma generate --schema prisma/schema.postgres.prisma`
  — the generated Prisma client then speaks Postgres.
- Boot (`server/src/boot.js`): if `DATABASE_URL` starts with
  `postgres://`, the environment URLs are used as-is (previously boot
  unconditionally overwrote `DATABASE_URL` with a SQLite file — that
  would have silently ignored Neon) and
  `prisma db push --schema prisma/schema.postgres.prisma` syncs the
  schema. Otherwise the old SQLite behaviour is untouched.
- After first sync, add the Postgres partial unique index for single
  MAIN (once, in the Neon SQL editor):
  `CREATE UNIQUE INDEX one_main_admin ON "AdminGrant" (tier) WHERE tier='MAIN' AND status='ACTIVE';`
- Existing SQLite pilot data is **not** migrated automatically —
  catalogue was 1 zero-price product; start clean on Neon, Issa
  re-registers, verifies email, claims MAIN on login.

Deploy order: set the env vars above on a staging Render service (or
rename `render.neon.yaml` → `render.yaml` only after staging verifies),
deploy, check `/api/health`, run the checklist below, then point the
real service at Neon and merge.

## Verification checklist after deploy

- [ ] `/api/health` OK; boot log says PostgreSQL (Neon), not SQLite
- [ ] Register customer → verification email arrives (Brevo) → link confirms
- [ ] Issa registers main email → verifies → login shows ADMIN, MAIN grant exists
- [ ] MAIN creates invite → delegate (e.g. Issa's brother) accepts key → verifies → admin access; revoke works
- [ ] Add product with photo → photo URL is the Neon public URL, survives Render redeploy
- [ ] COD order with phone/quartier → assign courier → customer sees 6-digit code
- [ ] Redeploy Render → accounts/products/orders/photos still there
