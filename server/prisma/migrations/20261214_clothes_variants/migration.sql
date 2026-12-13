-- Traditional-clothing variants: ready-made clothes and fabric (bazin /
-- tissu) sold by length. SQLite dialect, matching 20260629_init.
-- NOTE: the live DB is synced with `prisma db push` (see boot.js /
-- render.yaml); this migration records the same change for
-- `prisma migrate deploy` (MIGRATIONS_ENABLED=1).

-- Product kind: STANDARD | READY_MADE | FABRIC.
ALTER TABLE "Product" ADD COLUMN "productKind" TEXT NOT NULL DEFAULT 'STANDARD';
-- Clothes demographics: audience ''|adult|teenager|children,
-- gender ''|male|female|unisex ('' = unspecified).
ALTER TABLE "Product" ADD COLUMN "audience" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Product" ADD COLUMN "gender" TEXT NOT NULL DEFAULT '';

-- Clothes dimensions + per-variant price (whole FCFA, NULL = product
-- price), active flag and SKU.
ALTER TABLE "ProductVariant" ADD COLUMN "material" TEXT NOT NULL DEFAULT '';
ALTER TABLE "ProductVariant" ADD COLUMN "quality" TEXT NOT NULL DEFAULT '';
ALTER TABLE "ProductVariant" ADD COLUMN "priceCents" INTEGER;
ALTER TABLE "ProductVariant" ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "ProductVariant" ADD COLUMN "sku" TEXT;

-- The duplicate-combo key grows from colour+size to
-- colour+size+material+quality.
DROP INDEX "ProductVariant_productId_color_size_key";
CREATE UNIQUE INDEX "ProductVariant_productId_color_size_material_quality_key" ON "ProductVariant"("productId", "color", "size", "material", "quality");

-- Vendor proposals carry the kind through admin approval.
ALTER TABLE "ProductChange" ADD COLUMN "proposedProductKind" TEXT;
ALTER TABLE "ProductChange" ADD COLUMN "proposedAudience" TEXT;
ALTER TABLE "ProductChange" ADD COLUMN "proposedGender" TEXT;

-- Order-item snapshot of the chosen variant label (priceCents already
-- snapshots the charged unit price).
ALTER TABLE "OrderItem" ADD COLUMN "variantLabel" TEXT;
