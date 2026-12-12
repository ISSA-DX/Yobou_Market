// Seeds the database on boot if it's empty.
//
// NOTE (2026-12): the demo seed is DISABLED in production. It used to
// run on Render's free tier so demo accounts and products were available
// the first time the service came online — but on an ephemeral disk the
// database is re-created on every deploy, so it also re-created demo
// accounts with well-known passwords on every boot. The demo seed now
// runs only when SEED_DEMO_ACCOUNTS=1 AND NODE_ENV is not 'production'
// (see below). A production database that is empty stays empty until a
// real admin account is created — create one before going live.
//
// The check is "is the User table empty?" — that's the cheapest query that
// also proves Prisma can read the DB. If anything goes wrong, we log and
// continue so the server still boots (no products is better than no server).
//
// We also run a small **backfill** on every boot. It's idempotent — the
// curated Category table is populated from the seed categories and from
// any category name that already appears on a live product. On a fresh
// DB this is a no-op (the seed already inserted those rows). On a
// long-running DB where the curated table was missing because of an
// older seed, this repairs the gap.

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

// Reuse the helper exposed by the categories route so the boot path
// stays in lockstep with the public /api/categories/backfill endpoint.

const categoriesRouter = require('./routes/categories');

const backfillCategories = categoriesRouter.backfillCategories;

const { backfillLedger } = require('./lib/ledger');
const { backfillProductCategoryFks } = require('./lib/categoryFk');

(async () => {

  try {

    // Garde-fou — le seed démo (comptes aux mots de passe connus + catalogue
    // démo, voir prisma/seed.js) ne tourne que si SEED_DEMO_ACCOUNTS=1 ET
    // que NODE_ENV n'est pas 'production'. Sur un hôte de production dont
    // la base est vide ou éphémère, on NE recrée jamais de comptes démo :
    // il faut créer un vrai compte admin par un autre moyen.
    const demoSeedAllowed = process.env.SEED_DEMO_ACCOUNTS === '1'
      && process.env.NODE_ENV !== 'production';
    const userCount = await prisma.user.count();

    if (userCount === 0) {
      if (!demoSeedAllowed) {
        console.warn('[seed] WARNING: database is empty but the demo seed is disabled (requires SEED_DEMO_ACCOUNTS=1 and NODE_ENV != production). Skipping demo accounts and demo catalogue — no users exist yet. Create a real admin account before going live.');
      } else {
        console.log('[seed] DB empty, running seed...');
        // Delegate to the same seed script used by `npm run seed`.
        delete require.cache[require.resolve('../prisma/seed.js')];
        await require('../prisma/seed.js');
        console.log('[seed] done');
      }
    } else {

      console.log(`[seed] DB already has ${userCount} users, skipping full seed`);

    }

    // Always run the category backfill — idempotent.

    const created = await backfillCategories(prisma);

    if (created.length > 0) {

      console.log(`[seed] backfill created ${created.length} categories`);

    }

    // Credit store balances for orders delivered before the ledger existed — idempotent.

    await backfillProductCategoryFks(prisma);
    const credited = await backfillLedger(prisma);

    if (credited > 0) console.log(`[seed] ledger backfill credited ${credited} orders`);

  } catch (err) {

    console.error('[seed] failed:', err.message);

  } finally {

    await prisma.$disconnect();

  }

})();
