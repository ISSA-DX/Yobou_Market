const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
// Source-level guard for the 20-protections fixes: LAN credentialed CORS
// and debug stacks must be opt-in by explicit NODE_ENV, never default-on.
const fs = require('fs');
const path = require('path');
const indexSrc = fs.readFileSync(path.resolve(__dirname, '../src/index.js'), 'utf8');

describe('20 protections', () => {
  it('LAN origins only in development/test', () => {
    assert.match(indexSrc, /NODE_ENV === 'development' \|\| process\.env\.NODE_ENV === 'test'/);
    assert.doesNotMatch(indexSrc, /^\s*if \(isLocalishOrigin\(origin\)\) return true;/m);
  });
  it('error stack only in explicit development', () => {
    assert.match(indexSrc, /const isDev = process\.env\.NODE_ENV === 'development'/);
  });
});
