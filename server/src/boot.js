// Boot wrapper — runs the schema sync and seeds the DB if empty,
// then starts the API. Used as the Render start command.
//
// Two database modes, chosen by DATABASE_URL:
//   - postgres://…  → Neon pilot. DATABASE_URL/DIRECT_URL from the
//     environment are used as-is (never overwritten), the generated
//     prisma/schema.postgres.prisma is synced with `prisma db push`.
//     See docs/FREE-TESTING-STACK.md.
//     SKIP_DB_PUSH=1 skips that sync (staging workaround when the host
//     cannot reach Neon on 5432, P1001): initialise the database once
//     with server/prisma/neon-init.sql in the Neon SQL Editor instead.
//     A postgres DATABASE_URL is still required in that mode.
//   - anything else → local SQLite file on the data dir (below).
//
// Why the SQLite path exists:
// 1. Render's persistent disk isn't always mounted by the time
//    `prisma db push` runs (the disk is documented as not accessible
//    during pre-deploy / build phases, and there have been edge
//    cases where it isn't ready at start either). If /var/data
//    isn't writable we transparently fall back to /tmp/yobou-data
//    so the service still boots — the data just won't persist
//    across deploys.
// 2. We also create the upload dir here (it might be on the disk
//    too) and print the resolved paths so the Render logs make it
//    obvious where state lives.
//
// Order: ensure dirs → run prisma db push → seed if empty → start app.

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const IS_POSTGRES = /^postgres(ql)?:\/\//.test(process.env.DATABASE_URL || '');

function pickWritableDir(candidates) {
  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      // Probe for write permission
      const probe = path.join(dir, '.write-probe');
      fs.writeFileSync(probe, 'ok');
      fs.unlinkSync(probe);
      return dir;
    } catch (err) {
      console.warn(`[boot] dir ${dir} not writable (${err.code || err.message}); trying next`);
    }
  }
  throw new Error('No writable data directory found. Tried: ' + candidates.join(', '));
}

// Pick the data dir. Order of preference:
//   1. $DATA_DIR env var (set by Render for the persistent disk)
//   2. /var/data (Render's documented mount path for the disk)
//   3. /tmp/yobou-data (always writable, ephemeral)
const DATA_DIR = process.env.DATA_DIR || pickWritableDir([
  '/var/data',
  path.resolve(process.cwd(), 'data'),
  '/tmp/yobou-data',
]);

const UPLOAD_DIR = process.env.UPLOAD_DIR
  ? process.env.UPLOAD_DIR
  : path.join(DATA_DIR, 'uploads');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
process.env.UPLOAD_DIR = UPLOAD_DIR;

if (IS_POSTGRES) {
  // Neon: keep the environment's DATABASE_URL (pooled) and DIRECT_URL.
  // The generated Postgres schema must exist for db push; regenerate it
  // here too so a plain `node src/boot.js` works without the build step.
  require('../scripts/make-postgres-schema.js').main();
  console.log('[boot] DATABASE_URL is PostgreSQL (Neon) — using env as-is');
} else {
  // SQLite: point Prisma at the resolved data-dir file.
  const dbFile = path.join(DATA_DIR, 'dev.db');
  process.env.DATABASE_URL = `file:${dbFile}`;
  console.log(`[boot] DATABASE_URL = file:${dbFile} (SQLite)`);
}
console.log(`[boot] DATA_DIR = ${DATA_DIR}`);
console.log(`[boot] UPLOAD_DIR = ${UPLOAD_DIR}`);

// The build command runs `prisma generate` (against the Postgres schema
// on the Neon deploy — see render.neon.yaml); re-running it at boot OOM-
// crashed Render's 512MB free tier, so boot only syncs the schema.
try {
  if (process.env.SKIP_DB_PUSH === '1') {
    if (!IS_POSTGRES) {
      console.error('[boot] SKIP_DB_PUSH=1 requires a postgres:// DATABASE_URL; refusing to boot on SQLite with schema sync skipped.');
      process.exit(1);
    }
    console.warn('[boot] SKIP_DB_PUSH=1 — skipping prisma db push. Schema must already exist (server/prisma/neon-init.sql run in Neon SQL Editor).');
  } else if (IS_POSTGRES) {
    // migrations/ are SQLite-era; db push from the generated Postgres
    // schema is the pilot sync path (idempotent, no migration files).
    console.log('[boot] Running prisma db push (PostgreSQL schema)...');
    execSync('npx prisma db push --skip-generate --schema prisma/schema.postgres.prisma', {
      stdio: 'inherit',
      env: process.env,
    });
  } else if (process.env.MIGRATIONS_ENABLED === '1') {
    console.log('[boot] Running prisma migrate deploy (MIGRATIONS_ENABLED=1)...');
    execSync('npx prisma migrate deploy --skip-generate', {
      stdio: 'inherit',
      env: process.env,
    });
  } else {
    console.log('[boot] Running prisma db push (SQLite dev mode)...');
    execSync('npx prisma db push --skip-generate', {
      stdio: 'inherit',
      env: process.env,
    });
  }
} catch (err) {
  console.error('[boot] prisma schema sync failed:', err.message);
  process.exit(1);
}

async function start() {
  if (IS_POSTGRES) {
    // Additive columns/tables this version needs (lib/schemaUpgrade.js).
    const { prisma } = require('./prisma');
    await require('./lib/schemaUpgrade').upgradeSchema((sql) => prisma.$executeRawUnsafe(sql));
    console.log('[boot] Schema additions checked');
  }

  // Seed if empty
  console.log('[boot] Running seedIfEmpty...');
  require('./seedIfEmpty.js');

  // Boot the API
  console.log('[boot] Starting API...');
  const app = require('./index.js');
  const port = Number(process.env.PORT || 4000);
  app.listen(port, () => {
    console.log(`[yobou] api listening on http://localhost:${port}`);
  });
}

start().catch((err) => {
  console.error('[boot] start failed:', err.message);
  process.exit(1);
});
