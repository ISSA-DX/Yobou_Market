# Partner vs Admin — comparison & parity (2026-12-26)

Rule: partners process their own orders and make requests; Yobou admin
approves and decides. Nothing below gives a partner admin power.

## Already compatible (scoped equivalents existed)

Dashboard/analytics (own KPIs/revenue/top products), products via
approval queue (create/edit/delete/stock, deal price, placement, pins,
photo search), my requests list, orders (ship/deliver/cancel own-only,
mixed-vendor blocked), per-order courier tracking, banner campaigns as
requests, payouts/ledger/payout request, inbox + notification
preferences + appearance/theme in Profile, store profile (identity
fields blocked pending admin), category picker (read).

## Implemented in this change (admin pattern, partner-scoped)

| Admin component/feature | Partner version |
|---|---|
| Grouped sidebar nav + pending badges | Groups *My store / Requests / Money & account*; badges = own open orders + own pending requests (30 s poll, own analytics endpoint) |
| Global product search + Ctrl-K | Searches **my** products (`/products?q=…`) |
| Lazy-route hover/focus prefetch (`routes.js`) | Same, partner routes |
| Dashboard work queue + revenue delta chip | Orders to process / requests waiting / deliveries & refunds; COD + delivery « à confirmer » note |
| Deliveries page (dispatch queue/fleet) | **Read-only** own deliveries: status, attempts, fail reason, courier name + phone **only while ASSIGNED** (pickup), no code/GPS/email. Dispatch stays admin |
| Refunds page (approve/reject) | **Read-only** own refunds: reason, status, admin note, **own-share amount** pro-rated on mixed orders. Decision stays admin |
| Products: stock low/out filter + stock bar | Same, own products |
| Products: bulk actions (immediate) | Multi-select **bulk stock-change requests** — one approval request per product, nothing live without admin |
| Products: Export CSV | Export **my** products / **my** orders (current view, formula-injection-safe) |
| Orders pagination | Previous/Next over own orders; status deep-link (`/orders?status=PLACED`); dead email search removed (email is stripped server-side) |
| — (gap) | **Withdraw my pending request** (own + PENDING only, race-safe; history cannot be erased) |

New server surface (read-only, approved-vendor only):
`GET /api/vendor/refunds`, `GET /api/vendor/deliveries`,
`DELETE /api/product-changes/:id` (own pending only).
Tests: `server/tests/partner-parity-2026-12-26.test.js`.

## Deliberately NOT given to partners (admin power)

Users/vendors/admin team management; approving own product changes,
refunds, campaigns, payouts; setting commission; category/home-section/
collection/coupon CRUD (coupons have no vendor scope and would spend
Yobou money on other stores); dispatch/fleet GPS, assign driver, settle
courier cash, delivery codes; broadcast; global audit log; platform
KPIs; other stores' orders/products/customers/finance; immediate
product create/edit/delete or bulk/import across stores.

## Next safe candidates (not in this change)

Own reviews read-only + report-to-admin; request courier pickup
(notify admin); server-side order search (`q`, payment filter);
category request form; own audit history (redacted, allowlisted);
coupon **request** (needs vendor-scoped schema + funding decision);
home-featuring requests; cancel own requested payout; packing-slip
print view.
