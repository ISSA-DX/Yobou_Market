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
 *   - `cloudinary` / `s3`: selected with STORAGE_PROVIDER, but NOT wired
 *     yet — they throw a clear "not configured" error until the operator
 *     supplies credentials AND installs the provider SDK. Nothing here
 *     pretends to upload to the cloud.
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

/**
 * Save a file buffer. Returns { provider, key, url }.
 * `url` is what should be stored in the database (Product.imageUrls etc.).
 */
async function uploadFile(buffer, originalName) {
  if (PROVIDER === 'local') return saveLocal(buffer, originalName);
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
  throw new Error(`storage: unknown STORAGE_PROVIDER="${PROVIDER}" (expected local, cloudinary or s3)`);
}

/** Delete a previously uploaded file by its stored key / url. Local only for now. */
async function deleteFile(keyOrUrl) {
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
  return `/uploads/${path.basename(String(key || ''))}`;
}

function getStorageInfo() {
  return { provider: PROVIDER, uploadDir: UPLOAD_DIR, maxUploadMb: MAX_UPLOAD_MB };
}

module.exports = { uploadFile, deleteFile, publicUrl, getStorageInfo };
