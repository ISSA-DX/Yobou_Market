# DBMS P0 — indexes + category FKs

- Product indexes: (categoryId,subcategoryId,status,createdAt), text transition (category,subcategory,status,createdAt), (vendorId,status,createdAt), (status,showOnHome,homePinOrder), (status,showOnDeals,dealEndsAt), (status,createdAt).
- OrderItem(orderId), OrderItem(productId), TimelineEvent(orderId,at). Redundant ProductVariant(productId) dropped (unique prefix).
- Product.categoryId/subcategoryId nullable FKs ON DELETE SET NULL; text kept. Resolved on admin create/update, bulk setCategory/setDepartment, CSV import, vendor change approval. Category queries use FK OR text fallback.
- Backfill: idempotent on boot (seedIfEmpty after category backfill), slug/name case-insensitive, subcategory within category, unmatched logged, FK stays null.
- Deploy: `prisma db push` (Render boot) then boot backfill runs automatically.
- CHECK constraints: Prisma cannot express them and db-push flow would drop/ignore raw SQL; deferred to hosted-Postgres migration phase (money/stock/rating CHECKs documented in DBMS design). Validators enforce invariants meanwhile.
