// Server notification links are written for the shopper storefront
// (e.g. /orders/<id>); this portal's order page is /orders/<id>/track
// and unknown paths silently bounce to the dashboard via the catch-all.
// Map what this portal knows, ignore the rest.
const KNOWN_PREFIXES = ['/dashboard', '/products', '/orders', '/changes', '/analytics', '/payouts', '/profile', '/promotions', '/notifications', '/courier'];

export function notificationPath(link) {
  if (typeof link !== 'string' || !link.startsWith('/')) return null;
  const path = link.split(/[?#]/)[0];
  const order = path.match(/^\/orders\/([^/]+)$/);
  if (order) return `/orders/${order[1]}/track`;
  if (KNOWN_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))) return link;
  return null;
}
