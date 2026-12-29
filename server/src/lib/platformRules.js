'use strict';
/**
 * Platform rules — the business limits an admin controls from
 * Admin → Platform rules (GET/PATCH /api/admin/platform-rules).
 *
 * Every rule has a default here, so an empty table behaves sensibly and a
 * database that has not been upgraded yet never takes the API down.
 * Amounts are whole FCFA, like every other stored price.
 */
const { z } = require('zod');
const { prisma } = require('../prisma');

const int = (min, max) => z.number().int().min(min).max(max);
const RULES = {
  // Master switches
  acceptingOrders: { default: true, schema: z.boolean() },
  acceptingPartnerApplications: { default: true, schema: z.boolean() },
  // Partner catalogue
  partnerStockAutoApply: { default: false, schema: z.boolean() },
  partnerMaxProducts: { default: 500, schema: int(1, 100000) },
  partnerMaxPendingChanges: { default: 50, schema: int(1, 1000) },
  partnerMaxDiscountPercent: { default: 90, schema: int(1, 99) },
  // Partner money
  payoutHoldDays: { default: 7, schema: int(0, 60) },
  payoutMinFcfa: { default: 1000, schema: int(1, 100000000) },
  partnerSelfDelivery: { default: true, schema: z.boolean() },
  partnerMaxDebtFcfa: { default: 100000, schema: int(0, 1000000000) },
  // Delivery
  courierCashLimitFcfa: { default: 500000, schema: int(0, 1000000000) },
};

const DEFAULTS = Object.fromEntries(Object.entries(RULES).map(([k, r]) => [k, r.default]));
const rulesPatch = z.object(
  Object.fromEntries(Object.entries(RULES).map(([k, r]) => [k, r.schema.optional()])),
).strict();

async function getRules(db = prisma) {
  let rows = [];
  try {
    rows = await db.platformSetting.findMany();
  } catch (err) {
    // P2021 = table missing (database not upgraded): use the defaults.
    if (err.code !== 'P2021') throw err;
  }
  const rules = { ...DEFAULTS };
  for (const row of rows) {
    if (!RULES[row.key]) continue;
    try {
      const parsed = RULES[row.key].schema.safeParse(JSON.parse(row.value));
      if (parsed.success) rules[row.key] = parsed.data;
    } catch { /* unreadable row: keep the default */ }
  }
  return rules;
}

async function saveRules(patch, userId) {
  const entries = Object.entries(patch);
  await prisma.$transaction(entries.map(([key, value]) => prisma.platformSetting.upsert({
    where: { key },
    create: { key, value: JSON.stringify(value), updatedById: userId },
    update: { value: JSON.stringify(value), updatedById: userId },
  })));
  return getRules();
}

module.exports = { DEFAULTS, rulesPatch, getRules, saveRules };
