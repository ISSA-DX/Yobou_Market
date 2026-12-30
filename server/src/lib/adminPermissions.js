'use strict';
/**
 * Who on the admin team may do what — one table for the whole API.
 *
 * MAIN admin: everything. Delegates: only the permissions on their grant.
 * The table is checked inside requireAuth, so a new admin route is covered
 * the moment it exists: a delegate write that matches no rule is refused
 * (fail closed) instead of silently allowed.
 *
 * `any: null` = open to every active admin.
 */
const PERMISSIONS = [
  'products.write', 'orders.write', 'delivery.dispatch', 'delivery.settle_cash',
  'refunds.approve', 'payouts.pay', 'vendors.approve', 'support.read',
  'marketing.write', 'users.manage', 'settings.manage',
];

const W = '(POST|PATCH|PUT|DELETE)';
const rule = (method, path, ...any) => ({ re: new RegExp(`^${method} ${path}$`), any: any.length ? any : null });

const RULES = [
  // An admin's own account and shopping — not admin powers.
  rule(W, '/api/(auth|cart|notifications|addresses|payments)(/.*)?'),
  rule('POST', '/api/orders'),
  rule('POST', '/api/orders/[^/]+/rate-courier'),
  rule('POST', '/api/refunds'),
  rule('POST', '/api/coupons/preview'),
  rule('POST', '/api/admin/products/search-image'),

  // Reads that expose customers, money or staff.
  rule('GET', '/api/admin/users', 'support.read', 'users.manage'),
  rule('GET', '/api/admin/orders(/.*)?', 'orders.write', 'support.read', 'delivery.dispatch', 'refunds.approve'),
  rule('GET', '/api/orders/[^/]+(/tracking)?', 'orders.write', 'support.read', 'delivery.dispatch', 'refunds.approve'),
  rule('GET', '/api/admin/(finance|payouts)', 'payouts.pay', 'settings.manage'),
  rule('GET', '/api/refunds', 'refunds.approve', 'support.read'),
  rule('GET', '/api/admin/(fleet|drivers|deliveries)(/.*)?', 'delivery.dispatch', 'delivery.settle_cash', 'support.read'),
  rule('GET', '/api/.*'),

  // Catalogue
  rule('POST', '/api/products/upload', 'products.write', 'marketing.write'),
  rule(W, '/api/(admin/)?products(/.*)?', 'products.write'),
  rule('POST', '/api/product-changes/[^/]+/(approve|reject)', 'products.write'),
  rule(W, '/api/(admin/)?categories(/.*)?', 'products.write'),
  rule('DELETE', '/api/reviews/[^/]+', 'products.write', 'support.read'),
  // Marketing
  rule(W, '/api/admin/(home-sections|home-slides|deals|campaigns|collections)(/.*)?', 'marketing.write'),
  rule(W, '/api/coupons(/.*)?', 'marketing.write'),
  rule('POST', '/api/admin/broadcast', 'marketing.write'),
  // Orders & delivery
  rule(W, '/api/orders/[^/]+/(status|cancel|ship|deliver)', 'orders.write'),
  rule('PATCH', '/api/admin/orders/[^/]+', 'orders.write'),
  rule('POST', '/api/admin/orders/[^/]+/assign-driver', 'delivery.dispatch'),
  rule('POST', '/api/admin/drivers', 'delivery.dispatch'),
  rule('POST', '/api/admin/drivers/[^/]+/settle-cash', 'delivery.settle_cash'),
  // Money, partners, people, rules
  rule('POST', '/api/refunds/[^/]+/(approve|reject)', 'refunds.approve'),
  rule('POST', '/api/admin/payouts/[^/]+/(pay|reject)', 'payouts.pay'),
  rule('POST', '/api/vendors', 'vendors.approve'),
  rule('PATCH', '/api/vendors/[^/]+/status', 'vendors.approve'),
  rule('PATCH', '/api/admin/vendors/[^/]+/commission', 'settings.manage'),
  rule('PATCH', '/api/admin/platform-rules', 'settings.manage'),
  rule(W, '/api/admin/users/.*', 'users.manage'),
  // Invites, grants: ensureMainAdmin on the route itself.
];

function parsePermissions(grant) {
  try {
    const list = JSON.parse(grant?.permissions || '[]');
    return Array.isArray(list) ? list.filter((p) => PERMISSIONS.includes(p)) : [];
  } catch { return []; }
}

const grantIsLive = (g) => g.status === 'ACTIVE' && !(g.expiresAt && new Date(g.expiresAt) <= new Date());

/**
 * null = allowed, otherwise the permissions that would allow it.
 * `user.adminGrant` must be loaded. Admins that predate grants (no row)
 * keep full access except the MAIN-only routes.
 */
function missingPermission(user, method, path) {
  if (user.role !== 'ADMIN' || !user.adminGrant || user.adminGrant.tier === 'MAIN') return null;
  const clean = path.split('?')[0].replace(/\/+$/, '') || '/';
  const key = `${method === 'HEAD' ? 'GET' : method} ${clean}`;
  const match = RULES.find((r) => r.re.test(key));
  if (!match) return ['main'];
  if (!match.any) return null;
  const mine = parsePermissions(user.adminGrant);
  return match.any.some((p) => mine.includes(p)) ? null : match.any;
}

module.exports = { PERMISSIONS, missingPermission, parsePermissions, grantIsLive };
