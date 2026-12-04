/**
 * currency.js — money formatting, server side (NS-005 / NS-008).
 *
 * The target market prices in CFA francs (XOF). The franc CFA has no
 * minor units: amounts are WHOLE francs, never divided by 100.
 *
 * WARNING — do not pass the stored `priceCents` values straight into
 * formatFCFA(): those are cents of a dollar today (e.g. 5000 = $50.00),
 * and formatting them as whole FCFA would print a wrong amount
 * ("5 000 FCFA" is not $50). Issa must decide how stored amounts
 * migrate (reinterpret as FCFA, convert at a rate he supplies, or
 * dual-currency transition) before any stored amount is rendered
 * through this helper. This helper only formats amounts that are
 * already known to be whole FCFA.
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
