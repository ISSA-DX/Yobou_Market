'use strict';
/**
 * In-process keyed mutex: serializes async critical sections per key.
 * The server runs as a single instance (see rateLimit.js), so this is
 * enough to close check-then-write races that have no DB constraint to
 * lean on (payout balance, refund-per-order, coupon per-user limit).
 * If the API ever scales to several instances, replace with DB-level
 * locking / unique constraints — the call sites stay the same.
 */
const tails = new Map();

function runExclusive(key, fn) {
  const prev = tails.get(key) || Promise.resolve();
  const run = prev.then(fn, fn);
  // Keep the chain alive without retaining results or leaking rejections.
  const tail = run.then(() => {}, () => {});
  tails.set(key, tail);
  tail.then(() => {
    if (tails.get(key) === tail) tails.delete(key);
  });
  return run;
}

module.exports = { runExclusive };
