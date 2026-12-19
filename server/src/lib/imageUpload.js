'use strict';
/**
 * Hardened product-image upload (stage-2 fix, R2-2.1).
 *
 * Why this exists: the previous upload filter trusted the
 * client-supplied `file.mimetype` and preserved the original file
 * extension, so `image/svg+xml` (an SVG with embedded script) was
 * stored and served from /uploads on the API origin — a stored-XSS
 * path from a malicious/compromised vendor to admins and shoppers.
 *
 * Defence in depth applied here:
 *  1. Type is decided by MAGIC BYTES, never by client mimetype or
 *     filename. Only raster JPEG / PNG / WebP are accepted. SVG, GIF,
 *     HTML and everything else are rejected before anything is written.
 *  2. The image is fully RE-ENCODED with sharp (already a server
 *     dependency) to WebP. Re-encoding strips embedded scripts,
 *     polyglot payloads and EXIF metadata, and normalises orientation.
 *  3. Filenames are server-generated random names with a fixed .webp
 *     extension; the client filename is never used.
 *  4. Size and pixel limits bound memory/CPU abuse.
 *  5. A thumbnail variant is produced alongside the main image so
 *     catalogue grids stop shipping full-size vendor photos to
 *     low-end phones on paid data (R2-4.3).
 *
 * Serving headers (nosniff / CSP sandbox / disposition) are set where
 * /uploads is mounted — see patches/01-upload-hardening.md.
 */
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const multer = require('multer');

const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || 5);
const MAX_PIXELS = 40_000_000; // ~40 MP ceiling, rejects decompression bombs
const MAIN_MAX_EDGE = 1600;
const THUMB_MAX_EDGE = 400;

/**
 * Sniff the real image type from magic bytes.
 * Returns 'jpeg' | 'png' | 'webp' | null. SVG has no raster magic
 * bytes (it is XML text) and therefore always returns null.
 */
function sniffImageType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) return 'png';
  // WebP: "RIFF" .... "WEBP"
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) return 'webp';
  return null;
}

/**
 * Multer middleware: memory storage only. Nothing touches disk until
 * the buffer has passed magic-byte validation and re-encoding.
 * Oversized files surface as multer LIMIT_FILE_SIZE (map to 413 in
 * the route error handler).
 */
const uploadImageMemory = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
  // No fileFilter on mimetype: it is client-controlled and proves
  // nothing. Validation happens on the bytes in processProductImage.
}).single('image');

class InvalidImageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'InvalidImageError';
    this.code = 'INVALID_IMAGE';
  }
}

/**
 * Validate + re-encode an uploaded product image and write it (plus a
 * thumbnail) into `uploadDir`.
 *
 * @param {Buffer} buffer raw uploaded bytes
 * @param {string} uploadDir destination directory (created if missing)
 * @returns {Promise<{filename: string, thumbFilename: string, type: string}>}
 * @throws {InvalidImageError} on any non-raster / corrupt / oversized input
 */
async function processProductImage(buffer, uploadDir) {
  const type = sniffImageType(buffer);
  if (!type) {
    throw new InvalidImageError('Only JPEG, PNG or WebP images are allowed');
  }

  // Required lazily so unit tests of sniffImageType do not need the
  // native sharp binary, and so a missing sharp fails loudly here
  // rather than at server boot for unrelated routes.
  const sharp = require('sharp');

  let main;
  let thumb;
  try {
    const base = sharp(buffer, { limitInputPixels: MAX_PIXELS, failOn: 'error' }).rotate();
    const meta = await base.metadata();
    if (!meta.width || !meta.height) throw new InvalidImageError('Unreadable image');
    main = await base
      .clone()
      .resize({ width: MAIN_MAX_EDGE, height: MAIN_MAX_EDGE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    thumb = await base
      .clone()
      .resize({ width: THUMB_MAX_EDGE, height: THUMB_MAX_EDGE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 75 })
      .toBuffer();
  } catch (err) {
    if (err instanceof InvalidImageError) throw err;
    throw new InvalidImageError('Image could not be decoded');
  }

  const stem = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}`;
  const filename = `${stem}.webp`;
  const thumbFilename = `${stem}-thumb.webp`;

  // Hosted storage (R2) when configured; local disk otherwise.
  const storage = require('./storage');
  if (storage.getStorageInfo().provider !== 'local') {
    const t = await storage.saveBufferAs(thumb, thumbFilename);
    const m = await storage.saveBufferAs(main, filename);
    return { filename, thumbFilename, type, url: m.url, thumbUrl: t.url };
  }
  await fs.mkdir(uploadDir, { recursive: true });
  // Write thumb first: if the process dies mid-write, an orphan thumb
  // is harmless; a main image without its thumb is also fine because
  // clients fall back to the main URL.
  await fs.writeFile(path.join(uploadDir, thumbFilename), thumb);
  await fs.writeFile(path.join(uploadDir, filename), main);

  return { filename, thumbFilename, type };
}

module.exports = {
  sniffImageType,
  uploadImageMemory,
  processProductImage,
  InvalidImageError,
  MAX_UPLOAD_MB,
};
