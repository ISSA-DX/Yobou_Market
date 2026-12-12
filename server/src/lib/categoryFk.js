// Product.categoryId / subcategoryId foreign keys (P0 DBMS).
// Text columns remain for compatibility; FKs are resolved from text
// by slug then name (case-insensitive), subcategory only within the
// matched category. Unmatched -> null FK, text still works.
function norm(v) { return typeof v === 'string' ? v.trim().toLowerCase() : ''; }
function slugify(v) { return norm(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }

async function resolveCategoryFks(db, category, subcategory) {
  if (!category) return { categoryId: null, subcategoryId: null };
  const cats = await db.category.findMany({ select: { id: true, name: true, slug: true } });
  const key = norm(category); const slug = slugify(category);
  const cat = cats.find((c) => norm(c.name) === key) || cats.find((c) => c.slug === slug || c.slug === key);
  if (!cat) return { categoryId: null, subcategoryId: null };
  let subcategoryId = null;
  if (subcategory) {
    const subs = await db.subcategory.findMany({ where: { categoryId: cat.id }, select: { id: true, name: true, slug: true } });
    const sk = norm(subcategory); const ss = slugify(subcategory);
    const sub = subs.find((x) => norm(x.name) === sk) || subs.find((x) => x.slug === ss || x.slug === sk);
    subcategoryId = sub ? sub.id : null;
  }
  return { categoryId: cat.id, subcategoryId };
}

// Idempotent backfill for rows missing FKs. Returns counts.
async function backfillProductCategoryFks(db, log = console) {
  const rows = await db.product.findMany({
    where: { OR: [{ categoryId: null }, { AND: [{ subcategory: { not: null } }, { subcategoryId: null }] }] },
    select: { id: true, category: true, subcategory: true, categoryId: true, subcategoryId: true },
  });
  let updated = 0; let unmatched = 0;
  for (const r of rows) {
    const fks = await resolveCategoryFks(db, r.category, r.subcategory);
    if (!fks.categoryId) { unmatched += 1; continue; }
    if (fks.categoryId !== r.categoryId || fks.subcategoryId !== r.subcategoryId) {
      await db.product.update({ where: { id: r.id }, data: fks });
      updated += 1;
    }
  }
  if (updated || unmatched) log.log?.(`[category-fk] backfill updated=${updated} unmatched=${unmatched}`);
  return { scanned: rows.length, updated, unmatched };
}

module.exports = { resolveCategoryFks, backfillProductCategoryFks, slugify };
