// Only the fields that differ between two versions of a product form.
// Saving an edit must not send back values the user never touched: stock
// may have moved (a sale) and someone else may have edited the product
// while the form was open. IDENTICAL in the admin and partner apps.
export function changedFields(before, after) {
  return Object.fromEntries(Object.entries(after)
    .filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key])));
}
