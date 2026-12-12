import { getLanguage } from '../i18n/core';
// Currency formatting helpers driven by the user's saved preference.
//
// Defaults are XOF / French (fr): Yobou's target market prices in CFA
// francs. NOTE: `formatPrice` treats zero-decimal currencies (XOF) as
// whole units — no division by 100. Stored amounts are still dollar
// cents today (see lib/currency.js); do not pass a stored `priceCents`
// value to formatPrice with 'XOF' and expect a converted amount — the
// migration of stored amounts is a decision for Issa, not a conversion
// this helper invents.
import { DEFAULT_CURRENCY, DEFAULT_LANGUAGE, formatFCFA } from './currency';
export { DEFAULT_CURRENCY };

export const CURRENCIES = [

  { code: 'XOF', name: 'Franc CFA (UEMOA)', locale: 'fr-FR' },

  { code: 'USD', name: 'US Dollar', locale: 'en-US' },

  { code: 'EUR', name: 'Euro', locale: 'de-DE' },

  { code: 'GBP', name: 'British Pound', locale: 'en-GB' },

  { code: 'CAD', name: 'Canadian Dollar', locale: 'en-CA' },

  { code: 'CNY', name: 'Chinese Yuan', locale: 'zh-CN' },

];


export const LANGUAGES = [

  { code: 'fr', name: 'Français' },

  { code: 'en', name: 'English' },

];


// Currencies that do not use minor units.

const ZERO_DECIMAL = new Set(['XOF', 'JPY', 'KRW', 'VND', 'CLP']);


export function isZeroDecimalCurrency(currency) {

  return ZERO_DECIMAL.has(currency?.toUpperCase());

}


function getLocale(currency, language) {

  const found = CURRENCIES.find((c) => c.code === currency);

  if (language) {

    // Compose a BCP-47 tag from the user's language and the currency's region.

    const region = (found?.locale || 'fr-FR').split('-')[1] || 'FR';

    return `${language}-${region}`;

  }

  return found?.locale || 'fr-FR';

}


export function formatPrice(amount, currency = DEFAULT_CURRENCY, language = DEFAULT_LANGUAGE) {
  if (!language) language = getLanguage();

  const useMinor = isZeroDecimalCurrency(currency);

  const value = useMinor ? (amount || 0) : (amount || 0) / 100;

  const locale = getLocale(currency, language);

  try {

    return new Intl.NumberFormat(locale, {

      style: 'currency',

      currency: currency || DEFAULT_CURRENCY,

      minimumFractionDigits: useMinor ? 0 : 2,

    }).format(value);

  } catch {

    return `${currency || DEFAULT_CURRENCY} ${value.toFixed(useMinor ? 0 : 2)}`;

  }

}


export function currencySymbol(currency = DEFAULT_CURRENCY) {

  try {

    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).formatToParts(0)
      .find((p) => p.type === 'currency')?.value || currency;

  } catch {

    return currency;

  }

}


export function userLocale(language) {

  const found = LANGUAGES.find((l) => l.code === language);

  return found ? found.code : DEFAULT_LANGUAGE;

}
