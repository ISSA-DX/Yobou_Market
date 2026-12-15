/**
 * storage.js — image/file storage abstraction (NS-001, preparation).
 *
 * Today the app stores product images on the local filesystem
 * (multer -> ./uploads, served at /uploads). That data is lost when a
 * free-tier host redeploys without a persistent disk, so uploads must
 * move to hosted storage before any real launch.
 *
 * This module is the single place uploads go through:
 *   - `local` (default): today's behaviour, unchanged. Files are written
 *     under UPLOAD_DIR and served at /uploads/<name>.
 *   - `r2`: Cloudflare R2 (S3-compatible) via SigV4 signed HTTPS, no SDK.
 *     Needs R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID,
 *     R2_SECRET_ACCESS_KEY, R2_PUBLIC_BASE_URL (public bucket / custom
 *     domain base). Free-tier friendly; see docs/FREE-TESTING-STACK.md.
 *   - `cloudinary` / `s3`: selected with STORAGE_PROVIDER, but NOT wired
 *     yet — they throw a clear "not configured" error.
 *
 * No secret is read from anywhere except process.env, and no key is
 * ever hard-coded. See docs/MIGRATION-POSTGRES.md for the switch-over.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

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
    `(missing: ${missing.join(', ')}). Set the credentials in the environment and wire ` +
    `the provider SDK (see docs/MIGRATION-POSTGRES.md), or set STORAGE_PROVIDER=local. ` +
    `No file was uploaded.`
  );
}


// --- Cloudflare R2 (S3 SigV4, no SDK dependency) ---
const https = require('https');
const r2Config = () => ({
  accountId: process.env.R2_ACCOUNT_ID,
  bucket: process.env.R2_BUCKET,
  accessKeyId: process.env.R2_ACCESS_KEY_ID,
  secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  publicBase: String(process.env.R2_PUBLIC_BASE_URL || '').replace(/\/$/, ''),
});
function r2Missing(cfg) {
  return ['accountId', 'bucket', 'accessKeyId', 'secretAccessKey', 'publicBase']
    .filter((k) => !cfg[k])
    .map((k) => ({ accountId: 'R2_ACCOUNT_ID', bucket: 'R2_BUCKET', accessKeyId: 'R2_ACCESS_KEY_ID', secretAccessKey: 'R2_SECRET_ACCESS_KEY', publicBase: 'R2_PUBLIC_BASE_URL' }[k]));
}
function sigv4Headers({ method, host, path: uri, payloadHash, cfg }) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const date = amzDate.slice(0, 8);
  const scope = `${date}/auto/s3/aws4_request`;
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonical = [method, uri, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope,
    crypto.createHash('sha256').update(canonical).digest('hex')].join('\n');
  const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${cfg.secretAccessKey}`, date), 'auto'), 's3'), 'aws4_request');
  const signature = crypto.createHmac('sha256', signingKey).update(toSign).digest('hex');
  return {
    'x-amz-date': amzDate,
    'x-amz-content-sha256': payloadHash,
    Authorization: `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}
function r2Request(method, key, buffer) {
  const cfg = r2Config();
  const missing = r2Missing(cfg);
  if (missing.length) return Promise.reject(notConfigured('r2', missing));
  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const uri = `/${cfg.bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;
  const payload = buffer || Buffer.alloc(0);
  const payloadHash = crypto.createHash('sha256').update(payload).digest('hex');
  const headers = sigv4Headers({ method, host, path: uri, payloadHash, cfg });
  return new Promise((resolve, reject) => {
    const req = https.request(
      { host, path: uri, method, headers: { ...headers, 'Content-Length': payload.length } },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) return resolve({ status: res.statusCode });
          return reject(new Error(`storage: R2 ${method} failed (${res.statusCode}) ${Buffer.concat(chunks).toString().slice(0, 200)}`));
        });
      },
    );
    req.on('error', reject);
    req.end(payload);
  });
}
async function saveR2(buffer, originalName) {
  assertSize(buffer);
  const cfg = r2Config();
  const missing = r2Missing(cfg);
  if (missing.length) throw notConfigured('r2', missing);
  const key = safeFileName(originalName);
  await r2Request('PUT', key, buffer);
  return { provider: 'r2', key, url: `${cfg.publicBase}/${key}` };
}

/**
 * Save a file buffer. Returns { provider, key, url }.
 * `url` is what should be stored in the database (Product.imageUrls etc.).
 */
async function uploadFile(buffer, originalName) {
  if (PROVIDER === 'local') return saveLocal(buffer, originalName);
  if (PROVIDER === 'r2') return saveR2(buffer, originalName);
  if (PROVIDER === 'cloudinary') {
    const missing = [];
    if (!process.env.CLOUDINARY_CLOUD_NAME) missing.push('CLOUDINARY_CLOUD_NAME');
    if (!process.env.CLOUDINARY_API_KEY) missing.push('CLOUDINARY_API_KEY');
    if (!process.env.CLOUDINARY_API_SECRET) missing.push('CLOUDINARY_API_SECRET');
    throw notConfigured('cloudinary', missing.length ? missing : ['cloudinary SDK wiring']);
  }
  if (PROVIDER === 's3') {
    const missing = [];
    if (!process.env.S3_BUCKET) missing.push('S3_BUCKET');
    if (!process.env.S3_ACCESS_KEY_ID) missing.push('S3_ACCESS_KEY_ID');
    if (!process.env.S3_SECRET_ACCESS_KEY) missing.push('S3_SECRET_ACCESS_KEY');
    throw notConfigured('s3', missing.length ? missing : ['S3 SDK wiring']);
  }
  throw new Error(`storage: unknown STORAGE_PROVIDER="${PROVIDER}" (expected local, r2, cloudinary or s3)`);
}

/** Delete a previously uploaded file by its stored key / url. Local only for now. */
async function deleteFile(keyOrUrl) {
  if (PROVIDER === 'r2') {
    const key = path.basename(String(keyOrUrl || ''));
    if (!key || key.includes('..')) return false;
    await r2Request('DELETE', key, null);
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
  if (PROVIDER === 'r2') {
    const cfg = r2Config();
    return cfg.publicBase ? `${cfg.publicBase}/${path.basename(String(key || ''))}` : null;
  }
  return `/uploads/${path.basename(String(key || ''))}`;
}

function getStorageInfo() {
  return { provider: PROVIDER, uploadDir: UPLOAD_DIR, maxUploadMb: MAX_UPLOAD_MB };
}

async function saveBufferAs(buffer, key) {
  assertSize(buffer);
  if (PROVIDER === 'r2') {
    const cfg = r2Config();
    const missing = r2Missing(cfg);
    if (missing.length) throw notConfigured('r2', missing);
    await r2Request('PUT', key, buffer);
    return { provider: 'r2', key, url: `${cfg.publicBase}/${key}` };
  }
  if (PROVIDER === 'local') {
    if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    await fs.promises.writeFile(path.join(UPLOAD_DIR, path.basename(key)), buffer);
    return { provider: 'local', key, url: `/uploads/${path.basename(key)}` };
  }
  return uploadFile(buffer, key);
}

module.exports = { uploadFile, saveBufferAs, deleteFile, publicUrl, getStorageInfo };
