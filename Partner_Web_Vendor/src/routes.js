import { lazy } from 'react';
// Lazy route chunks, mirroring the admin portal: hover/focus/touch
// prefetch warms a chunk before click so navigation feels instant.
export const loaders = {
  '/dashboard': () => import('./pages/dashboard/Dashboard'),
  '/products': () => import('./pages/products/Products'),
  '/products/new': () => import('./pages/products/ProductNew'),
  '/orders': () => import('./pages/orders/Orders'),
  '/operations': () => import('./pages/operations/Operations'),
  '/changes': () => import('./pages/changes/Changes'),
  '/analytics': () => import('./pages/analytics/Analytics'),
  '/profile': () => import('./pages/profile/Profile'),
  '/promotions': () => import('./pages/promotions/Promotions.jsx'),
  '/notifications': () => import('./pages/notifications/Notifications'),
  '/payouts': () => import('./pages/payouts/Payouts'),
};
const warmed = new Set();
export function prefetchRoute(path) {
  const key = Object.keys(loaders).find((k) => path === k || path.startsWith(k + '/'));
  if (key && !warmed.has(key)) { warmed.add(key); loaders[key]().catch(() => warmed.delete(key)); }
}
export const Dashboard = lazy(loaders['/dashboard']);
export const Products = lazy(loaders['/products']);
export const ProductNew = lazy(loaders['/products/new']);
export const Orders = lazy(loaders['/orders']);
export const Operations = lazy(loaders['/operations']);
export const Changes = lazy(loaders['/changes']);
export const Analytics = lazy(loaders['/analytics']);
export const Profile = lazy(loaders['/profile']);
export const Promotions = lazy(loaders['/promotions']);
export const Notifications = lazy(loaders['/notifications']);
export const Payouts = lazy(loaders['/payouts']);
