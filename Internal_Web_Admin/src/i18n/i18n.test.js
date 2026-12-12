// Minimal i18n catalogue tests (no new dependencies; Node built-in runner).
// Run: npm run test:i18n
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const en = read('./en.json');
const fr = read('./fr.json');
const core = readFileSync(new URL('./core.js', import.meta.url), 'utf8');

test('en/fr catalogues have identical string keys', () => {
  assert.deepEqual(Object.keys(fr.strings).sort(), Object.keys(en.strings).sort());
});

test('placeholders match between en and fr', () => {
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const [key, value] of Object.entries(en.strings)) {
    assert.deepEqual(vars(fr.strings[key]), vars(value), key);
  }
});

test('no empty translations', () => {
  for (const [key, value] of Object.entries(fr.strings)) {
    assert.ok(String(value).trim().length > 0, key);
  }
});

test('default language config is French fallback, fr/en only', () => {
  assert.match(core, /export const DEFAULT_LANGUAGE = 'fr';/);
  assert.match(core, /code: 'fr'/);
  assert.match(core, /code: 'en'/);
  assert.doesNotMatch(core, /code: '(es|de|zh)'/);
});

// A missing catalogue entry silently renders English in French mode
// (the source string is the fallback), so every literal translate()
// key in the admin source must exist in both catalogues.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'i18n' ? [] : sourceFiles(path);
    return /\.(jsx|js)$/.test(name) ? [path] : [];
  });
}

test('every literal translate() key exists in both catalogues', () => {
  const srcDir = fileURLToPath(new URL('..', import.meta.url));
  const missing = [];
  for (const file of sourceFiles(srcDir)) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(/translate\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)) {
      const key = match[2].replace(/\\'/g, "'").replace(/\\"/g, '"');
      if (!(key in en.strings) || !(key in fr.strings)) missing.push(`${key} (${file})`);
    }
  }
  assert.deepEqual(missing, []);
});

// Dynamic labels (status tabs, order statuses, payment filters, roles,
// audit actions) reach translate() through variables, so the literal
// scan above cannot see them. Pin the critical ones: French must not
// fall back to the English source for these.
test('critical dynamic labels are translated in French', () => {
  const critical = [
    // status tabs / badges
    'Pending', 'Approved', 'Rejected', 'Live', 'Scheduled', 'Paused',
    'Ended', 'Suspended', 'Draft', 'Hidden', 'Archived',
    // order + delivery statuses
    'Placed', 'Paid', 'Preparing', 'On the way', 'Delivered', 'Cancelled',
    'Refunded', 'Courier assigned', 'Out for delivery', 'Delivery failed', 'Requested',
    // payment filters (card/PayPal paused, COD only)
    'Cash on delivery', 'Card (paused)', 'PayPal (paused)',
    // roles
    'Administrator', 'Vendor', 'Customer', 'Driver',
    // audit actions (representative)
    'Product created', 'Vendor approved', 'User role changed',
    'Refund approved', 'Payout paid', 'Broadcast sent',
  ];
  for (const key of critical) {
    assert.ok(key in fr.strings, `missing FR key: ${key}`);
    assert.notEqual(fr.strings[key], key, `FR falls back to English: ${key}`);
  }
});
