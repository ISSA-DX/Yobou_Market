-- P0 foundations (additive). SQLite form; Postgres equivalent is the
-- same columns/tables (see docs/FREE-TESTING-STACK.md for Neon switch).
ALTER TABLE "User" ADD COLUMN "emailVerifiedAt" DATETIME;
ALTER TABLE "Address" ADD COLUMN "phone" TEXT;
ALTER TABLE "Address" ADD COLUMN "quartier" TEXT;
ALTER TABLE "Address" ADD COLUMN "landmark" TEXT;
ALTER TABLE "Order" ADD COLUMN "snapshotPhone" TEXT;
ALTER TABLE "Order" ADD COLUMN "snapshotQuartier" TEXT;
ALTER TABLE "Order" ADD COLUMN "snapshotLandmark" TEXT;
ALTER TABLE "Delivery" ADD COLUMN "deliveryCodeHash" TEXT;
ALTER TABLE "Delivery" ADD COLUMN "deliveryCodeVersion" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Delivery" ADD COLUMN "deliveryCodeAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Delivery" ADD COLUMN "deliveryCodeLockedUntil" DATETIME;
CREATE TABLE "EmailVerificationToken" (
  "id" TEXT NOT NULL PRIMARY KEY, "userId" TEXT NOT NULL, "email" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL, "expiresAt" DATETIME NOT NULL, "usedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EmailVerificationToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "EmailVerificationToken_tokenHash_key" ON "EmailVerificationToken"("tokenHash");
CREATE INDEX "EmailVerificationToken_userId_idx" ON "EmailVerificationToken"("userId");
CREATE TABLE "AdminGrant" (
  "id" TEXT NOT NULL PRIMARY KEY, "userId" TEXT NOT NULL, "tier" TEXT NOT NULL,
  "permissions" TEXT NOT NULL DEFAULT '[]', "status" TEXT NOT NULL DEFAULT 'PENDING',
  "grantedById" TEXT, "expiresAt" DATETIME, "revokedAt" DATETIME, "revokeReason" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "AdminGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AdminGrant_userId_key" ON "AdminGrant"("userId");
CREATE INDEX "AdminGrant_tier_status_idx" ON "AdminGrant"("tier", "status");
CREATE TABLE "AdminInvite" (
  "id" TEXT NOT NULL PRIMARY KEY, "email" TEXT NOT NULL, "name" TEXT,
  "permissions" TEXT NOT NULL DEFAULT '[]', "keyHash" TEXT NOT NULL,
  "keyPrefix" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING',
  "createdById" TEXT NOT NULL, "grantExpiresAt" DATETIME, "expiresAt" DATETIME NOT NULL,
  "acceptedAt" DATETIME, "acceptedByUserId" TEXT, "revokedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdminInvite_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AdminInvite_keyHash_key" ON "AdminInvite"("keyHash");
CREATE INDEX "AdminInvite_email_status_idx" ON "AdminInvite"("email", "status");
