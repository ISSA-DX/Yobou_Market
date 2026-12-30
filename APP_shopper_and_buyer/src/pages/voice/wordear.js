// A small ear for single words, learned from one person's own recordings.
// No server, no internet: it compares the SHAPE of the sound (mel cepstrum,
// time-warped) with the clips it was given. It knows only words it was taught
// and works best for the person who taught it.
const RATE = 16000; const N = 512; const WIN = 400; const HOP = 160; const MELS = 26; const CEPS = 13;
const window_ = Float32Array.from({ length: WIN }, (_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (WIN - 1)));
const mel = (f) => 2595 * Math.log10(1 + f / 700); const hz = (m) => 700 * (10 ** (m / 2595) - 1);
const edges = Array.from({ length: MELS + 2 }, (_, i) => (hz(mel(120) + (i * (mel(6000) - mel(120))) / (MELS + 1)) * N) / RATE);
const cos = Array.from({ length: CEPS }, (_, k) => Float32Array.from({ length: MELS }, (__, m) => Math.cos((Math.PI * k * (m + 0.5)) / MELS)));

function power(re, im) { // in-place radix-2 FFT → power spectrum
  for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
  for (let len = 2; len <= N; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    for (let k = 0; k < len / 2; k++) {
      const c = Math.cos(a * k); const s = Math.sin(a * k);
      for (let i = k; i < N; i += len) { const j = i + len / 2; const x = re[j] * c - im[j] * s; const y = re[j] * s + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; }
    }
  }
}
/** 16 kHz samples of one word, silence already cut → frames of 26 numbers. */
export function shape(x) {
  const rows = [];
  for (let at = 0; at + WIN <= x.length; at += HOP) {
    const re = new Float32Array(N); const im = new Float32Array(N);
    for (let i = 0; i < WIN; i++) re[i] = (x[at + i] - (at + i ? 0.97 * x[at + i - 1] : 0)) * window_[i];
    power(re, im);
    const e = new Float32Array(MELS);
    for (let m = 0; m < MELS; m++) { const [a, b, c] = [edges[m], edges[m + 1], edges[m + 2]]; let sum = 1e-7; for (let k = Math.ceil(a); k < c; k++) sum += (re[k] ** 2 + im[k] ** 2) * (k < b ? (k - a) / (b - a) : (c - k) / (c - b)); e[m] = Math.log(sum); }
    rows.push(cos.map((w) => { let s = 0; for (let m = 0; m < MELS; m++) s += w[m] * e[m]; return s; }));
  }
  // Same scale for every phone, distance and loudness.
  for (let k = 0; k < CEPS; k++) { const mean = rows.reduce((s, r) => s + r[k], 0) / rows.length; const sd = Math.sqrt(rows.reduce((s, r) => s + (r[k] - mean) ** 2, 0) / rows.length) || 1; for (const r of rows) r[k] = (r[k] - mean) / sd; }
  return rows.map((r, i) => { const a = rows[Math.max(0, i - 2)]; const b = rows[Math.min(rows.length - 1, i + 2)]; return Float32Array.from([...r, ...r.map((_, k) => (b[k] - a[k]) * 0.6)]); });
}
/** How different two words sound, whatever their speed. */
export function apart(a, b) {
  const n = a.length; const m = b.length; if (!n || !m) return 99;
  const band = Math.max(12, Math.abs(n - m) + 6, Math.round(Math.max(n, m) * 0.25));
  let last = new Float32Array(m + 1).fill(1e9); last[0] = 0;
  for (let i = 1; i <= n; i++) {
    const row = new Float32Array(m + 1).fill(1e9); const mid = Math.round((i * m) / n);
    for (let j = Math.max(1, mid - band); j <= Math.min(m, mid + band); j++) {
      let d = 0; const p = a[i - 1]; const q = b[j - 1]; for (let k = 0; k < p.length; k++) d += (p[k] - q[k]) ** 2;
      d = Math.sqrt(d); row[j] = Math.min(last[j] + d, row[j - 1] + d, last[j - 1] + 2 * d);
    }
    last = row;
  }
  return last[m] / (n + m) + 0.8 * Math.abs(Math.log(n / m));
}
/** @param taught [{ word, shape }] → { word, sure, second } */
export function whichWord(heard, taught) {
  const best = new Map();
  for (const t of taught) { const d = apart(heard, t.shape); if (d < (best.get(t.word) ?? 99)) best.set(t.word, d); }
  const [a, b] = [...best].sort((x, y) => x[1] - y[1]);
  if (!a) return { word: null, sure: false };
  return { word: a[0], second: b?.[0], distance: a[1], sure: !b || (b[1] - a[1]) / b[1] > 0.06 };
}
/** Each clip is hidden once and must be found from the others. */
export function examine(taught) {
  const many = taught.filter((t) => taught.some((o) => o !== t && o.word === t.word)); const mixed = {};
  let right = 0;
  for (const t of many) { const r = whichWord(t.shape, taught.filter((o) => o !== t)); if (r.word === t.word) right += 1; else mixed[`${t.word} → ${r.word}`] = (mixed[`${t.word} → ${r.word}`] || 0) + 1; }
  return { right, of: many.length, mixed: Object.entries(mixed).sort((a, b) => b[1] - a[1]) };
}
