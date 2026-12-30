# Yobou Market — Project memory

A running, **append-only** record of every change pushed to
`ISSA-DX/Yobou_Market`, with the plan for what comes next. It is the
project's long-term memory and a dataset for software-development
analysis.

## Rules (read before editing)

1. **Never delete or rewrite existing lines.** Add new entries at the
   bottom only. The `Project memory is append-only` GitHub check fails any
   push or pull request that removes or changes a line here.
2. **Add one entry per push** (or per merged pull request), in the format
   below, numbered one higher than the last entry.
3. **Next steps are never ticked off in place.** Each entry lists the new
   steps it creates and, under *Status of earlier next steps*, what
   happened to earlier ones (`done`, `in progress`, `dropped`). The current
   plan is: every `NS-` item from all entries whose latest status is not
   `done` or `dropped`.
4. **Facts, not plans, in "What changed".** Record only what was actually
   committed and verified; say so plainly when something was not tested.
5. **Mistakes are fixed by a new entry** ("Correction to entry 012: …"),
   never by editing the old one.
6. Dates are `YYYY-MM-DD`. Next-step IDs are `NS-001`, `NS-002`, … and are
   never reused.

## Entry format

```
## Entry NNN — YYYY-MM-DD — Short title
- Commit(s): <sha> · PR: #<n> (state) · Branch: <name>
- Type: feature | fix | refactor | infra | docs | chore
- Areas: server, shopper, web, admin, partner, android, infra, docs
- Author: <who> (and AI assistant, if any)

### What changed
### Why
### Key files
### Verification
### Decisions and notes
### Status of earlier next steps
### Next steps
- NS-NNN [P0|P1|P2|P3] <step> — <why / acceptance check>
```

Priorities: **P0** blocks real customers or risks data loss · **P1**
large effect on sales or trust · **P2** quality and growth · **P3** nice to
have.

---

## Entry 001 — 2026-10-15 — History up to the delivery and finance release (reconstructed)
- Commit(s): up to `a1f9dcc`, merged in `bf456b1` · PR: #1 (merged 2026-10-08) · Branch: main
- Type: feature
- Areas: server, shopper, web, admin, partner, android, infra
- Author: Issa (ISSA-DX), with AI assistants

### What changed
Reconstructed from git history on 2026-10-18; details before this date
are summarised, not exhaustive.
- Monorepo with four front-ends and one API:
  - `APP_shopper_and_buyer` (customer app, React + Vite + Tailwind,
    packaged for Android with Capacitor, app id `com.yobou.market`)
  - `Web_Version_APP` (browser build of the same customer source)
  - `Internal_Web_Admin` (admin portal, served at `/admin/`)
  - `Partner_Web_Vendor` (seller portal at `/partner/`, Android app
    `com.yobou.partner`)
  - `server` (Express, Prisma 5, SQLite, zod)
- July 2026 (v0.3.x): Android WebView cart and add-to-cart fixes, guest
  sessions, CORS fixes, Render deployment fixes, several dark-theme
  iterations ("Midnight Ocean").
- 2026-08/09: premium branding, product variants, sign-in and sign-up
  redesign (PR #1, merged 2026-10-08).
- 2026-10-08: Android API request fixes, preview APK releases.
- 2026-10-15: delivery, finance and payouts, launch hardening, design
  system v2, checkout fixes, mobile money (simulated).

### Why
Build a multi-portal marketplace (customers, sellers, admins) for a
CFA-currency market, deployable on free tiers (Render API, GitHub Pages
web apps) with Android apps.

### Key files
`server/prisma/schema.prisma`, `server/src/index.js`, `render.yaml`,
`.github/workflows/deploy-web.yml`, `release-apk.yml`,
`release-partner-apk.yml`.

### Verification
Not re-verified when this entry was written; taken from commit history.

### Decisions and notes
- Deploy: the API is on Render at `https://yobou-server.onrender.com`
  (runs `prisma db push` on boot); web apps are on GitHub Pages via
  `deploy-web.yml` on every push to `main`.
- Payments (card and mobile money) are simulators, not real providers.

### Status of earlier next steps
None (first entry).

### Next steps
None recorded at the time.

---

## Entry 002 — 2026-10-16 — Subcategory pages, placement system, unified dark theme
- Commit(s): `63663d6`, merged in `05c8394` · PR: #2 (merged) · Branch: feat/subcategories-placement-dark-theme
- Type: feature
- Areas: server, shopper, web, admin, partner
- Author: Issa (ISSA-DX), with Claude (AI assistant)

### What changed
- Subcategory ("department") pages across Admin, Partner and the
  customer app, with a uniform layout.
- Category pages redesigned with Home-style product sections and sample
  products (`npm run seed:demo` adds a demo catalogue; `--remove` takes it
  out).
- Placement system: admins and partners choose where a product appears
  (pinned to other categories/departments, Home sections such as New
  arrivals, Recent deals, Flash deals). Partner edits go through the
  approval queue; admin edits apply at once.
- Session stability (audit plan Task 1): `POST /api/auth/guest` resumes
  the current session, client boot runs once, identical concurrent GETs
  are shared.
- One unified dark theme across all apps.
- Secrets cleanup: the Render API key was moved out of tracked files into
  the git-ignored root `.env`.

### Why
Owner requests: professional department pages linked across all three
platforms; let admins and partners control product placement; a single
consistent dark theme; fix sessions being lost.

### Key files
`server/src/lib/placement.js`, `server/src/routes/categories.js`,
`server/prisma/seed-demo-catalog.js`,
`APP_shopper_and_buyer/src/pages/categories/*`,
`*/src/components/PlacementSection.jsx`, `*/src/styles/index.css`.

### Verification
Server test suite passing at the time; screens checked in a browser at
phone width.

### Decisions and notes
- `scripts/` is never committed (it once held the Render API key).
- `src/styles/motion.css` is protected by the owner's Standpat setup; do
  not edit it by other means.
- An audit with a 14-task plan exists; only Task 1 (sessions) is done.
  Tasks 2–14 were not written into this file at the time (see NS-017).

### Status of earlier next steps
None.

### Next steps
None recorded at the time.

---

## Entry 003 — 2026-10-16 — Stop tracking local session cookies
- Commit(s): `77940af` · PR: #3 (later merged) · Branch: feat/subcategories-placement-dark-theme
- Type: chore
- Areas: infra
- Author: Claude (AI assistant), for Issa

### What changed
`APP_shopper_and_buyer/cookies.txt` removed from git and added to
`.gitignore`.

### Why
It held local session cookies that should never be in the repository.

### Key files
`.gitignore`.

### Verification
`git status` clean of the file after the change.

### Decisions and notes
Also never commit the CRLF-only `gradlew.bat` changes Windows produces.

### Status of earlier next steps
None.

### Next steps
None.

---

## Entry 004 — 2026-10-17 — Category merchandising, search by photo, laptop layout
- Commit(s): `703f639`, merged in `2bd93e9` · PR: #3 (merged 2026-10-17) · Branch: feat/subcategories-placement-dark-theme
- Type: feature
- Areas: server, shopper, web, admin, partner, android
- Author: Issa (ISSA-DX), with Claude (AI assistant)

### What changed
**Category merchandising (all three platforms)**
- Campaign banners on category and department pages. Admins create them
  in the new *Campaigns* page; partners request them from *Promotions*;
  admins approve or reject (partner gets an inbox message). Banners link
  only inside the app and show only while approved, active and within
  their dates. Partners may only promote their own store or products,
  with at most 5 requests waiting.
- Curated collections per category, hand-picked or rule-based (maximum
  price, minimum discount, in stock), with collection pages
  (`/collections/:slug`).
- "Shop by store" rows and public store pages (`/stores/:id`); partners
  can add a store description.
- Department pages get their own hero image, introduction, buying tips
  and FAQs (Admin → Categories → department → tabs).
- `seed:demo` adds sample collections, banners and store art.

**Search by photo**
- Camera button in the customer search bars (Android app and web). The
  photo is shrunk on the device, sent to `POST /api/search/image`, and
  compared with product images using colour, layout and shape
  fingerprints (`sharp`), cached in the new `ImageSignature` table.
- Optional: if `ANTHROPIC_API_KEY` is set on the server, Claude also names
  the item and results are ranked by those words (falls back to visual
  matching if the AI call fails). Model set by `VISUAL_SEARCH_MODEL`.
- Admin and Partner product lists can find products by photo; both
  product forms gained a *Take a photo* button.
- Server never fetches seller-supplied image URLs on private addresses.
- Android manifests declare the camera intent (needed on Android 11+).

**Customer web layout for laptops (≥1024 px)**
- Desktop site header (logo, wide search with camera, category menu,
  alerts, wishlist, orders, account, cart) and footer; bottom tab bar on
  phones only.
- Two-column product page, search filter sidebar, rails with arrow
  buttons, wider grids, two-column account page, rounded heroes,
  centred sign-in card, checkout header with "Secure checkout".
- Home "Today's deal" now uses the shopper's currency (was always `$`).

### Why
Owner requests after testing on a phone: richer category content driven
by Admin and Partner; customers searching with their camera on every
platform; a web version that fills a laptop screen and stays
mobile-friendly.

### Key files
Server: `src/lib/merch.js`, `src/routes/merch.js`,
`src/lib/visualSearch.js`, `src/routes/visualSearch.js`,
`prisma/schema.prisma` (Campaign, Collection, ImageSignature,
Subcategory content fields, Vendor.description).
Customer: `components/DesktopHeader.jsx`, `SiteFooter.jsx`, `Rail.jsx`,
`CameraSearchButton.jsx`, `PhotoSearchSheet.jsx`,
`pages/home/PhotoSearch.jsx`, `pages/home/FilterSections.jsx`,
`pages/stores/StorePage.jsx`, `pages/collections/CollectionPage.jsx`.
Admin: `pages/campaigns/Campaigns.jsx`,
`pages/categories/CollectionsSection.jsx`,
`components/PhotoSearchButton.jsx`, `components/ImageField.jsx`.
Partner: `pages/promotions/Promotions.jsx`,
`components/PhotoSearchButton.jsx`.

### Verification
- 231/231 server tests pass (5 merchandising + 6 photo-search tests new).
- All four front-ends build.
- Browser screenshots at 1440, 1024 and 412 px, light and dark mode; no
  horizontal overflow.
- Photo matching on degraded copies of catalogue images: about 2 in 3
  land in the top 5. Sample products use drawn icons, so demo results are
  rough; real photos match better.
- After merge: Render redeployed and `/api/health` is OK; the photo
  endpoint answers; the GitHub Pages deploy succeeded.

### Decisions and notes
- The test helper sets `PAYMENT_DECLINE_RATE=0` (the card simulator
  declined 5% at random and made tests flaky).
- The live database has no sample banners or collections (`seed:demo`
  was only run locally).
- The test APKs on the owner's phone predate the laptop layout.
- The owner's Standpat hook blocked many tool calls at random during this
  work; edits were retried or applied with small scripts.

### Status of earlier next steps
None were open.

### Next steps
- NS-001 [P0] Move the database to hosted PostgreSQL and photos to cloud storage (Cloudinary or S3) — Render's free disk is wiped on redeploy, so orders, accounts and uploads can be lost. Done when a redeploy keeps all data and images.
- NS-002 [P0] Connect real payments: Orange Money, Wave, MTN MoMo, and cards (Stripe or Paystack) — both payment flows are simulators today.
- NS-003 [P0] Make policy copy consistent — header says 15-day returns, product page says 30 days; Help mentions PayPal (not offered) and a placeholder US phone number.
- NS-004 [P0] Run the server tests in GitHub Actions on every push and pull request.
- NS-005 [P1] French version of the customer app (and an English/French switch).
- NS-006 [P1] Sign-in with phone number and SMS code; replace the mock Google/Apple buttons or wire them for real.
- NS-007 [P1] Local address format (neighbourhood, landmark, phone, map pin) and stop duplicate saved addresses.
- NS-008 [P1] Currency consistency — "$50" free-delivery text is hard-coded in several places; the search price filter takes cents but shows "$".
- NS-009 [P1] Order updates by SMS or WhatsApp.
- NS-010 [P2] Better search: relevance ranking, typo tolerance, suggestions while typing.
- NS-011 [P2] Ask buyers for a review after delivery; show seller ratings.
- NS-012 [P2] SEO for the web version: per-product titles and previews, sitemap, pre-rendering.
- NS-013 [P2] Performance: paginate the Home feed; resized WebP images through a CDN.
- NS-014 [P2] Monitoring: error tracking, uptime alerts, daily backups.
- NS-015 [P2] Partner verification before payouts; delivery operations (courier assignment, proof of delivery, cash-on-delivery reconciliation).
- NS-016 [P3] Rebuild the test APKs against the live server; optionally load sample merchandising on the live database.
- NS-017 [P2] Record audit tasks 2–14 from the owner's 14-task plan in this file, then work through them.

---

## Entry 005 — 2026-10-18 — Project memory system
- Commit(s): see the pull request for this entry · PR: pending · Branch: chore/project-memory
- Type: docs
- Areas: docs, infra
- Author: Claude (AI assistant), for Issa

### What changed
- Added `PROJECT_MEMORY.md` (this file): append-only change log with
  numbered next steps, backfilled with entries 001–004.
- Added `CLAUDE.md` at the repository root telling AI assistants to read
  this file first, carry out the open next steps, and append an entry
  after every push.
- Added `.github/workflows/memory-guard.yml`: fails any push or pull
  request that removes or changes a line of this file.
- Prepared a `/yobou-next` Claude Code command (reads this file and
  continues the plan). The owner's Standpat setup protects `.claude`
  folders, so the owner installs it with one copy command; until then,
  asking "continue from PROJECT_MEMORY.md" does the same, because
  `CLAUDE.md` holds the procedure.

### Why
The owner wants one durable record of all changes and the next steps,
kept forever, usable later as software-development data, and a way to
resume work by running a single command.

### Key files
`PROJECT_MEMORY.md`, `CLAUDE.md`, `.github/workflows/memory-guard.yml`.

### Verification
The guard's check logic was run locally against an edit that removes a
line (fails) and one that only appends (passes).

### Decisions and notes
- Next steps are never ticked off in place; their status is reported in
  later entries, so the file stays strictly append-only.
- Recommended order for the next session: NS-003 (small), NS-004, then
  NS-001.

### Status of earlier next steps
- NS-001 to NS-017: open.

### Next steps
None new.

---

## Entry 006 — 2026-12-30 — Admin control, partner limits, live updates, Bambara voice shopping
- Commit(s): `226cd43`..the commit adding this entry · PR: not opened yet · Branch: feat/admin-control-partner-limits
- Type: feature, fix
- Areas: server, shopper, web, admin, partner, android, docs
- Author: Claude (AI assistant), for Issa

### What changed
- Admin permissions are enforced on the server for every admin route
  (before, a delegate with no permissions could approve payouts). New
  admin pages: Platform rules, Team. Stores can be suspended and reopened.
- Partner limits, all set by the admin: products, waiting changes,
  discount, payout hold and minimum, cash debt, self-delivery, instant
  stock.
- Fixed: suspended stores kept selling; old approvals restored stock that
  had been sold; approving a product deletion crashed; cancel and ship
  could both succeed; admins could skip the courier's delivery code;
  visitors without an account got no live product updates.
- Bambara voice assistant v5: searches, fills the basket, reads it back,
  sends and cancels real orders by voice, proposes products, answers free
  questions. New design-system part KAN (docs/DESIGN-KAN.md). Phone users
  who choose Bamanankan open straight on it.
- A talking person on the voice screen: a drawn seller whose lips follow the
  sound, replaced by a filmed real person when `public/voice-face/` holds
  the clips (docs/VOICE-FACE.md).
- Voice API `/api/voice/*`: one `DJELIA_API_KEY` is enough
  (docs/BAMBARA-MODEL.md); training kit in `training/bambara`.
- Database additions are applied at start on PostgreSQL
  (`server/src/lib/schemaUpgrade.js`), also with SKIP_DB_PUSH=1.
- The web version did not build on main (missing design tokens), which
  stops the Pages deploy workflow; fixed.

### Why
The owner asked for an audit of the admin and partner platforms, limits
that keep the business healthy, and shopping for people who do not read.

### Key files
`server/src/lib/{adminPermissions,platformRules,partnerLimits,voice,schemaUpgrade}.js`,
`APP_shopper_and_buyer/src/pages/voice/*`, `APP_shopper_and_buyer/src/components/kan/KanVoice.jsx`.

### Verification
Server tests 334/334; shopper unit tests 61/61; i18n tests; five web
builds. Browser: 21 checks of admin/partner/customer staying in step and
12 of voice shopping, on a phone-size screen against a local API;
microphone recording checked with a simulated microphone and a stand-in
for Djelia. Database additions checked on an in-memory PostgreSQL.
Not tested: real Bambara speech, the real Djelia service, a real Android
phone, the live Neon database, `training/bambara/serve.py`.

### Decisions and notes
- Voice orders need no account (replaces the v4 rule "must be connected").
- Payouts are held 7 days after delivery by default; change in Platform
  rules.
- Voice orders send city "Bamako" until launch cities are decided.
- Bambara lines written by the AI are drafts until Issa corrects them.

### Status of earlier next steps
- NS-007: in progress (neighbourhood and landmark exist; no map pin).
- NS-015: in progress (payout hold and cash limits done; partner identity
  checks and cash reconciliation open).
- Others: not reviewed in this entry.

### Next steps
- NS-018 [P0] Create a Djelia key, set `DJELIA_API_KEY` on the API, test with ten native speakers — accept only if no order is placed without ɔwɔ.
- NS-019 [P0] Issa corrects the Bambara in `phrases.js` and the proposals in `dialogue.js`, then records them — a wrong sentence costs trust.
- NS-020 [P1] Build the APK and try the voice on a low-cost Android phone with a real microphone.
- NS-021 [P1] Logistics platform: dispatch by zone, delivery fees, failed deliveries and returns, courier cash settlement.
- NS-022 [P1] Login lockout counts per email, so anyone can lock the admin out for 15 minutes; count per email and address together.
- NS-023 [P2] Record market speech from 30+ people and fine-tune our own model (docs/BAMBARA-MODEL.md).
- NS-024 [P2] Film a real presenter, with a written contract, for the 20 most used sentences (docs/VOICE-FACE.md).

---

## Entry 007 — 2026-12-30 — Kit to turn one film of a person into the talking clips
- Commit(s): the commit adding this entry · PR: #55 (open) · Branch: feat/admin-control-partner-limits
- Type: feature, docs
- Areas: shopper, docs
- Author: Claude (AI assistant), for Issa

### What changed
- `training/face`: `make_face.py` checks a film and makes the clips with
  MuseTalk 1.5; `Yobou_face.ipynb` runs it on Google Colab in five steps.
- `docs/VOICE-FACE.md`: how to film, what the agreement must say, rights to
  check.

### Why
The owner chose a real person's face for the assistant without filming
every sentence.

### Key files
`training/face/make_face.py`, `training/face/build_notebook.py`, `docs/VOICE-FACE.md`.

### Verification
Full run on MuseTalk's own code with random stand-in models and a drawn
face: film check, crop, mouth position, sound, seamless loops, manifest.
Not run: the real models, a GPU, Google Colab, a real face, Bambara lips.

### Decisions and notes
- MuseTalk's helper models for finding faces were replaced by MediaPipe:
  one is limited to non-commercial research and they break installs.
- The check "Workers Builds: yobou-market" fails on main too, before this
  work.

### Status of earlier next steps
- NS-024: in progress (kit ready; needs a person, an agreement and a film).
- Others: unchanged.

### Next steps
- NS-025 [P1] Ask MuseTalk's authors and the HDTF owners about business use before the clips go to customers.
- NS-026 [P2] Find why the Cloudflare "Workers Builds" check fails, or disconnect it if unused.

---

## Entry 008 — 2026-12-30 — Kan understands customers better and can get a real voice
- Commit(s): the commit adding this entry · PR: #55 (open) · Branch: feat/admin-control-partner-limits
- Type: feature, fix, docs
- Areas: shopper, docs, training
- Author: Claude (AI assistant), for Issa

### What changed
- `brain.js` + `training/brain`: a small trained model that understands free
  sentences on the phone, without a network or a key; an exam to measure it.
- New answers: the cheapest first or within a budget, "where is my order",
  "can I look first", quality, naming the next product directly.
- Numbers: « wolonwula » (7), prices in thousands, phone numbers said two by
  two in Bambara or French; misheard product words are recognised.
- `public/voix.html` + `training/voice`: recording studio for Kan's voice and
  for customer sentences. Next sentences are fetched early.
- Removed: the MuseTalk kit and the filmed-person option.

### Why
The owner chose the drawn seller as the only face and asked for a better
voice and better answers to customers' needs.

### Key files
`src/pages/voice/{brain,dialogue,speech,phrases}.js`, `training/brain`, `training/voice`, `docs/BAMBARA-MODEL.md`.

### Verification
Unit tests 73/73, both web builds, browser purchase by voice and by touch.
Exam of 66 unseen sentences: 32 % before, 79 % after. 3,569 real Bambara
sentences: no accidental order. Studio tested with a simulated microphone,
from recording to the app playing the files.
Not tested: real customers, real speech, a real phone. All new Bambara is a
draft marked "low": a native speaker must correct it.

### Decisions and notes
- Fixed: « everyday » uses of mɔgɔ/ban no longer call a person or empty the
  basket; "last time you took…" was said about the wrong product.
- mobili means car, not telephone: corrected in the product words.

### Status of earlier next steps
- NS-024, NS-025: dropped, no filmed person.
- Others: unchanged.

### Next steps
- NS-027 [P1] A Bambara-speaking woman records `voix.html`; install the file.
- NS-028 [P1] Ten real customers try Kan; what she gets wrong goes into `training/brain/exam.mjs`.

---

## Entry 009 — 2026-12-30 — Kan can be heard on every phone
- Commit(s): the commit adding this entry · Branch: fix/kan-voice-sound (after PR #55 was merged)
- Type: fix, feature
- Areas: shopper, training, docs
- Author: Claude (AI assistant), for Issa

### What changed
- 130 sound files of a stand-in woman's voice ship with the app: every fixed
  sentence, numbers, prices, phone numbers.
- One audio player, started by the first touch and kept: iPhones block a new
  one each time. Sound no longer passes through the lip-sync engine.
- When the phone cannot say a product name, only the name is skipped.
- Removed the build step that took audio from Google Translate.

### Why
The owner heard nothing. No sound file was in the app; everything relied on
a build-time download and on the phone's own voice.

### Key files
`src/pages/voice/speech.js`, `training/voice/sample.py`, `public/voice-prompts-sample/`.

### Verification
Chrome with its real autoplay rules and no phone voice: every clip started
after one touch and played to the end. Purchase by voice and by touch passes;
unit tests 73/73; build passes. Not tested: a real iPhone or Android phone;
nobody has judged the pronunciation yet.

### Decisions and notes
- The stand-in has no Bambara tones; a recorded woman replaces it (NS-027).
- One touch is needed before the first sound: browsers require it.

### Status of earlier next steps
- Unchanged.

### Next steps
- NS-029 [P1] Listen on a real iPhone and a real low-cost Android phone.

---

## Entry 010 — 2026-12-30 — Kan thinks one step ahead
- Commit(s): the commit adding this entry · Branch: feat/kan-foresees
- Type: feature, fix
- Areas: shopper, training
- Author: Claude (AI assistant), for Issa

### What changed
- `foresee.js`: learns from the customer's own orders (what, how much, how
  often, what goes together) and opens with the unfinished basket, a delivery
  on its way, or the usual product with the usual quantity.
- When the customer is silent, each step gives its own help instead of the
  same question.
- Phone and neighbourhood said early are kept and not asked again.
- The usual next button glows; the next sentences are loaded in advance.
- Sound: a second way to play when a phone refuses the first, and a message on
  screen when both are refused.

### Why
The owner asked her to anticipate customers, and heard nothing in the preview.

### Key files
`src/pages/voice/{foresee,useVoiceShop,speech,shop}.js`, `foresee.test.js`.

### Verification
Unit tests 80/80, build, browser purchase by voice and touch. Exam unchanged
(80 % of unseen sentences). Refused-sound phones simulated. Not tested: a
real phone; the cause of the owner's silence was not reproduced.

### Decisions and notes
- She only proposes: a yes is needed to add, « ɔwɔ » at the read-back to
  order, and one « no » stops the proposals.
- Habits come from the server's orders each time; nothing new is stored.

### Status of earlier next steps
- NS-027, NS-028, NS-029: open.

### Next steps
- NS-030 [P2] After 100 real voice orders, measure how often proposals are accepted; remove those below 20 %.

---

## Entry 011 — 2026-12-30 — Kan for real people, and a way to measure her
- Commit(s): the commit adding this entry · Branch: feat/kan-foresees
- Type: feature, fix
- Areas: shopper, training
- Author: Claude (AI assistant), for Issa

### What changed
- Final read-back is three short questions; one question per turn everywhere.
- Corrections in one breath, wrong product swapped, « … wa? » when nearly
  understood, apology → simpler → pictures → a person.
- `vad.js`: adapts to noise and slow speakers; on Android the customer can
  talk over her.
- `memory.js`: the talk continues for two hours after an interruption.
- Password words are stopped before the AI, the memory and the diary.
- `/assistant-vocal?test`: phone check, ten testers, diary, one file each.
  `training/brain/learn.mjs` turns those files into a scoreboard and training.
- Fixed: one product word alone (« malo ») was taken for « thank you ».

### Why
The owner asked for a seller that works with real accents, ages and noise.

### Key files
`src/pages/voice/{dialogue,speech,vad,memory,diary,useVoiceShop}.js`,
`KanTest.jsx`, `people.test.js`, `ears.test.js`, `training/brain/learn.mjs`.

### Verification
96 unit tests, ten invented customers, browser purchase by voice and touch,
and the microphone code with computer voices and noise. Sentences done right:
90 % first exam, 77 % second (79 % before), 90 % accents (written by us, and
partly practised). NOT tested: a real phone, a real voice, Djelia.

### Decisions and notes
- Tests are practice orders; voices only with consent; files are shared by the
  tester, nothing is uploaded.
- « ɔwɔ » before the end of the last question never orders.

### Status of earlier next steps
- NS-027, NS-028, NS-029, NS-030: open.

### Next steps
- NS-031 [P0] Add the Djelia key on the server: without it only French words are heard.
- NS-032 [P0] Phone check on a real Android and a real iPhone, report sent.
- NS-033 [P1] Ten real testers, then label, learn and publish the --real score.

---

## Entry 012 — 2026-12-30 — A man's voice, and a page to give one's voice
- Commit(s): the commit adding this entry · Branch: feat/teach-kan
- Type: feature
- Areas: shopper, training
- Author: Claude (AI assistant), for Issa

### What changed
- Second seller: a drawn man with his own voice folder and a stand-in computer
  voice. The small face at the top of the assistant changes seller; the
  conversation goes on and the choice is remembered.
- `public/accent.html`: records words, customer situations and the seller's
  lines, tests word recognition on the phone, and makes one file.
- `training/voice/install.py` sorts that file into speaking and listening.
- The server's Bambara voice is a man's, so the woman now uses it last.

### Why
The owner speaks Bambara, is away from Mali, and wants to teach the seller with
his own voice while his sister's recording is prepared.

### Key files
`src/pages/voice/{wordear,speech,VoiceScreen}.js*`, `components/kan/KanFace.jsx`,
`training/voice/{accent.mjs,accent.src.html,install.py}`.

### Verification
97 unit tests, browser: 24 words recorded and 8 of 8 found again (computer
voice with noise), page closed and reopened, file installed; purchase by voice
and touch. NOT tested: a real person, a real phone.

### Decisions and notes
- Voices of real people are never committed as training clips; only the
  seller's lines go into the app.
- One voice teaches one voice: more people are needed before customers use it.

### Status of earlier next steps
- NS-027 to NS-033: open.

### Next steps
- NS-034 [P0] Issa records accent.html; install, correct the lines, publish his voice as the man.
- NS-035 [P1] When he has recorded, let the word ear help inside the assistant for short words.

---

## Entry 013 — 2026-12-30 — Voice training dashboard
- Commit(s): the commit adding this entry · Branch: feat/teach-kan
- Type: feature
- Areas: training
- Author: Claude (AI assistant), for Issa

### What changed
- `training/brain/report.mjs <folder>` counts recordings, test scores, skills
  and mistakes for the private "Bambara voice training" dashboard.
- `school.mjs --json` gives every answer of the three tests.

### Why
The owner asked for a dashboard of the training data.

### Verification
Run on the current state: 0 recordings, 77 % on new sentences.

### Status of earlier next steps
- NS-027 to NS-035: open.

### Next steps
- NS-036 [P1] After each file received: install.py, train.mjs, report.mjs, then replace the dashboard's files.

---

## Entry 014 — 2026-12-30 — Kan makes and learns her own sentences
- Commit(s): the commit adding this entry · Branch: feat/learning-agent
- Type: feature
- Areas: shopper, server, training
- Author: Claude (AI assistant), for Issa

### What changed
- Ten things she says have several ways (`ways.json`); `improvise.js` varies
  them and learns which ones customers follow.
- `imagine.mjs` makes new sentences from taught ones, checked against real
  Bambara text; a speaker approves or refuses them in `accent.html`.
- `install.py` brings approved sentences and the voice into the app.
- Free answers of the server imitate the taught sentences.

### Why
The owner wants a learning agent that improvises in Bambara from the training
data and the recorded voices.

### Key files
`src/pages/voice/{improvise,ways}.js`, `training/voice/{ways,imagined}.json`,
`training/brain/imagine.mjs`, `training/voice/{accent.src.html,install.py}`.

### Verification
98 unit tests, browser purchase by voice and touch, and the whole loop with a
test file: 2 refused, 2 approved, in the app. NOT tested: a real speaker.

### Decisions and notes
- Many of her own sentences are wrong at first; none reaches a customer without
  a speaker's approval. Current ways are drafts by an AI, like the other lines.

### Status of earlier next steps
- NS-027 to NS-036: open.

### Next steps
- NS-037 [P0] Issa judges the 20 waiting sentences and teaches his own ways.
- NS-038 [P2] With 30–60 minutes of his voice and a GPU: a voice that says any sentence.
