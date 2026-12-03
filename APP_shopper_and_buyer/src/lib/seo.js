// SEO minimal pour une SPA : titre + meta description par page.
// Aucun rendu serveur dans Yobou : ces balises aident le partage et
// les onglets, elles ne remplacent pas du SSR.

const SITE_NAME = 'Yobou Market';

export function setPageTitle(title) {
  document.title = title ? `${title} — ${SITE_NAME}` : `${SITE_NAME} — Achetez en ligne au Mali`;
}

export function setMetaDescription(content) {
  let el = document.querySelector('meta[name="description"]');
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute('name', 'description');
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

/** Titre d'une fiche produit : « <nom> — <vendeur> | Yobou Market » (vendeur omis si absent). */
export function productPageTitle(productName, vendorName) {
  const base = vendorName ? `${productName} — ${vendorName}` : `${productName}`;
  return `${base} — ${SITE_NAME}`;
}

/** Titre d'une boutique : « <nom de la boutique> — Boutique Yobou ». */
export function storePageTitle(businessName) {
  return `${businessName} — Boutique ${SITE_NAME}`;
}
