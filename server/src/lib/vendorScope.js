// Restrict an order to the line items a vendor actually sells, and to
// the fields a partner needs. Customer email, coupon, payment txn,
// refunds and other stores' items/totals never leave the server.
function scopeOrderToVendor(order, vendorId) {
  if (!order) return order;
  const items = (order.items || []).filter((i) => i.product && i.product.vendorId === vendorId);
  const vendorSubtotalCents = items.reduce((s, i) => s + i.priceCents * i.quantity, 0);
  const {
    refunds, delivery, couponCode, discountCents, paymentTxnId,
    mobileMoneyTxns, user, ...rest
  } = order;
  return {
    ...rest,
    ...(user ? { user: { id: user.id, name: user.name } } : {}),
    items,
    vendorView: true,
    subtotalCents: vendorSubtotalCents,
    shippingCents: 0,
    totalCents: vendorSubtotalCents,
    ...(delivery ? { delivery: { status: delivery.status, pickedUpAt: delivery.pickedUpAt, deliveredAt: delivery.deliveredAt } } : {}),
  };
}

module.exports = { scopeOrderToVendor };
