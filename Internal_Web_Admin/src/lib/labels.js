// Display labels for server enum values (roles, payment methods, audit
// actions, entity types). The stored/API value never changes — only the
// words shown to the admin are translated. Unknown values fall back to a
// humanised form of the raw value so a new server enum never renders as
// a blank or crashes the page.
import { t as translate } from '../i18n/core';

const ROLE_LABEL = {
  ADMIN: 'Administrator',
  VENDOR: 'Vendor',
  CUSTOMER: 'Customer',
  DRIVER: 'Driver',
};

export function roleLabel(role) {
  if (!role) return '—';
  return translate(ROLE_LABEL[role] || humanize(role));
}

// Payments are paused except cash on delivery: card / PayPal / mobile
// money may still appear on historical orders, so they are labelled as
// paused rather than presented as live options.
const PAYMENT_LABEL = {
  COD: 'Cash on delivery',
  CARD: 'Card (paused)',
  PAYPAL: 'PayPal (paused)',
  MOBILE_MONEY: 'Mobile money (paused)',
};

export function paymentMethodLabel(method) {
  if (!method) return '—';
  return translate(PAYMENT_LABEL[method] || humanize(method));
}

// Payout method is free text chosen by the partner (e.g. "Bank
// transfer", "Orange Money"); translate the known options, show any
// other stored value verbatim.
const PAYOUT_METHOD_LABEL = {
  'Bank transfer': 'Bank transfer',
  'Orange Money': 'Orange Money',
  Wave: 'Wave',
  'MTN Mobile Money': 'MTN Mobile Money',
  'Moov Money': 'Moov Money',
};

export function payoutMethodLabel(method) {
  if (!method) return '—';
  return PAYOUT_METHOD_LABEL[method] ? translate(PAYOUT_METHOD_LABEL[method]) : String(method);
}

// Every audit action the server writes (routes/*.js audit() calls).
const AUDIT_ACTION_LABEL = {
  'order.cancel': 'Order cancelled',
  'order.ship': 'Order shipped',
  'order.status': 'Order status changed',
  'order.edit': 'Order edited',
  'product.create': 'Product created',
  'product.update': 'Product updated',
  'product.delete': 'Product deleted',
  'product.bulk': 'Bulk product action',
  'product.import': 'Products imported',
  'product.notify_vendors': 'Vendors notified about a product',
  'product.reject': 'Product change rejected',
  'product.stock': 'Stock changed by partner',
  'platform.rules': 'Platform rules changed',
  'admin.invite.created': 'Admin invited',
  'admin.invite.accepted': 'Admin invitation accepted',
  'admin.invite.revoked': 'Admin invitation cancelled',
  'admin.grant.updated': 'Admin permissions changed',
  'admin.grant.revoked': 'Admin access removed',
  'vendor.create': 'Vendor onboarded',
  'vendor.approve': 'Vendor approved',
  'vendor.reject': 'Vendor rejected',
  'vendor.commission': 'Vendor commission changed',
  'vendor.profile_update': 'Vendor profile updated',
  'vendor.suspend': 'Vendor suspended',
  'vendor.status': 'Vendor status changed',
  'user.role': 'User role changed',
  'user.disable': 'User disabled or re-enabled',
  'user.password_reset': 'Password-reset link sent',
  'refund.approve': 'Refund approved',
  'refund.reject': 'Refund rejected',
  'payout.pay': 'Payout paid',
  'payout.reject': 'Payout rejected',
  'broadcast.send': 'Broadcast sent',
  'campaign.create': 'Campaign created',
  'campaign.update': 'Campaign updated',
  'campaign.delete': 'Campaign deleted',
  'category.create': 'Category created',
  'category.update': 'Category updated',
  'category.archive': 'Category archived',
  'category.delete': 'Category deleted',
  'subcategory.create': 'Subcategory created',
  'subcategory.update': 'Subcategory updated',
  'subcategory.archive': 'Subcategory archived',
  'subcategory.delete': 'Subcategory deleted',
  'collection.create': 'Collection created',
  'collection.update': 'Collection updated',
  'collection.delete': 'Collection deleted',
  'coupon.create': 'Promo code created',
  'coupon.update': 'Promo code updated',
  'delivery.assign': 'Courier assigned',
  'driver.create': 'Courier created',
  'driver.settle_cash': 'Courier cash settled',
};

export const AUDIT_ACTIONS = Object.keys(AUDIT_ACTION_LABEL);

export function auditActionLabel(action) {
  if (!action) return '—';
  return translate(AUDIT_ACTION_LABEL[action] || humanize(action));
}

const ENTITY_LABEL = {
  platform: 'Platform rules',
  order: 'Order',
  product: 'Product',
  Product: 'Product',
  vendor: 'Vendor',
  user: 'User',
  refund: 'Refund',
  broadcast: 'Broadcast',
  payout: 'Payout',
  coupon: 'Promo code',
  Campaign: 'Campaign',
  Category: 'Category',
  Subcategory: 'Subcategory',
  Collection: 'Collection',
};

export const ENTITY_TYPES = ['order', 'product', 'vendor', 'user', 'refund', 'broadcast', 'payout', 'coupon', 'platform'];

export function entityTypeLabel(entityType) {
  if (!entityType) return '—';
  return translate(ENTITY_LABEL[entityType] || humanize(entityType));
}

function humanize(value) {
  const text = String(value).replace(/[._-]+/g, ' ').trim().toLowerCase();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '—';
}
