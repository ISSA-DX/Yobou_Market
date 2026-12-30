// Plain words for the limits the Yobou admin sets (Platform rules).
// Returns '' for any other error so callers keep their own message.
import { formatPrice } from './format';
import { t as translate } from '../i18n/core';

export function limitMessage(data) {
  switch (data?.error) {
    case 'TOO_MANY_PENDING_REQUESTS':
      return translate('You already have {limit} requests waiting. Yobou must review some of them first.', { limit: data.limit });
    case 'PRODUCT_LIMIT_REACHED':
      return translate('Your store has reached its limit of {limit} products. Remove one or contact Yobou.', { limit: data.limit });
    case 'DISCOUNT_TOO_HIGH':
      return translate('The discount cannot be more than {limit}%.', { limit: data.limit });
    case 'SELF_DELIVERY_DISABLED':
      return translate('Yobou couriers deliver all orders. Prepare the order; a courier will collect it.');
    case 'COMMISSION_DEBT_LIMIT':
      return translate('Your store owes Yobou {amount} in commission. Pay it to deliver by yourself again, or let a Yobou courier deliver.', { amount: formatPrice(data.debtCents, 'XOF') });
    case 'ORDER_CHANGED':
      return translate('This order was just updated by someone else. Refresh and try again.');
    default:
      return '';
  }
}
