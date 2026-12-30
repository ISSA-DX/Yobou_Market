'use strict';
/**
 * Small additive database upgrades for the hosted PostgreSQL.
 *
 * Production runs with SKIP_DB_PUSH=1, so nothing else brings a new column
 * there, and Prisma selects every column: deploying code before the SQL would
 * break those pages. Rules: only ADD, always IF NOT EXISTS (safe to run at
 * every start), and the same statements at the end of prisma/neon-init.sql.
 */
const STATEMENTS = [
  'ALTER TABLE "ProductChange" ADD COLUMN IF NOT EXISTS "baseStock" INTEGER',
  'ALTER TABLE "ProductChange" ADD COLUMN IF NOT EXISTS "proposedClears" TEXT',
  `CREATE TABLE IF NOT EXISTS "PlatformSetting" (
  "key" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "updatedById" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PlatformSetting_pkey" PRIMARY KEY ("key")
)`,
];

/** @param run executes one SQL statement */
async function upgradeSchema(run) {
  for (const sql of STATEMENTS) await run(sql);
}
module.exports = { upgradeSchema, STATEMENTS };
