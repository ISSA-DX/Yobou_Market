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
