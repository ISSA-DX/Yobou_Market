const { z } = require('zod');

const email = z.string().trim().email();
const password = z.string().min(8).max(128);

const registerCustomer = z.object({
  name: z.string().min(1).max(120),
  email,
  password,
});

const login = z.object({
  email,
  password,
});

const emptyToUndefined = (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const emptyToNull = (v) => (typeof v === 'string' && v.trim() === '' ? null : v);
const optionalUrl = z.preprocess(emptyToUndefined, z.string().url().optional());
const nullableUrl = z.preprocess(emptyToNull, z.string().url().nullable().optional());

const vendorRegister = z.object({
  name: z.string().min(1).max(120),
  email,
  password,
  businessName: z.string().min(1).max(200),
  phone: z.string().min(5).max(40),
  licenseUrl: optionalUrl,
  categories: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  acceptTerms: z.literal(true),
});

// One row in a product's color/size variant matrix. Free-text color +
// size (the admin UI offers preset datalists but allows custom values);
// per-row stock; id is present on PATCH (existing row) and absent on
// POST (new row). imageUrls is the per-color photo gallery override —
// empty array means "fall back to the product-level imageUrls" on the
// storefront; populated array swaps the carousel when the shopper picks
// this color.
const PRODUCT_KINDS = ['STANDARD', 'READY_MADE', 'FABRIC'];
const productKind = z.enum(PRODUCT_KINDS);
// Clothes demographics; '' = unspecified (non-clothing products).
const AUDIENCES = ['', 'adult', 'teenager', 'children'];
const GENDERS = ['', 'male', 'female', 'unisex'];
const audience = z.enum(AUDIENCES);
const gender = z.enum(GENDERS);

// Duplicate key for a variant row: colour + size + material + quality
// (case/space-insensitive), mirroring the DB @@unique.
const variantKey = (v) => [v.color, v.size, v.material || '', v.quality || '']
  .map((s) => String(s).trim().toLowerCase()).join('|');
const noDuplicateVariants = (rows) => !rows
  || new Set(rows.map(variantKey)).size === rows.length;

const variantInput = z.object({
  id: z.string().optional(),
  color: z.string().trim().min(1).max(40),
  size: z.string().trim().min(1).max(40),
  // Clothes dimensions; empty for ordinary variants. Quality is a free
  // tier label ("standard" | "medium" | "premium" in the UI) — only its
  // length is validated so shops can name their own tiers.
  material: z.string().trim().max(60).default(''),
  quality: z.string().trim().max(40).default(''),
  // Per-variant price in whole FCFA; null/omitted = product price.
  priceCents: z.number().int().positive().nullable().optional().default(null),
  active: z.boolean().default(true),
  sku: z.string().trim().max(64).nullable().optional()
    .transform((v) => (v ? v : null)),
  stock: z.number().int().nonnegative().default(0),
  imageUrls: z.array(z.string()).max(10).default([]),
});

// A category pin: a category name (legacy string form) or
// { name, subcategory } for a specific department. See lib/placement.js.
const categoryPin = z.union([
  z.string().max(80),
  z.object({ name: z.string().max(80), subcategory: z.string().max(80).nullable().optional() }),
]);

const productUpsertBase = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(2000).default(''),
  priceCents: z.number().int().nonnegative(),
  // Optional list/deal price. When set, the storefront shows the
  // strikethrough + "X% off" badge. When null/omitted, no deal is
  // rendered. We enforce compareAt > priceCents as a cross-field
  // invariant so the UI never ends up with a "deal" that isn't
  // actually cheaper than the current price.
  compareAtPriceCents: z.number().int().nonnegative().nullable().optional(),
  category: z.string().min(1).max(80),
  // Optional subcategory within `category`. Empty string / null = none.
  subcategory: z.string().max(80).nullable().optional(),
  // STANDARD | READY_MADE (finished clothes) | FABRIC (sold by length).
  productKind: productKind.default('STANDARD'),
  audience: audience.default(''),
  gender: gender.default(''),
  imageUrls: z.array(z.string()).default([]),
  stock: z.number().int().nonnegative().default(0),
  status: z.enum(['LIVE', 'DRAFT', 'HIDDEN']).default('LIVE'),
  // Optional color/size variants. When at least one row is provided the
  // server computes Product.stock = sum(variants.stock). When empty,
  // the legacy single stock value is used. Capped at 200 rows per
  // product to guard against oversize bodies.
  variants: z.array(variantInput).max(200).default([])
    .refine(noDuplicateVariants,
      { message: 'Duplicate variant color/size/material/quality combination' }),
  // Placement flags — which shopper surfaces this product should
  // appear on. Defaults: home/deals/search ON, flash OFF. The route
  // handlers (admin POST/PATCH, change approve) write these to the
  // Product row; the public list endpoint filters on them. See
  // server/src/routes/products.js for the read side.
  showOnHome: z.boolean().default(true),
  showOnDeals: z.boolean().default(true),
  showOnFlashDeals: z.boolean().default(false),
  showOnSearch: z.boolean().default(true),
  showOnRecentDeals: z.boolean().default(false),
  showOnNewArrivals: z.boolean().default(true),
  showOnCategorySpotlight: z.boolean().default(false),
  showOnBestSellers: z.boolean().default(true),
  // Home deals window + pin (lib/home.js). Null clears the bound/pin;
  // omitted on PATCH leaves the stored value alone (partial schema).
  dealStartsAt: z.string().datetime({ offset: true }).nullable().optional(),
  dealEndsAt: z.string().datetime({ offset: true }).nullable().optional(),
  homePinOrder: z.number().int().min(0).max(10000).nullable().optional(),
  // Extra category / department pages this product also appears on, in
  // addition to its primary category. Normalized server-side
  // (lib/placement.js normalizeExtraCategories).
  extraCategories: z.array(categoryPin).max(10).default([]),
});
const productUpsert = productUpsertBase.refine(
  (d) => d.status !== 'LIVE' || d.priceCents > 0,
  { message: 'A LIVE product must have a price above 0 FCFA', path: ['priceCents'] }
).refine(
  // A deal is only valid if it's strictly more expensive than the
  // current price. A non-null compareAtPriceCents <= priceCents would
  // either be a no-op (visual bug) or a price hike mislabelled as a
  // discount — reject so the form can correct the input.
  (d) => d.compareAtPriceCents == null || d.compareAtPriceCents > d.priceCents,
  { message: 'compareAtPriceCents must be greater than priceCents', path: ['compareAtPriceCents'] }
).refine(
  (d) => !d.dealStartsAt || !d.dealEndsAt || new Date(d.dealEndsAt) >= new Date(d.dealStartsAt),
  { message: 'dealEndsAt must not be before dealStartsAt', path: ['dealEndsAt'] }
);

// Partial form for PATCH /api/products/:id. The cross-field rule
// (compareAt > price) only kicks in when BOTH fields are present in the
// body — otherwise we'd reject a partial update that just sets the
// compareAt without touching the price. The route handler re-validates
// against the live product on vendor-update approval.
const productUpsertPartial = productUpsertBase.partial().refine(
  (d) => d.compareAtPriceCents == null
    || d.priceCents == null
    || d.compareAtPriceCents > d.priceCents,
  { message: 'compareAtPriceCents must be greater than priceCents', path: ['compareAtPriceCents'] }
).refine(
  (d) => !d.dealStartsAt || !d.dealEndsAt || new Date(d.dealEndsAt) >= new Date(d.dealStartsAt),
  { message: 'dealEndsAt must not be before dealStartsAt', path: ['dealEndsAt'] }
);

const cartAdd = z.object({
  productId: z.string(),
  // Optional. When the product has variants, the shopper's selected
  // (color, size) row is sent so the cart's stock check is per-variant.
  // Null on legacy single-stock products.
  variantId: z.string().nullable().optional(),
  quantity: z.number().int().positive().max(99),
});

const address = z.object({
  recipientName: z.string().min(1).max(120).optional(),
  // COD delivery in Mali: courier needs a reachable phone + quartier;
  // landmark (repère) optional but strongly encouraged in the UI.
  phone: z.string().trim().min(8).max(20),
  quartier: z.string().trim().min(2).max(120),
  landmark: z.string().trim().max(200).optional(),
  line1: z.string().min(1).max(300),
  city: z.string().min(1).max(120),
  state: z.string().min(1).max(120),
  postal: z.string().min(1).max(40),
  isDefault: z.boolean().optional(),
});

const MOBILE_MONEY_PROVIDERS = ['MPESA', 'MTN', 'AIRTEL', 'ORANGE', 'MOBICASH', 'ORANGE_MONEY'];

const mobileMoney = z.object({
  provider: z.enum(MOBILE_MONEY_PROVIDERS),
  phone: z.string().min(8).max(20),
  country: z.string().length(2),
});

const mobileMoneyMethodCreate = z.object({
  provider: z.enum(MOBILE_MONEY_PROVIDERS),
  phone: z.string().min(8).max(20),
  country: z.string().length(2),
  isDefault: z.boolean().optional().default(false),
});

const orderCreate = z.object({
  addressId: z.string(),
  paymentMethod: z.enum(['CARD', 'PAYPAL', 'COD', 'MOBILE_MONEY']),
  card: z
    .object({
      number: z.string().min(12).max(25),
      name: z.string().min(1).max(120),
      expiry: z.string().min(4).max(7), // MM/YY
      cvv: z.string().min(3).max(4),
    })
    .optional(),
  // Optional promo code (see lib/coupons.js).
  couponCode: z.string().trim().max(40).optional(),
  mobileMoney: mobileMoney.optional(),
}).refine(
  (data) => data.paymentMethod !== 'CARD' || (data.card && data.card.number && data.card.cvv),
  { message: 'Card details are required for card payments', path: ['card'] }
).refine(
  (data) => data.paymentMethod !== 'MOBILE_MONEY' || data.mobileMoney,
  { message: 'Mobile money details are required for mobile money payments', path: ['mobileMoney'] }
);

const orderStatus = z.object({
  status: z.enum(['PLACED', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUNDED']),
});

// Admin-only cancel: requires a reason and optional stock-restore flag.
const orderCancel = z.object({
  reason: z.string().min(3).max(500),
  restoreStock: z.boolean().optional().default(true),
});

// Ship action: carrier + tracking number + optional ETA. Used by both
// vendor and admin when transitioning to SHIPPED.
const CARRIERS = ['DHL', 'FedEx', 'UPS', 'USPS', 'YobouDirect', 'Other'];
const orderShip = z.object({
  carrier: z.enum(CARRIERS),
  trackingNumber: z.string().min(1).max(100),
  estimatedDelivery: z
    .string()
    .datetime()
    .optional()
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  note: z.string().max(500).optional(),
});

// Vendor submits a product change for admin approval.
// action: CREATE (productId null) | UPDATE (productId required) | DELETE (productId required)
const productChangeCreate = z.object({
  productId: z.string().optional(),
  action: z.enum(['CREATE', 'UPDATE', 'DELETE']),
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).optional(),
  priceCents: z.number().int().positive().max(1000000000).optional(),
  // Same deal-price rules as productUpsert, but we can't enforce the
  // "compareAt > price" cross-field rule at parse time because the
  // existing priceCents may be coming from the live product (not in
  // the body). The approve path (server/src/routes/productChanges.js)
  // re-validates against the live product on apply and rejects with
  // a clear error if the rule would be violated.
  compareAtPriceCents: z.number().int().nonnegative().nullable().optional(),
  category: z.string().min(1).max(80).optional(),
  subcategory: z.string().max(80).nullable().optional(),
  productKind: productKind.optional(),
  audience: audience.optional(),
  gender: gender.optional(),
  imageUrls: z.array(z.string().max(500)).max(12).optional(),
  stock: z.number().int().nonnegative().max(1000000).optional(),
  status: z.enum(['LIVE', 'DRAFT', 'HIDDEN']).optional(),
  // Vendor's proposed variant snapshot. When present, admin approval
  // applies it; when absent, existing variants (if any) are left alone.
  variants: z.array(variantInput).max(200).optional()
    .refine(noDuplicateVariants,
      { message: 'Duplicate variant color/size/material/quality combination' }),
  // Placement flags. Same null-vs-explicit convention as the other
  // proposed* fields on UPDATE (null = "leave the existing Product
  // value alone"). On CREATE the approve path falls through to the
  // schema defaults when null, so vendors don't have to opt in to
  // publish a new product.
  showOnHome: z.boolean().optional(),
  showOnDeals: z.boolean().optional(),
  showOnFlashDeals: z.boolean().optional(),
  showOnSearch: z.boolean().optional(),
  showOnRecentDeals: z.boolean().optional(),
  showOnNewArrivals: z.boolean().optional(),
  showOnCategorySpotlight: z.boolean().optional(),
  showOnBestSellers: z.boolean().optional(),
  dealStartsAt: z.string().datetime({ offset: true }).nullable().optional(),
  dealEndsAt: z.string().datetime({ offset: true }).nullable().optional(),
  homePinOrder: z.number().int().min(0).max(10000).nullable().optional(),
  // Additional category pin targets. Server-side normalized on apply.
  extraCategories: z.array(categoryPin).max(10).optional(),
}).refine(
  (d) => d.action === 'CREATE' || !!d.productId,
  { message: 'productId is required for UPDATE/DELETE', path: ['productId'] }
).refine(
  (d) => d.action !== 'CREATE' || (d.name && d.category && d.priceCents !== undefined),
  { message: 'name, category, priceCents are required for CREATE', path: ['name'] }
).refine(
  // On CREATE the body must satisfy the same invariant as productUpsert.
  // For UPDATE the existing priceCents lives on the product row, so we
  // re-check on apply in the route handler.
  (d) => {
    if (d.action !== 'CREATE') return true;
    if (d.compareAtPriceCents == null) return true;
    return typeof d.priceCents === 'number' && d.compareAtPriceCents > d.priceCents;
  },
  { message: 'compareAtPriceCents must be greater than priceCents', path: ['compareAtPriceCents'] }
);

const adminReview = z.object({
  adminNote: z.string().max(1000).optional(),
});

// Customer requests a refund on a delivered order.
const refundCreate = z.object({
  orderId: z.string(),
  reason: z.string().min(3).max(1000),
  amountCents: z.number().int().positive().optional(),
});

// Admin creates an already-approved vendor directly with an initial password.
const adminVendorCreate = z.object({
  name: z.string().min(1).max(120),
  email,
  password,
  businessName: z.string().min(1).max(200),
  phone: z.string().min(5).max(40),
  licenseUrl: z.string().url().optional(),
  categories: z.array(z.string()).default([]),
});

// Vendor updates their own business profile. Empty body is rejected so
// we always emit an audit entry.
const vendorSelfUpdate = z.object({
  businessName: z.string().min(1).max(200).optional(),
  phone: z.string().min(5).max(40).optional(),
  licenseUrl: nullableUrl,
  categories: z.array(z.string().min(1).max(80)).max(20).optional(),
  logoUrl: nullableUrl,
  bannerUrl: nullableUrl,
  description: z.string().max(600).nullable().optional(),
}).refine((d) => Object.keys(d).length > 0, { message: 'no fields to update' });

const categoryCreate = z.object({
  name: z.string().min(1).max(80),
  slug: z.string().min(1).max(80).optional(),
  imageUrl: z.string().max(500).nullable().optional(),
  icon: z.string().max(60).nullable().optional(),
  featured: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

const categoryUpdate = z.object({
  name: z.string().min(1).max(80).optional(),
  slug: z.string().min(1).max(80).optional(),
  isActive: z.boolean().optional(),
  // Editorial content for the shopper category page.
  icon: z.string().max(60).nullable().optional(),
  imageUrl: z.string().max(500).nullable().optional(),
  tagline: z.string().max(160).nullable().optional(),
  description: z.string().max(1200).nullable().optional(),
  featured: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  guide: z.array(z.object({
    title: z.string().min(1).max(80),
    body: z.string().min(1).max(500),
  })).max(8).optional(),
  faqs: z.array(z.object({
    q: z.string().min(1).max(160),
    a: z.string().min(1).max(600),
  })).max(12).optional(),
}).refine((d) => Object.keys(d).length > 0, { message: 'no fields to update' });

const subcategoryCreate = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(240).default(''),
  icon: z.string().max(60).nullable().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

const guideItems = z.array(z.object({
  title: z.string().min(1).max(80),
  body: z.string().min(1).max(500),
})).max(8);
const faqItems = z.array(z.object({
  q: z.string().min(1).max(160),
  a: z.string().min(1).max(600),
})).max(12);

const subcategoryUpdate = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().max(240).optional(),
  icon: z.string().max(60).nullable().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  isActive: z.boolean().optional(),
  // Department page content.
  heroImageUrl: z.string().max(500).refine((v) => /^https?:\/\//.test(v) || /^\/[A-Za-z0-9/_\-.]+$/.test(v), { message: 'Must be an image URL or an in-app image path' }).nullable().optional(),
  intro: z.string().max(1200).nullable().optional(),
  guide: guideItems.optional(),
  faqs: faqItems.optional(),
}).refine((d) => Object.keys(d).length > 0, { message: 'no fields to update' });

// An image reference: a full URL (uploads) or an in-app asset path such
// as /seed-images/demo/x.svg (bundled with every app).
const imageRef = z.string().max(500).refine((v) => /^https?:\/\//.test(v) || /^\/[A-Za-z0-9/_\-.]+$/.test(v), { message: 'Must be an image URL or an in-app image path' });

// Campaign banner (admin). linkUrl must be an in-app path — checked in
// the route with lib/merch.isInternalLink.
const optionalDate = z.union([z.string().datetime({ offset: true }), z.string().date()]).nullable().optional();
const campaignFields = {
  title: z.string().trim().min(1).max(80),
  subtitle: z.string().trim().max(160).nullable().optional(),
  ctaLabel: z.string().trim().min(1).max(30).optional(),
  linkUrl: z.string().trim().min(1).max(300),
  imageUrl: imageRef.nullable().optional(),
  category: z.string().trim().min(1).max(80),
  subcategory: z.string().trim().max(80).nullable().optional(),
  isActive: z.boolean().optional(),
  startsAt: optionalDate,
  endsAt: optionalDate,
  sortOrder: z.number().int().min(0).max(10000).optional(),
};
const campaignCreate = z.object(campaignFields);
const campaignUpdate = z.object({
  ...Object.fromEntries(Object.entries(campaignFields).map(([k, v]) => [k, v.optional()])),
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
  reviewNote: z.string().max(300).nullable().optional(),
}).refine((d) => Object.keys(d).length > 0, { message: 'no fields to update' });

// Partner banner request: links to their own store or one of their products.
const vendorCampaignRequest = z.object({
  title: campaignFields.title,
  subtitle: campaignFields.subtitle,
  ctaLabel: campaignFields.ctaLabel,
  imageUrl: campaignFields.imageUrl,
  category: campaignFields.category,
  subcategory: campaignFields.subcategory,
  startsAt: optionalDate,
  endsAt: optionalDate,
  target: z.enum(['store', 'product']),
  productId: z.string().max(80).optional(),
});

const collectionRule = z.object({
  maxPriceCents: z.number().int().positive().max(100000000).nullable().optional(),
  minDiscountPct: z.number().int().min(1).max(95).nullable().optional(),
  inStockOnly: z.boolean().optional(),
  sort: z.enum(['newest', 'price-asc', 'discount']).optional(),
});
const collectionFields = {
  name: z.string().trim().min(1).max(80),
  description: z.string().max(300).optional(),
  category: z.string().trim().min(1).max(80),
  subcategory: z.string().trim().max(80).nullable().optional(),
  mode: z.enum(['MANUAL', 'RULE']),
  productIds: z.array(z.string().max(80)).max(60).optional(),
  rule: collectionRule.optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
};
const collectionCreate = z.object(collectionFields);
const collectionUpdate = z.object(
  Object.fromEntries(Object.entries(collectionFields).map(([k, v]) => [k, v.optional()])),
).refine((d) => Object.keys(d).length > 0, { message: 'no fields to update' });

// Review payload submitted by a customer. rating is the only numeric
// field; title is the headline shown in the list, body is the long
// text. The 1..5 range and the size caps are the only hard rules —
// profanity / moderation is out of scope for this iteration.
const reviewCreate = z.object({
  rating: z.number().int().min(1).max(5),
  title: z.string().min(1).max(200),
  body: z.string().min(1).max(2000),
});

// Query string for the public review list. `rating` filters the list
// down to a single histogram bucket (the user clicked a bar). `sort`
// is the obvious three: most recent, highest first, lowest first.
// `offset` is capped to keep the deep-pagination scan bounded.
const reviewListQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
  sort: z.enum(['recent', 'highest', 'lowest']).default('recent'),
  rating: z.coerce.number().int().min(1).max(5).optional(),
});

// Query string for the public product list (GET /api/products).
// `category` is the existing exact-string match on Product.category.
// `q` is a contains search across name + category + description.
// The four showOn* filters let the admin preview a specific surface
// and (eventually) let the shopper pick "show only on flash" / etc.
// All four default to "no filter" (null = skip the predicate).
// Query-string booleans need explicit coercion: z.coerce.boolean() would
// turn 'false' into true (Boolean('false') === true), which would make
// `?showOnHome=false` match products with showOnHome: true. This preprocessor
// accepts the common truthy/falsy spellings and rejects anything else so the
// route's where-clause can rely on the parsed value.
const queryBool = z.preprocess((v) => {
  if (typeof v === 'boolean') return v;
  if (typeof v !== 'string') return v;
  const s = v.toLowerCase();
  if (s === 'true' || s === '1') return true;
  if (s === 'false' || s === '0') return false;
  return v; // z.boolean() below will reject
}, z.boolean());

const SORT_VALUES = ['featured', 'price-asc', 'price-desc', 'name-asc', 'newest'];

// Phase-0 storefront search + faceted filter query schema.
// `vendor` accepts a vendor id (cuid). `minPrice`/`maxPrice` are cents.
// `inStock` borrows the `queryBool` preprocessor so 'true'/'false'/'1'/'0'
// all coerce consistently. `pageSize` caps at 60 to keep payloads bounded;
// `limit` is a legacy alias kept for the unfiltered lists on the home page
// (default 60) — the route handler picks the effective page size from
// pageSize ?? limit ?? 60 in that priority order.
const productListQuery = z.object({
  q: z.string().min(1).max(200).optional(),
  category: z.string().min(1).max(80).optional(),
  subcategory: z.string().min(1).max(80).optional(),
  vendor: z.string().min(1).max(80).optional(),
  audience: z.enum(['adult', 'teenager', 'children']).optional(),
  gender: z.enum(['male', 'female', 'unisex']).optional(),
  minPrice: z.coerce.number().int().min(0).max(100000000).optional(),
  maxPrice: z.coerce.number().int().min(0).max(100000000).optional(),
  inStock: queryBool.optional(),
  sort: z.enum(SORT_VALUES).default('featured'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  showOnHome: queryBool.optional(),
  showOnDeals: queryBool.optional(),
  showOnFlashDeals: queryBool.optional(),
  showOnSearch: queryBool.optional(),
  showOnRecentDeals: queryBool.optional(),
  showOnNewArrivals: queryBool.optional(),
  showOnCategorySpotlight: queryBool.optional(),
  showOnBestSellers: queryBool.optional(),
}).refine(
  (d) => d.minPrice == null || d.maxPrice == null || d.minPrice <= d.maxPrice,
  { message: 'minPrice must be <= maxPrice', path: ['minPrice'] }
);

// Home page sections + scheduled deals (lib/home.js, routes/home.js).
const HOME_SECTION_TYPES = ['hero', 'category_rail', 'deals', 'best_sellers', 'new_arrivals', 'trusted_stores', 'trust'];
const DEAL_SOURCES = ['pinned', 'best_sellers', 'biggest_discount', 'new_arrivals'];
const homeSectionConfig = z.object({
  maxItems: z.number().int().min(1).max(60).optional(),
}).passthrough();
const homeSectionCreate = z.object({
  type: z.enum(HOME_SECTION_TYPES),
  titleFr: z.string().trim().min(1).max(120),
  titleEn: z.string().trim().min(1).max(120),
  enabled: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  config: homeSectionConfig.optional(),
});
const homeSectionUpdate = z.object({
  type: z.enum(HOME_SECTION_TYPES).optional(),
  titleFr: z.string().trim().min(1).max(120).optional(),
  titleEn: z.string().trim().min(1).max(120).optional(),
  enabled: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  config: homeSectionConfig.optional(),
}).refine((d) => Object.keys(d).length > 0, { message: 'no fields to update' });

const dealFields = {
  titleFr: z.string().trim().min(1).max(120),
  titleEn: z.string().trim().min(1).max(120),
  startsAt: optionalDate,
  endsAt: optionalDate,
  source: z.enum(DEAL_SOURCES).default('pinned'),
  maxItems: z.number().int().min(1).max(60).default(12),
  productIds: z.array(z.string().min(1).max(80)).max(60).default([]),
  enabled: z.boolean().default(true),
};
const dealCreate = z.object(dealFields).refine(
  (d) => !d.startsAt || !d.endsAt || new Date(d.endsAt) >= new Date(d.startsAt),
  { message: 'endsAt must not be before startsAt', path: ['endsAt'] }
);
const dealUpdate = z.object(
  Object.fromEntries(Object.entries(dealFields).map(([k, v]) => [k, v.optional()]))
).refine((d) => Object.keys(d).length > 0, { message: 'no fields to update' })
  .refine(
    (d) => !d.startsAt || !d.endsAt || new Date(d.endsAt) >= new Date(d.startsAt),
    { message: 'endsAt must not be before startsAt', path: ['endsAt'] }
  );

const reorderIds = z.object({
  ids: z.array(z.string().min(1).max(80)).min(1).max(200),
}).refine((d) => new Set(d.ids).size === d.ids.length, { message: 'ids must be unique', path: ['ids'] });

// Home marketing slides (lib/home.js, routes/home.js). FR+EN titles are
// required; body/cta are optional per language. durationSec is clamped
// to 2..15s rather than rejected, so an admin slider can never produce
// an unusable carousel timing. linkId is a category/product/shop id, a
// category slug, or (linkType=page) an in-app path — resolution to the
// shopper `to` path happens server-side in lib/home.js.
const HOME_SLIDE_TYPES = ['lifestyle', 'deal', 'new_arrivals', 'local_shops', 'category_spotlight', 'trust_cod', 'seller_recruitment', 'seasonal'];
const HOME_SLIDE_LINK_TYPES = ['category', 'product', 'deal', 'shop', 'page'];
const slideDuration = z.number().finite().transform((v) => Math.min(15, Math.max(2, Math.round(v))));
const slideText = (max) => z.string().trim().max(max).nullable().optional();
const homeSlideFields = {
  type: z.enum(HOME_SLIDE_TYPES),
  imageUrl: imageRef.nullable().optional(),
  titleFr: z.string().trim().min(1).max(120),
  titleEn: z.string().trim().min(1).max(120),
  bodyFr: slideText(240),
  bodyEn: slideText(240),
  ctaFr: slideText(40),
  ctaEn: slideText(40),
  linkType: z.enum(HOME_SLIDE_LINK_TYPES).nullable().optional(),
  linkId: slideText(300),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  isActive: z.boolean().optional(),
  startsAt: optionalDate,
  endsAt: optionalDate,
  durationSec: slideDuration.optional(),
};
const homeSlideCreate = z.object({
  ...homeSlideFields,
  type: homeSlideFields.type.default('lifestyle'),
  isActive: z.boolean().default(true),
  durationSec: slideDuration.default(4),
}).refine(
  (d) => !d.startsAt || !d.endsAt || new Date(d.endsAt) >= new Date(d.startsAt),
  { message: 'endsAt must not be before startsAt', path: ['endsAt'] }
);
const homeSlideUpdate = z.object(homeSlideFields).partial()
  .refine((d) => Object.keys(d).length > 0, { message: 'no fields to update' })
  .refine(
    (d) => !d.startsAt || !d.endsAt || new Date(d.endsAt) >= new Date(d.startsAt),
    { message: 'endsAt must not be before startsAt', path: ['endsAt'] }
  );

// Admin category patch via /api/admin/categories/:id (home rail fields).
const adminCategoryUpdate = z.object({
  imageUrl: imageRef.nullable().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  icon: z.string().max(60).nullable().optional(),
  featured: z.boolean().optional(),
  isActive: z.boolean().optional(),
}).refine((d) => Object.keys(d).length > 0, { message: 'no fields to update' });

module.exports = {
  registerCustomer,
  login,
  vendorRegister,
  vendorSelfUpdate,
  productUpsert,
  productUpsertPartial,
  productChangeCreate,
  variantInput,
  PRODUCT_KINDS,
  AUDIENCES,
  GENDERS,
  adminReview,
  refundCreate,
  adminVendorCreate,
  cartAdd,
  address,
  orderCreate,
  orderStatus,
  orderCancel,
  orderShip,
  CARRIERS,
  categoryCreate,
  categoryUpdate,
  subcategoryCreate,
  subcategoryUpdate,
  campaignCreate,
  campaignUpdate,
  vendorCampaignRequest,
  collectionCreate,
  collectionUpdate,
  reviewCreate,
  reviewListQuery,
  productListQuery,
  HOME_SECTION_TYPES,
  DEAL_SOURCES,
  homeSectionCreate,
  homeSectionUpdate,
  dealCreate,
  dealUpdate,
  reorderIds,
  HOME_SLIDE_TYPES,
  HOME_SLIDE_LINK_TYPES,
  homeSlideCreate,
  homeSlideUpdate,
  adminCategoryUpdate,
  MOBILE_MONEY_PROVIDERS,
  mobileMoney,
  mobileMoneyMethodCreate,
};
