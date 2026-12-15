'use strict';
// Delivery hand-over code (P0): 6 digits, never stored in plaintext.
// The code is derived by HMAC from a server secret + delivery id +
// version, so the customer's tracking view can re-derive and display it
// while the DB only keeps its SHA-256 for verification. Rotating =
// version+1 (re-assignment / lockout recovery by admin re-dispatch).
// Verification is attempt-limited: 5 wrong tries lock for 15 minutes.
const crypto = require('crypto');

const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;
const secret = () =>
  process.env.DELIVERY_CODE_SECRET || process.env.JWT_ACCESS_SECRET || 'dev-delivery-code-secret';

function codeFor(deliveryId, version = 1) {
  const mac = crypto.createHmac('sha256', secret())
    .update(`yobou-delivery:${deliveryId}:${version}`).digest();
  return String(mac.readUInt32BE(0) % 1000000).padStart(6, '0');
}
const hashCode = (code) => crypto.createHash('sha256').update(String(code)).digest('hex');

// Fields to persist when a delivery row is created / rotated.
function codeFields(deliveryId, version = 1) {
  return {
    deliveryCode: null,
    deliveryCodeHash: hashCode(codeFor(deliveryId, version)),
    deliveryCodeVersion: version,
    deliveryCodeAttempts: 0,
    deliveryCodeLockedUntil: null,
  };
}

// Verify a courier-entered code against the stored hash (legacy
// plaintext rows still verify once, then are cleared on delivery).
// Returns 'ok' | 'invalid' | 'locked' | 'none'. Caller persists the
// attempt/lock update via recordFailedAttempt on 'invalid'.
function verifyCode(delivery, entered) {
  const code = String(entered || '').trim();
  if (delivery.deliveryCodeLockedUntil && new Date(delivery.deliveryCodeLockedUntil) > new Date()) {
    return 'locked';
  }
  if (delivery.deliveryCodeHash) {
    const a = Buffer.from(hashCode(code));
    const b = Buffer.from(delivery.deliveryCodeHash);
    return a.length === b.length && crypto.timingSafeEqual(a, b) ? 'ok' : 'invalid';
  }
  if (delivery.deliveryCode) return code === delivery.deliveryCode ? 'ok' : 'invalid';
  return 'none';
}

async function recordFailedAttempt(prisma, delivery) {
  const attempts = (delivery.deliveryCodeAttempts || 0) + 1;
  const locked = attempts >= MAX_ATTEMPTS;
  await prisma.delivery.update({
    where: { id: delivery.id },
    data: {
      deliveryCodeAttempts: locked ? 0 : attempts,
      deliveryCodeLockedUntil: locked ? new Date(Date.now() + LOCK_MS) : null,
    },
  });
  return locked;
}

module.exports = { codeFor, hashCode, codeFields, verifyCode, recordFailedAttempt, MAX_ATTEMPTS, LOCK_MS };
