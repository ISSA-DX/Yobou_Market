'use strict';
/**
 * Move an order to its next status only if nobody else moved it first.
 * Call inside the transaction, before writing anything else: a customer
 * cancelling at the same moment a store ships must not end up with a
 * cancelled order (stock already returned) that is also on its way.
 */
async function claimOrder(tx, order, status) {
  const { count } = await tx.order.updateMany({ where: { id: order.id, status: order.status }, data: { status } });
  if (count === 0) {
    const err = new Error('ORDER_CHANGED');
    err.code = 'ORDER_CHANGED';
    throw err;
  }
}
const sendOrderChanged = (res) => res.status(409).json({
  error: 'ORDER_CHANGED', message: 'This order was just updated by someone else. Refresh and try again.',
});

module.exports = { claimOrder, sendOrderChanged };
