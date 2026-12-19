/**
 * storage.js — image/file storage abstraction (NS-001).
 *
 * Single place uploads go through:
 *   - `local` (default): files under UPLOAD_DIR, served at /uploads/<name>.
 *     Lost on free-tier redeploys — local dev / tests only.
 *   - `s3`: any S3-compatible endpoint via SigV4 signed HTTPS, no SDK.
 *     Path-style addressing (`<endpoint>/<bucket>/<key>`), which Neon
 *     Object Storage requires. Needs S3_ENDPOINT, S3_BUCKET,
 *     S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY; S3_REGION defaults to
 *     us-east-1 (set eu-central-1 for Neon Frankfurt) and
 *     S3_PUBLIC_BASE_URL defaults to `<endpoint>/<bucket>` (correct for
 *     a public-read bucket). This is the pilot provider: Issa declined
 *     the card Cloudflare R2 activation requires (2026-12-18), and Neon
 *     Object Storage is free (5 GB/project) in the same project as the
 *     database. See docs/FREE-TESTING-STACK.md.
 *   - `r2`: Cloudflare R2, kept working via the same SigV4 core.
 *     Needs R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID,
 *     R2_SECRET_ACCESS_KEY, R2_PUBLIC_BASE_URL.
 *   - `cloudinary`: selected with STORAGE_PROVIDER, NOT wired yet.
 *
 * No secret is read from anywhere except process.env, and no key is
 * ever hard-coded.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');
const http = require('http');

const PROVIDER = (process.env.STORAGE_PROVIDER || 'local').toLowerCase();
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || './uploads');
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || 5);

function safeFileName(originalName) {
  const base = path.basename(String(originalName || 'upload')).replace(/[^A-Za-z0-9._-]/g, '_');
  const ext = path.extname(base).slice(0, 10);
  const stem = path.basename(base, ext).slice(0, 60) || 'upload';
  return `${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${stem}${ext}`;
}

function assertSize(buffer) {
  if (!Buffer.isBuffer(buffer)) throw new Error('storage: expected a Buffer');
  if (buffer.length > MAX_UPLOAD_MB * 1024 * 1024) {
    throw new Error(`storage: file exceeds MAX_UPLOAD_MB=${MAX_UPLOAD_MB}`);
  }
}

async function saveLocal(buffer, originalName) {
  assertSize(buffer);
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const name = safeFileName(originalName);
  await fs.promises.writeFile(path.join(UPLOAD_DIR, name), buffer);
  return { provider: 'local', key: name, url: `/uploads/${name}` };
}

function notConfigured(provider, missing) {
  return new Error(
    `storage: provider "${provider}" is selected via STORAGE_PROVIDER but not configured ` +
    `(missing: ${missing.join(', ')}). Set the credentials in the environment ` +
    `(see docs/FREE-TESTING-STACK.md), or set STORAGE_PROVIDER=local. ` +
    `No file was uploaded.`
  );
}

// --- S3-compatible core (SigV4, path-style, no SDK dependency) ---

function trimSlash(s) { return String(s || '').replace(/\/+$/, ''); }

function s3ConfigFrom(env) {
  const endpoint = trimSlash(env.S3_ENDPOINT);
  const bucket = env.S3_BUCKET || '';
  return {
    endpoint,
    bucket,
    region: env.S3_REGION || 'us-east-1',
    accessKeyId: env.S3_ACCESS_KEY_ID || '',
    secretAccessKey: env.S3_SECRET_ACCESS_KEY || '',
    publicBase: trimSlash(env.S3_PUBLIC_BASE_URL) ||
      (endpoint && bucket ? `${endpoint}/${bucket}` : ''),
  };
}

function r2ConfigFrom(env) {
  return {
    endpoint: env.R2_ACCOUNT_ID
      ? `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : '',
    bucket: env.R2_BUCKET || '',
    region: 'auto',
    accessKeyId: env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: env.R2_SECRET_ACCESS_KEY || '',
    publicBase: trimSlash(env.R2_PUBLIC_BASE_URL),
  };
}

const ENV_NAMES = {
  s3: {
    endpoint: 'S3_ENDPOINT', bucket: 'S3_BUCKET',
    accessKeyId: 'S3_ACCESS_KEY_ID', secretAccessKey: 'S3_SECRET_ACCESS_KEY',
    publicBase: 'S3_PUBLIC_BASE_URL',
  },
  r2: {
    endpoint: 'R2_ACCOUNT_ID', bucket: 'R2_BUCKET',
    accessKeyId: 'R2_ACCESS_KEY_ID', secretAccessKey: 'R2_SECRET_ACCESS_KEY',
    publicBase: 'R2_PUBLIC_BASE_URL',
  },
};

function missingEnv(provider, cfg) {
  return ['endpoint', 'bucket', 'accessKeyId', 'secretAccessKey', 'publicBase']
    .filter((k) => !cfg[k])
    .map((k) => ENV_NAMES[provider][k]);
}

function configFor(provider) {
  return provider === 'r2' ? r2ConfigFrom(process.env) : s3ConfigFrom(process.env);
}

function objectPath(cfg, key) {
  return `/${cfg.bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;
}

function objectUrl(cfg, key) {
  return `${cfg.publicBase}/${key.split('/').map(encodeURIComponent).join('/')}`;
}

function sigv4Headers({ method, host, uri, payloadHash, cfg, now = new Date() }) {
  const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const date = amzDate.slice(0, 8);
  const scope = `${date}/${cfg.region}/s3/aws4_request`;
  const canonicalHeaders =
    `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonical = [method, uri, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope,
    crypto.createHash('sha256').update(canonical).digest('hex')].join('\n');
  const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();
  const signingKey = hmac(
    hmac(hmac(hmac(`AWS4${cfg.secretAccessKey}`, date), cfg.region), 's3'),
    'aws4_request',
  );
  const signature = crypto.createHmac('sha256', signingKey).update(toSign).digest('hex');
  return {
    'x-amz-date': amzDate,
    'x-amz-content-sha256': payloadHash,
    Authorization:
      `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, ` +
      `SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

const CONTENT_TYPES = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
};

function s3Request(provider, method, key, buffer) {
  const cfg = configFor(provider);
  const missing = missingEnv(provider, cfg);
  if (missing.length) return Promise.reject(notConfigured(provider, missing));
  const url = new URL(cfg.endpoint);
  const uri = objectPath(cfg, key);
  const payload = buffer || Buffer.alloc(0);
  const payloadHash = crypto.createHash('sha256').update(payload).digest('hex');
  const headers = sigv4Headers({ method, host: url.host, uri, payloadHash, cfg });
  headers['Content-Length'] = payload.length;
  const contentType = CONTENT_TYPES[path.extname(key).toLowerCase()];
  if (method === 'PUT' && contentType) headers['Content-Type'] = contentType;
  const transport = url.protocol === 'http:' ? http : https;
  return new Promise((resolve, reject) => {
    const req = transport.request(
      { host: url.hostname, port: url.port || undefined, path: uri, method, headers },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            return resolve({ status: res.statusCode });
          }
          return reject(new Error(
            `storage: ${provider} ${method} failed (${res.statusCode}) ` +
            Buffer.concat(chunks).toString().slice(0, 200),
          ));
        });
      },
    );
    req.on('error', reject);
    req.end(payload);
  });
}

async function saveRemote(provider, buffer, originalName) {
  assertSize(buffer);
  const cfg = configFor(provider);
  const missing = missingEnv(provider, cfg);
  if (missing.length) throw notConfigured(provider, missing);
  const key = safeFileName(originalName);
  await s3Request(provider, 'PUT', key, buffer);
  return { provider, key, url: objectUrl(cfg, key) };
}

/**
 * Save a file buffer. Returns { provider, key, url }.
 * `url` is what should be stored in the database (Product.imageUrls etc.).
 */
async function uploadFile(buffer, originalName) {
  if (PROVIDER === 'local') return saveLocal(buffer, originalName);
  if (PROVIDER === 's3' || PROVIDER === 'r2') {
    return saveRemote(PROVIDER, buffer, originalName);
  }
  if (PROVIDER === 'cloudinary') {
    const missing = [];
    if (!process.env.CLOUDINARY_CLOUD_NAME) missing.push('CLOUDINARY_CLOUD_NAME');
    if (!process.env.CLOUDINARY_API_KEY) missing.push('CLOUDINARY_API_KEY');
    if (!process.env.CLOUDINARY_API_SECRET) missing.push('CLOUDINARY_API_SECRET');
    throw notConfigured('cloudinary', missing.length ? missing : ['cloudinary SDK wiring']);
  }
  throw new Error(
    `storage: unknown STORAGE_PROVIDER="${PROVIDER}" (expected local, s3, r2 or cloudinary)`,
  );
}

/** Delete a previously uploaded file by its stored key / url. */
async function deleteFile(keyOrUrl) {
  if (PROVIDER === 's3' || PROVIDER === 'r2') {
    const key = path.basename(String(keyOrUrl || ''));
    if (!key || key.includes('..')) return false;
    await s3Request(PROVIDER, 'DELETE', key, null);
    return true;
  }
  if (PROVIDER !== 'local') {
    throw notConfigured(PROVIDER, ['delete wiring for this provider']);
  }
  const name = path.basename(String(keyOrUrl || ''));
  if (!name || name === '.' || name.includes('..')) return false;
  const target = path.join(UPLOAD_DIR, name);
  try {
    await fs.promises.unlink(target);
    return true;
  } catch (err) {
    if (err && err.code === 'ENOENT') return false;
    throw err;
  }
}

/** Public URL for a stored key (local: /uploads/<key>). */
function publicUrl(key) {
  if (PROVIDER === 's3' || PROVIDER === 'r2') {
    const cfg = configFor(PROVIDER);
    return cfg.publicBase ? objectUrl(cfg, path.basename(String(key || ''))) : null;
  }
  return `/uploads/${path.basename(String(key || ''))}`;
}

function getStorageInfo() {
  return { provider: PROVIDER, uploadDir: UPLOAD_DIR, maxUploadMb: MAX_UPLOAD_MB };
}

async function saveBufferAs(buffer, key) {
  assertSize(buffer);
  if (PROVIDER === 's3' || PROVIDER === 'r2') {
    const cfg = configFor(PROVIDER);
    const missing = missingEnv(PROVIDER, cfg);
    if (missing.length) throw notConfigured(PROVIDER, missing);
    await s3Request(PROVIDER, 'PUT', key, buffer);
    return { provider: PROVIDER, key, url: objectUrl(cfg, key) };
  }
  if (PROVIDER === 'local') {
    if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    await fs.promises.writeFile(path.join(UPLOAD_DIR, path.basename(key)), buffer);
    return { provider: 'local', key, url: `/uploads/${path.basename(key)}` };
  }
  return uploadFile(buffer, key);
}

module.exports = {
  uploadFile, saveBufferAs, deleteFile, publicUrl, getStorageInfo,
  // Exposed for unit tests (config/signing only — no secrets leave env).
  _internals: {
    s3ConfigFrom, r2ConfigFrom, missingEnv, objectPath, objectUrl, sigv4Headers,
  },
};
