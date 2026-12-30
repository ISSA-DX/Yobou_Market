/**
 * Bambara voice assistant — customer app only. See lib/voice.js.
 *
 *   GET  /api/voice/status      which services are set up
 *   POST /api/voice/listen      multipart `audio` → { bm, fr }
 *   POST /api/voice/understand  { text, french?, step, options? } → intent
 *   POST /api/voice/speak       { text } → audio
 *
 * These routes only hear, speak and interpret. Basket and orders go through
 * the ordinary /api/cart and /api/orders, with all their checks.
 */
const express = require('express');
const multer = require('multer');
const { z } = require('zod');
const { requireAuth } = require('../auth/middleware');
const { rateLimit } = require('../lib/rateLimit');
const voice = require('../lib/voice');

const router = express.Router();

router.get('/status', (_req, res) => res.json(voice.enabled()));

// Paid services: signed-in or guest session required, limited per person.
router.use(requireAuth, rateLimit({ name: 'voice', windowMs: 60_000, max: 60, keyOf: (req) => req.user.id }));

const recording = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024, files: 1 }, // ~20 s
  fileFilter: (_req, file, cb) => cb(null, /^(audio|video)\/(webm|ogg|mp4|mpeg|wav|x-wav|aac|3gpp)/.test(file.mimetype)),
}).single('audio');

const unavailable = (res, err, next) => {
  if (!(err instanceof voice.VoiceError)) return next(err);
  console.warn('[voice]', err.message);
  return res.status(502).json({ error: 'VOICE_UNAVAILABLE' });
};

router.post('/listen', (req, res, next) => {
  if (!voice.enabled().listen) return res.status(503).json({ error: 'VOICE_NOT_CONFIGURED' });
  return recording(req, res, async (err) => {
    if (err) return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: 'INVALID_AUDIO' });
    if (!req.file) return res.status(400).json({ error: 'INVALID_AUDIO' });
    try {
      return res.json(await voice.transcribe(req.file.buffer, req.file.mimetype));
    } catch (e) { return unavailable(res, e, next); }
  });
});

const sentence = z.object({
  text: z.string().trim().min(1).max(500),
  french: z.string().trim().max(500).optional(),
  step: z.string().max(30),
  options: z.array(z.string().max(120)).max(10).default([]),
  // Real products the answer may use, and the last exchanges.
  facts: z.array(z.object({ name: z.string().max(120), about: z.string().max(200).default(''), inStock: z.boolean() })).max(20).default([]),
  talk: z.array(z.object({ customer: z.string().max(500), assistant: z.string().max(300).optional() })).max(4).default([]),
});
router.post('/understand', async (req, res, next) => {
  if (!voice.enabled().understand) return res.status(503).json({ error: 'VOICE_NOT_CONFIGURED' });
  try {
    return res.json(await voice.understand(sentence.parse(req.body || {})));
  } catch (e) {
    if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: e.issues });
    return unavailable(res, e, next);
  }
});

router.post('/speak', async (req, res, next) => {
  if (!voice.enabled().speak) return res.status(503).json({ error: 'VOICE_NOT_CONFIGURED' });
  try {
    const { text } = z.object({ text: z.string().trim().min(1).max(400) }).parse(req.body || {});
    const { audio, type } = await voice.speak(text);
    res.set({ 'Content-Type': type, 'Cache-Control': 'private, max-age=86400' });
    return res.send(audio);
  } catch (e) {
    if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: e.issues });
    return unavailable(res, e, next);
  }
});

module.exports = router;
