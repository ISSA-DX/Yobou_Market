// Single-source helper for the review summary numbers used by both
// the public list endpoint and any future "top rated" sort.
//
// Two queries, one transaction is overkill. The aggregate gives us
// (avg, count); the groupBy gives us the per-bucket counts so the
// histogram on the PDP can render in one round-trip.

const { prisma } = require('../prisma');

async function getReviewSummary(productId) {

  const [agg, groups] = await Promise.all([

    prisma.review.aggregate({
      where: { productId },
      _avg: { rating: true },
      _count: { _all: true },
    }),

    prisma.review.groupBy({
      by: ['rating'],
      where: { productId },
      _count: { _all: true },
    }),

  ]);

  // Always return all 5 buckets so the client can render a stable
  // histogram even when some buckets are empty.

  const breakdown = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

  for (const g of groups) {
    breakdown[g.rating] = g._count._all;
  }

  return {
    averageRating: agg._avg.rating || 0,
    reviewCount: agg._count._all,
    breakdown,
  };

}

// Note moyenne d'un vendeur : agrégat de tous les avis déposés sur
// l'ensemble de ses produits. Même arrondi qu'au niveau produit
// (moyenne brute ; l'arrondi à 1 décimale est fait côté client).
async function getVendorRatingSummary(vendorId) {
  const products = await prisma.product.findMany({
    where: { vendorId },
    select: { id: true },
  });
  if (products.length === 0) return { averageRating: 0, reviewCount: 0 };
  const agg = await prisma.review.aggregate({
    where: { productId: { in: products.map((p) => p.id) } },
    _avg: { rating: true },
    _count: { _all: true },
  });
  return {
    averageRating: agg._avg.rating || 0,
    reviewCount: agg._count._all,
  };
}

module.exports = { getReviewSummary, getVendorRatingSummary };
