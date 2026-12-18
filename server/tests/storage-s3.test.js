'use strict';
// Generic S3 provider (Neon Object Storage pilot) — config + SigV4 unit
// tests. No network: signing is pure, config comes from a fake env.
const test = require('node:test');
const assert = require('node:assert/strict');

const { _internals } = require('../src/lib/storage');
const { s3ConfigFrom, r2ConfigFrom, missingEnv, objectPath, objectUrl, sigv4Headers } =
  _internals;

const NEON_ENV = {
  S3_ENDPOINT: 'https://br-example.storage.c-9.eu-central-1.aws.neon.tech/',
  S3_BUCKET: 'yobou-photos',
  S3_REGION: 'eu-central-1',
  S3_ACCESS_KEY_ID: 'test-access-key',
  S3_SECRET_ACCESS_KEY: 'test-secret',
};

test('s3 config: Neon endpoint trimmed, public base defaults to endpoint/bucket', () => {
  const cfg = s3ConfigFrom(NEON_ENV);
  assert.equal(cfg.endpoint, 'https://br-example.storage.c-9.eu-central-1.aws.neon.tech');
  assert.equal(cfg.region, 'eu-central-1');
  assert.equal(
    cfg.publicBase,
    'https://br-example.storage.c-9.eu-central-1.aws.neon.tech/yobou-photos',
  );
  assert.deepEqual(missingEnv('s3', cfg), []);
});

test('s3 config: explicit public base wins; region defaults to us-east-1', () => {
  const cfg = s3ConfigFrom({
    ...NEON_ENV, S3_REGION: '', S3_PUBLIC_BASE_URL: 'https://cdn.example.com/photos/',
  });
  assert.equal(cfg.region, 'us-east-1');
  assert.equal(cfg.publicBase, 'https://cdn.example.com/photos');
});

test('s3 config: missing vars are named exactly', () => {
  assert.deepEqual(missingEnv('s3', s3ConfigFrom({})), [
    'S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY',
    'S3_PUBLIC_BASE_URL',
  ]);
  // With endpoint+bucket the public base is derivable, so it drops out.
  assert.deepEqual(
    missingEnv('s3', s3ConfigFrom({ S3_ENDPOINT: 'https://x', S3_BUCKET: 'b' })),
    ['S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'],
  );
});

test('path-style object path/url encode each segment', () => {
  const cfg = s3ConfigFrom(NEON_ENV);
  assert.equal(objectPath(cfg, 'a b/é.jpg'), '/yobou-photos/a%20b/%C3%A9.jpg');
  assert.equal(
    objectUrl(cfg, 'photo 1.jpg'),
    'https://br-example.storage.c-9.eu-central-1.aws.neon.tech/yobou-photos/photo%201.jpg',
  );
});

test('sigv4: credential scope carries the configured region', () => {
  const cfg = s3ConfigFrom(NEON_ENV);
  const headers = sigv4Headers({
    method: 'PUT',
    host: 'br-example.storage.c-9.eu-central-1.aws.neon.tech',
    uri: '/yobou-photos/x.jpg',
    payloadHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    cfg,
    now: new Date('2026-12-18T10:00:00Z'),
  });
  assert.match(
    headers.Authorization,
    /^AWS4-HMAC-SHA256 Credential=test-access-key\/20261218\/eu-central-1\/s3\/aws4_request, /,
  );
  assert.match(headers.Authorization, /Signature=[0-9a-f]{64}$/);
  assert.equal(headers['x-amz-date'], '20261218T100000Z');
});

test('r2 config still maps to the R2 endpoint with region auto', () => {
  const cfg = r2ConfigFrom({
    R2_ACCOUNT_ID: 'acct123', R2_BUCKET: 'yobou-photos',
    R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's',
    R2_PUBLIC_BASE_URL: 'https://pub-x.r2.dev/',
  });
  assert.equal(cfg.endpoint, 'https://acct123.r2.cloudflarestorage.com');
  assert.equal(cfg.region, 'auto');
  assert.equal(cfg.publicBase, 'https://pub-x.r2.dev');
  assert.deepEqual(missingEnv('r2', cfg), []);
  assert.deepEqual(missingEnv('r2', r2ConfigFrom({})), [
    'R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY',
    'R2_PUBLIC_BASE_URL',
  ]);
});
