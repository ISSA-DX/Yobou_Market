-- DBMS V2 P0 CHECK-equivalents for SQLite (Prisma has no CHECK syntax;
-- triggers RAISE(ABORT) on invalid money/stock/quantity/rating).
-- NOTE: production start uses `prisma db push` (render.yaml), which does
-- NOT apply migrations — these guards take effect on migrate-deploy /
-- hosted PostgreSQL (use constraints-proposed.sql there). Schema-level
-- FK/unique/Restrict changes in this PR apply via db push immediately.
CREATE TRIGGER IF NOT EXISTS dbms_product_check_ins BEFORE INSERT ON "Product"
WHEN NEW."priceCents"<=0 OR NEW.stock<0 OR (NEW."compareAtPriceCents" IS NOT NULL AND NEW."compareAtPriceCents"<=NEW."priceCents")
BEGIN SELECT RAISE(ABORT,'DBMS product price/stock'); END;
CREATE TRIGGER IF NOT EXISTS dbms_product_check_upd BEFORE UPDATE ON "Product"
WHEN NEW."priceCents"<=0 OR NEW.stock<0 OR (NEW."compareAtPriceCents" IS NOT NULL AND NEW."compareAtPriceCents"<=NEW."priceCents")
BEGIN SELECT RAISE(ABORT,'DBMS product price/stock'); END;
CREATE TRIGGER IF NOT EXISTS dbms_variant_check_ins BEFORE INSERT ON "ProductVariant"
WHEN NEW.stock<0 OR (NEW."priceCents" IS NOT NULL AND NEW."priceCents"<=0)
BEGIN SELECT RAISE(ABORT,'DBMS variant price/stock'); END;
CREATE TRIGGER IF NOT EXISTS dbms_variant_check_upd BEFORE UPDATE ON "ProductVariant"
WHEN NEW.stock<0 OR (NEW."priceCents" IS NOT NULL AND NEW."priceCents"<=0)
BEGIN SELECT RAISE(ABORT,'DBMS variant price/stock'); END;
CREATE TRIGGER IF NOT EXISTS dbms_cart_qty_ins BEFORE INSERT ON "CartItem"
WHEN NEW.quantity<1 BEGIN SELECT RAISE(ABORT,'DBMS cart quantity'); END;
CREATE TRIGGER IF NOT EXISTS dbms_order_totals_ins BEFORE INSERT ON "Order"
WHEN NEW."subtotalCents"<0 OR NEW."shippingCents"<0 OR NEW."discountCents"<0 OR NEW."totalCents"<0
BEGIN SELECT RAISE(ABORT,'DBMS order totals'); END;
CREATE TRIGGER IF NOT EXISTS dbms_review_rating_ins BEFORE INSERT ON "Review"
WHEN NEW.rating<1 OR NEW.rating>5 BEGIN SELECT RAISE(ABORT,'DBMS review rating'); END;
CREATE TRIGGER IF NOT EXISTS dbms_ledger_sign_ins BEFORE INSERT ON "VendorLedger"
WHEN (NEW.kind='EARNING' AND NEW."amountCents"<0) OR (NEW.kind IN ('REFUND','PAYOUT') AND NEW."amountCents">0)
  OR NEW."grossCents"<0 OR NEW."commissionCents"<0 OR NEW."commissionCents">NEW."grossCents"
BEGIN SELECT RAISE(ABORT,'DBMS ledger sign/amounts'); END;
CREATE TRIGGER IF NOT EXISTS dbms_coupon_check_ins BEFORE INSERT ON "Coupon"
WHEN NEW.value<=0 OR (NEW.kind='PERCENT' AND NEW.value>100)
BEGIN SELECT RAISE(ABORT,'DBMS coupon value'); END;
CREATE TRIGGER IF NOT EXISTS dbms_refund_check_ins BEFORE INSERT ON "Refund"
WHEN NEW."amountCents"<=0 BEGIN SELECT RAISE(ABORT,'DBMS refund amount'); END;
