# Home page API (sections, deals, categories)

Server part of the approved home/categories/admin design. Additive Prisma
changes — deploy needs `prisma db push` (boot.js already runs it unless
`MIGRATIONS_ENABLED=1`, in which case a migration must be generated) and
`prisma generate` at build time. No seed: with no `HomeSection` rows the
server serves built-in default sections; an empty catalogue resolves to
empty `products` (never fake data).

## Public

`GET /api/home` → `{ sections, categories, generatedAt }`, `Cache-Control: no-store`
(live product data on every request; admin edits flow immediately).

Each section: `{ id, type, titleFr, titleEn, enabled, sortOrder, config,
endsAt, products, categories, stores }` (+ `deal` on the deals section when a
campaign is active). Types: `hero`, `category_rail`, `deals`,
`best_sellers`, `new_arrivals`, `trusted_stores`, `trust`. Disabled sections
are omitted. Default order when unconfigured: hero, category_rail, deals,
best_sellers, new_arrivals, trusted_stores, trust.

Resolution:
- **deals** — LIVE, `showOnDeals`, `compareAtPriceCents > priceCents`, product
  deal window open (`dealStartsAt`/`dealEndsAt`, null = open). An active
  `Deal` campaign's pinned `productIds` lead (qualifying products only);
  the tail follows the campaign `source` (`pinned`/`biggest_discount` =
  discount desc, `best_sellers` = units sold, `new_arrivals` = newest),
  admin `homePinOrder` first within the tail. `endsAt` = campaign end, else
  earliest product `dealEndsAt`, else `null` (no countdown).
- **best_sellers** — LIVE, `showOnBestSellers`, units sold (OrderItem
  quantity) desc then newest; `homePinOrder` pins first.
- **new_arrivals** — LIVE, `showOnNewArrivals`, newest; pins first.
- **category_rail** — active categories by `sortOrder`, with `imageUrl`,
  `icon`, `productCount`, subcategories. Top-level `categories` is the same list.
- **trusted_stores** — APPROVED vendors with LIVE products, busiest first,
  max 12: `{ id, businessName, logoUrl, bannerUrl, description, productCount, dealCount }`.
- `config.maxItems` caps products/stores/categories per section.

Products use the standard product wire shape plus `discountPercent`,
`showOnBestSellers`, `dealStartsAt`, `dealEndsAt`, `homePinOrder`.

## Admin (ADMIN role, audit-logged, pushes `home_updated`)

- `GET/POST /api/admin/home-sections`, `PATCH/DELETE /api/admin/home-sections/:id`,
  `POST /api/admin/home-sections/reorder { ids }`.
  GET returns `{ sections, isDefault }` — `isDefault: true` means the built-in
  layout (ids `default-<type>`, not yet persisted).
- `GET/POST /api/admin/deals`, `PATCH/DELETE /api/admin/deals/:id`.
  Deal: `{ titleFr, titleEn, startsAt, endsAt, source, maxItems, productIds, enabled }`.
- `PATCH /api/admin/categories/:id` — `{ imageUrl, sortOrder, icon, featured, isActive }`;
  `POST /api/admin/categories/reorder { ids }`.
  (Full category CRUD remains on `/api/categories`, which now also accepts
  and returns `imageUrl`.)

## Product fields

Admin create (`POST /api/products/admin`) and update (`PATCH /api/products/:id`)
accept `dealStartsAt`, `dealEndsAt` (ISO datetime or null to clear),
`showOnBestSellers`, `homePinOrder` (int or null) alongside the existing
placement flags. Vendor proposals carry the same fields through the
ProductChange approval queue. `showOnBestSellers` is also a placement flag
for `GET /api/products?showOnBestSellers=` and the admin bulk `setPlacement`.
