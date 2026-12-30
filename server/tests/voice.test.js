// Bambara voice services, against local stand-ins for the speech and AI APIs.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const supertest = require('supertest');
const { getApp, resetTestDb, prisma, request, signAccessFor } = require('./helper');

const KEYS = ['VOICE_ASR_URL', 'VOICE_ASR_KEY', 'VOICE_TTS_URL', 'ANTHROPIC_API_KEY', 'DJELIA_API_KEY', 'DJELIA_API_URL'];
let app; let token; let server; let seen; let answer;
const realFetch = global.fetch;

test.before(async () => {
  server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => { seen = { path: req.url, headers: req.headers, body: Buffer.concat(chunks) }; answer(res, seen); });
  }).listen(0);
  await new Promise((r) => server.once('listening', r));
});
test.after(() => { server.close(); global.fetch = realFetch; });
test.beforeEach(async () => {
  await resetTestDb();
  KEYS.forEach((k) => delete process.env[k]);
  global.fetch = realFetch;
  app = getApp();
  token = signAccessFor(await prisma.user.create({ data: { email: 'g@t.test', name: 'g', passwordHash: 'x', role: 'CUSTOMER' } }));
});
const url = () => `http://127.0.0.1:${server.address().port}/`;
const json = (body) => (res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body)); };
const listen = (type = 'audio/webm') => supertest(app).post('/api/voice/listen').set('Authorization', `Bearer ${token}`)
  .attach('audio', Buffer.from('sound'), { filename: 'a.webm', contentType: type });

test('voice — nothing configured: status says so, calls are refused cleanly', async () => {
  assert.deepEqual((await request(app, 'GET', '/api/voice/status')).body, { listen: false, speak: false, understand: false });
  assert.equal((await listen()).status, 503);
  assert.equal((await request(app, 'POST', '/api/voice/understand', { body: {} })).status, 401);
});

test('voice — listen passes the recording on and returns Bambara plus French', async () => {
  process.env.VOICE_ASR_URL = url(); process.env.VOICE_ASR_KEY = 'k';
  answer = json({ text: 'n bɛ malo ɲini', translation: 'je cherche du riz' });
  const r = await listen();
  assert.deepEqual([r.status, r.body], [200, { bm: 'n bɛ malo ɲini', fr: 'je cherche du riz' }]);
  assert.equal(seen.body.toString(), 'sound');
  assert.equal(seen.headers.authorization, 'Bearer k');
  assert.equal((await listen('application/pdf')).status, 400);
  answer = (res) => { res.statusCode = 500; res.end(); };
  assert.deepEqual([(await listen()).status, (await listen()).body.error], [502, 'VOICE_UNAVAILABLE']);
});

test('voice — understand keeps only valid fields; nonsense becomes "unknown"', async () => {
  process.env.ANTHROPIC_API_KEY = 'k';
  let reply;
  global.fetch = async () => ({ ok: true, json: async () => ({ content: [{ text: reply }] }) });
  const ask = () => request(app, 'POST', '/api/voice/understand', { token, body: { text: 'n bɛ malo fila ɲini', step: 'seek' } });
  reply = 'Sure: {"intent":"search","query":"riz","queryEn":"rice","quantity":2,"phone":"123","extra":"x"}';
  assert.deepEqual((await ask()).body, { intent: 'search', query: 'riz', queryEn: 'rice', quantity: 2, phone: null });
  reply = '{"intent":"place_order_now"}';
  assert.equal((await ask()).body.intent, 'unknown');
  reply = '{"intent":"question","reply":{"bm":"Bazin ka ɲi ɲɛnajɛ ma. I bɛ min fɛ?","fr":"Le bazin est bien pour les fêtes. Lequel voulez-vous ?","asks":true}}';
  assert.equal((await ask()).body.reply.asks, true);
  // An invented price or discount never reaches the customer.
  for (const bad of ['Le riz coûte 500', 'Je fais une remise']) {
    reply = JSON.stringify({ intent: 'question', reply: { bm: 'Malo', fr: bad } });
    assert.deepEqual((await ask()).body, { intent: 'human' });
  }
  reply = 'no json';
  assert.equal((await ask()).body.intent, 'unknown');
});

test('voice — speak returns audio, and refuses anything that is not audio', async () => {
  process.env.VOICE_TTS_URL = url();
  answer = (res) => { res.setHeader('content-type', 'audio/wav'); res.end('RIFF'); };
  const ok = await supertest(app).post('/api/voice/speak').set('Authorization', `Bearer ${token}`).send({ text: 'I ni ce' });
  assert.deepEqual([ok.status, ok.headers['content-type']], [200, 'audio/wav']);
  assert.equal(JSON.parse(seen.body).inputs, 'I ni ce');
  answer = json({ error: 'loading' });
  assert.equal((await request(app, 'POST', '/api/voice/speak', { token, body: { text: 'x' } })).status, 502);
});

test('voice — one Djelia key gives ears, voice and translation', async () => {
  process.env.DJELIA_API_KEY = 'dj'; process.env.DJELIA_API_URL = url().slice(0, -1);
  assert.deepEqual((await request(app, 'GET', '/api/voice/status')).body, { listen: true, speak: true, understand: false });
  const calls = [];
  answer = (res, req) => {
    calls.push(req.path);
    assert.equal(req.headers.authorization, 'Bearer dj');
    if (req.path === '/audio/transcriptions') { assert.match(req.body.toString(), /sunjata-1/); return json({ text: 'n bɛ malo ɲini' })(res); }
    if (req.path === '/chat/completions') {
      assert.deepEqual(JSON.parse(req.body).djelia, { source_language: 'bam_Latn', target_language: 'fra_Latn' });
      return json({ choices: [{ message: { content: 'je cherche du riz' } }] })(res);
    }
    assert.equal(JSON.parse(req.body).input, 'Aw ni ce'); res.setHeader('content-type', 'audio/mpeg'); return res.end('mp3');
  };
  assert.deepEqual((await listen()).body, { bm: 'n bɛ malo ɲini', fr: 'je cherche du riz' });
  const say = () => supertest(app).post('/api/voice/speak').set('Authorization', `Bearer ${token}`).send({ text: 'Aw ni ce' });
  assert.equal((await say()).status, 200); assert.equal((await say()).status, 200);
  assert.deepEqual(calls, ['/audio/transcriptions', '/chat/completions', '/audio/speech']); // second time from memory
});
