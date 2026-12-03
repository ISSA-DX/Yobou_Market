// Yobou — devise unique : franc CFA (XOF), affichée en français (fr-FR).
//
// Règle d'or : les montants manipulés ici sont des FCFA ENTIERS
// (le franc CFA n'a pas de centimes). Ne jamais diviser par 100 et ne
// jamais convertir un montant en dollars avec un taux inventé.
//
// Contexte : les montants stockés aujourd'hui (`priceCents`, seuils
// `5000` / `499`) sont des centimes de dollar (50,00 $ / 4,99 $).
// `formatPrice` (lib/format.js) traite déjà les devises sans décimales
// comme des unités entières, donc `formatPrice(5000, 'XOF', 'fr')`
// afficherait « 5 000 FCFA » — ce qui N'EST PAS l'équivalent de 50 $.
// La décision de migration des montants stockés appartient à Issa
// (voir les TODO ci-dessous) ; en attendant, les seuils sont `null`
// et le front doit les traiter comme « non configurés » (masquer la
// mention de livraison gratuite au lieu d'afficher un faux seuil).

export const DEFAULT_CURRENCY = 'XOF';
export const DEFAULT_LANGUAGE = 'fr';
export const CURRENCY_LOCALE = 'fr-FR';

/**
 * Formate un montant en FCFA entiers, ex. 2500 -> « 2 500 FCFA ».
 * @param {number} amountFCFA - montant en francs CFA entiers.
 * @returns {string}
 */
export function formatFCFA(amountFCFA) {
  const value = Math.round(Number(amountFCFA) || 0);
  try {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: 'XOF',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${value.toLocaleString('fr-FR')} FCFA`;
  }
}

/**
 * Seuil de livraison gratuite, en FCFA entiers.
 * TODO(ISSA) — À FIXER : l'ancien seuil était 5000 centimes de dollar
 * (50,00 $). Ne pas recopier 5000 tel quel en FCFA. Tant que cette
 * constante vaut `null`, le bandeau « Livraison gratuite » doit être
 * masqué (Cart, ProductCard, ProductDetails, Home, TrustStrip,
 * SiteFooter, DesktopHeader) au lieu d'afficher un faux seuil.
 */
export const FREE_SHIPPING_THRESHOLD_FCFA = null;

/** Alias : le même seuil est utilisé pour la mention « Livraison gratuite » des cartes produit. */
export const FREE_DELIVERY_THRESHOLD_FCFA = FREE_SHIPPING_THRESHOLD_FCFA;

/**
 * Frais de livraison standard, en FCFA entiers.
 * TODO(ISSA) — À FIXER : l'ancien montant était 499 centimes de dollar
 * (4,99 $). Tant que cette constante vaut `null`, afficher
 * « Frais de livraison calculés à la commande » au lieu d'un montant.
 */
export const STANDARD_SHIPPING_FCFA = null;
