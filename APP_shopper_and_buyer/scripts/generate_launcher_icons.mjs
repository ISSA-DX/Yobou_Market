// Generate Yobou launcher/PWA icons — full Yobou Express logo on navy.
// Node/sharp twin of generate_launcher_icons.py (same embedded master,
// extracted from the .py at runtime) so CI generates icons during
// `npm run build`/`build:prod` without a workflow-file change.
// Issa (2026-12-13): installed app icon = in-app full logo, uncropped.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const py = fs.readFileSync(path.join(ROOT, 'scripts/generate_launcher_icons.py'), 'utf8');
const b64 = py.match(/MASTER_B64 = """([\s\S]*?)"""/)[1].replace(/\s/g, '');
const master = Buffer.from(b64, 'base64');
const NAVY = { r: 9, g: 31, b: 82, alpha: 1 };

async function save(buf, ...parts) {
  const p = path.join(ROOT, ...parts);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, buf);
  console.log('wrote', path.relative(ROOT, p));
}
const resized = (size) => sharp(master).resize(size, size).png().toBuffer();
async function scaled(canvas, factor) {
  const inner = Math.max(1, Math.round(canvas * factor));
  const img = await sharp(master).resize(inner, inner).png().toBuffer();
  const off = Math.floor((canvas - inner) / 2);
  return sharp({ create: { width: canvas, height: canvas, channels: 4, background: NAVY } })
    .composite([{ input: img, left: off, top: off }]).png().toBuffer();
}

for (const size of [96, 192, 512]) await save(await resized(size), 'public', `yobou-logo-express-icon-${size}.png`);
await save(await resized(512), 'public', 'yobou-logo-express-icon-round-512.png');
await save(await scaled(512, 0.56 / 0.68), 'public', 'yobou-logo-express-icon-adaptive-512.png');
for (const size of [16, 32, 48, 96, 192, 512]) await save(await resized(size), 'public', `favicon-${size}.png`);
const densities = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [name, size] of Object.entries(densities)) {
  const folder = ['android', 'app', 'src', 'main', 'res', `mipmap-${name}`];
  const icon = await resized(size);
  await save(icon, ...folder, 'ic_launcher.png');
  await save(icon, ...folder, 'ic_launcher_round.png');
  const fg = Math.round(size * 108 / 48);
  await save(await scaled(fg, (47 / 108) / 0.68), ...folder, 'ic_launcher_foreground.png');
}
