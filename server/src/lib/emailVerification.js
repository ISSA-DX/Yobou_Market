'use strict';
// Email ownership proof, same hashed-token pattern as passwordReset.js.
// Required before: main-admin bootstrap, delegate grant activation.
// Customers may browse/order unverified for now (no lockout of existing
// accounts); verification state is exposed in publicUser.
const crypto = require('crypto');
const { prisma } = require('../prisma');
const { appUrl, appForRole } = require('./appUrls');
const { sendMail, verifyEmailEmail } = require('./mailer');

const TTL_HOURS = 24;
const hash = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

async function issueVerificationLink(user) {
  if (!user || /@guest\.local$/i.test(user.email)) return null;
  const token = crypto.randomBytes(32).toString('base64url');
  await prisma.emailVerificationToken.updateMany({
    where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() },
  });
  await prisma.emailVerificationToken.create({
    data: {
      userId: user.id, email: user.email, tokenHash: hash(token),
      expiresAt: new Date(Date.now() + TTL_HOURS * 3600 * 1000),
    },
  });
  const url = appUrl(appForRole(user.role), `verify-email?token=${encodeURIComponent(token)}`);
  await sendMail({ to: user.email, ...verifyEmailEmail({ name: user.name, url, hours: TTL_HOURS, language: user.language }) });
  return { url, expiresInHours: TTL_HOURS };
}

// Returns updated user; throws EMAIL_TOKEN_INVALID. Activates a pending
// delegate grant (invite accepted before verification) in the same tx.
async function consumeVerificationToken(token) {
  const row = await prisma.emailVerificationToken.findUnique({
    where: { tokenHash: hash(token || '') }, include: { user: true },
  });
  if (!row || row.usedAt || row.expiresAt < new Date() || row.user.disabledAt
      || row.email !== row.user.email) {
    throw new Error('EMAIL_TOKEN_INVALID');
  }
  return prisma.$transaction(async (tx) => {
    const claimed = await tx.emailVerificationToken.updateMany({
      where: { id: row.id, usedAt: null, expiresAt: { gte: new Date() } },
      data: { usedAt: new Date() },
    });
    if (claimed.count === 0) throw new Error('EMAIL_TOKEN_INVALID');
    const grant = await tx.adminGrant.findUnique({ where: { userId: row.userId } });
    const activate = grant && grant.status === 'PENDING';
    if (activate) {
      await tx.adminGrant.update({ where: { id: grant.id }, data: { status: 'ACTIVE' } });
    }
    return tx.user.update({
      where: { id: row.userId },
      data: {
        emailVerifiedAt: new Date(),
        ...(activate ? { role: 'ADMIN' } : {}),
      },
      include: { vendor: true },
    });
  });
}

module.exports = { issueVerificationLink, consumeVerificationToken, TTL_HOURS };
