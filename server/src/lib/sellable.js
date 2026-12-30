'use strict';
// The one definition of "a customer can see and buy this product": it is
// LIVE and its store (if any) is open. Suspending a partner must take every
// one of their products off Home, search, collections and product pages.
const SELLABLE = Object.freeze({
  status: 'LIVE',
  OR: [{ vendorId: null }, { vendor: { status: 'APPROVED' } }],
});

module.exports = { SELLABLE };
