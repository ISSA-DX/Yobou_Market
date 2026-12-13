/**
 * currency.js — money formatting, server side (NS-005 / NS-008).
 *
 * The target market prices in CFA francs (XOF). The franc CFA has no
 * minor units: amounts are WHOLE francs, never divided by 100.
 *
 * Stored integer amounts (`priceCents`, `totalCents`, … — historical
 * field names) ARE whole FCFA since the 2026-12-13 XOF-default change
 * (catalogue was empty; no exchange rate was invented), so they can be
 * passed straight to formatFCFA().
 *
 * Server-side counterpart of the shopper app's
 * APP_shopper_and_buyer/src/lib/currency.js: same locale (fr-FR)
 * and same currency (XOF).
 */
'use strict';

const FORMATTER = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'XOF',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** Format a whole-FCFA amount, e.g. 1590000 -> "1 590 000 F CFA". */
function formatFCFA(amountFcfa) {
  return FORMATTER.format(Math.round(Number(amountFcfa || 0)));
}

/** Alias, kept for callers that think in whole francs explicitly. */
function formatFCFAWhole(amountFcfa) {
  return formatFCFA(amountFcfa);
}

const CURRENCY = 'XOF';

module.exports = { formatFCFA, formatFCFAWhole, CURRENCY };
