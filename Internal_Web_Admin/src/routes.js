import { lazy } from 'react';
// Lazy route chunks: login paints without downloading every admin page
// (incl. Leaflet). Hover/focus prefetch warms a chunk before click.
export const loaders = {
  '/dashboard': () => import('./pages/dashboard/Dashboard'),
  '/products': () => import('./pages/products/Products'),
  '/products/new': () => import('./pages/products/ProductNew'),
  '/categories': () => import('./pages/categories/Categories'),
  '/home-sections': () => import('./pages/home/HomeSections'),
  '/campaigns': () => import('./pages/campaigns/Campaigns'),
  '/vendors': () => import('./pages/vendors/Vendors'),
  '/vendors/new': () => import('./pages/vendors/VendorNew'),
  '/orders': () => import('./pages/orders/Orders'),
  '/deliveries': () => import('./pages/deliveries/Deliveries'),
  '/finance': () => import('./pages/finance/Finance'),
  '/promotions': () => import('./pages/promotions/Promotions'),
  '/changes': () => import('./pages/changes/Changes'),
  '/refunds': () => import('./pages/refunds/Refunds'),
  '/users': () => import('./pages/users/Users'),
  '/broadcast': () => import('./pages/broadcast/Broadcast'),
  '/audit': () => import('./pages/audit/AuditLog'),
  '/rules': () => import('./pages/rules/PlatformRules'),
  '/team': () => import('./pages/team/Team'),
  '/preferences/notifications': () => import('./pages/preferences/Notifications'),
  '/preferences/appearance': () => import('./pages/preferences/Appearance'),
};
const warmed = new Set();
export function prefetchRoute(path) {
  const key = Object.keys(loaders).find((k) => path === k || path.startsWith(k + '/'));
  if (key && !warmed.has(key)) { warmed.add(key); loaders[key]().catch(() => warmed.delete(key)); }
}
export const Dashboard = lazy(loaders['/dashboard']);
export const Products = lazy(loaders['/products']);
export const ProductNew = lazy(loaders['/products/new']);
export const CategoriesAdmin = lazy(loaders['/categories']);
export const HomeSections = lazy(loaders['/home-sections']);
export const Campaigns = lazy(loaders['/campaigns']);
export const Vendors = lazy(loaders['/vendors']);
export const VendorNew = lazy(loaders['/vendors/new']);
export const Orders = lazy(loaders['/orders']);
export const OrderDetail = lazy(() => import('./pages/orders/OrderDetail'));
export const Deliveries = lazy(loaders['/deliveries']);
export const Finance = lazy(loaders['/finance']);
export const Promotions = lazy(loaders['/promotions']);
export const Changes = lazy(loaders['/changes']);
export const Refunds = lazy(loaders['/refunds']);
export const Users = lazy(loaders['/users']);
export const Broadcast = lazy(loaders['/broadcast']);
export const AuditLog = lazy(loaders['/audit']);
export const PlatformRules = lazy(loaders['/rules']);
export const Team = lazy(loaders['/team']);
export const NotificationPrefs = lazy(loaders['/preferences/notifications']);
export const Appearance = lazy(loaders['/preferences/appearance']);
export const AdminShell = lazy(() => import('./components/AdminShell'));
