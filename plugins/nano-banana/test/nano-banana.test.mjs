// Tests of the pure parts and the service with a fake Gemini API. Run: node --test test/
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { buildRequest, cleanModel, explainHttpError, explainNoImage, parseResponse, redact } from '../lib/gemini.js';
import { createKeyStore, pick, readJsonField } from '../lib/store.js';
import { createRpcHandler, createService } from '../index.js';

const KEY = 'AIzaSyTESTKEY_0123456789abcdefghijklmnop';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==';
const tmp = () => mkdtempSync(path.join(os.tmpdir(), 'nb-test-'));
const fakeCredentials = () => {
  const records = new Map();
  return {
    records,
    readRecord: async (k) => records.get(k),
    modifyRecord: async (k, fn) => {
      const next = await fn(records.get(k));
      if (next !== undefined) records.set(k, next);
      return records.get(k);
    },
    deleteRecord: async (k) => void records.delete(k),
  };
};

test('request body: prompt, inline reference images, image config', () => {
  const body = buildRequest({ prompt: '  a banana  ', images: [{ mimeType: 'image/png', data: PNG }], aspectRatio: '16:9', size: '2K' });
  assert.deepEqual(body.contents[0].parts[0], { text: 'a banana' });
  assert.deepEqual(body.contents[0].parts[1], { inlineData: { mimeType: 'image/png', data: PNG } });
  assert.deepEqual(body.generationConfig, { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '16:9', imageSize: '2K' } });
  assert.equal(buildRequest({ prompt: 'x' }).generationConfig.imageConfig, undefined);
  assert.throws(() => buildRequest({ prompt: ' ' }), /prompt/);
  assert.throws(() => buildRequest({ prompt: 'x', aspectRatio: '7:3' }), /aspect_ratio/);
  assert.throws(() => buildRequest({ prompt: 'x', size: '2k' }), /size/);
  assert.throws(() => buildRequest({ prompt: 'x', images: [{ mimeType: 'image/gif', data: 'x' }] }), /reference image/);
  assert.throws(() => buildRequest({ prompt: 'x', images: Array(15).fill({ mimeType: 'image/png', data: PNG }) }), /14/);
});

test('model names: gemini ids only', () => {
  assert.equal(cleanModel('models/gemini-nano-banana-3'), 'gemini-nano-banana-3');
  assert.equal(cleanModel(''), 'gemini-nano-banana-2.1');
  assert.throws(() => cleanModel('../evil'), /Gemini model id/);
  assert.throws(() => cleanModel('gpt-image-2'), /Gemini model id/);
});

test('response parsing: images, text, thoughts skipped, block reasons explained', () => {
  const r = parseResponse({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'thinking', thought: true }, { text: 'Here you go' }, { inlineData: { mimeType: 'image/png', data: PNG } }] } }],
  });
  assert.equal(r.images.length, 1);
  assert.equal(r.text, 'Here you go');
  const blocked = parseResponse({ promptFeedback: { blockReason: 'SAFETY' }, candidates: [] });
  assert.equal(blocked.images.length, 0);
  assert.match(explainNoImage(blocked), /safety/i);
  assert.match(explainNoImage(parseResponse({ candidates: [{ finishReason: 'IMAGE_SAFETY', content: { parts: [] } }] })), /safety/i);
  assert.match(explainNoImage(parseResponse({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'I cannot' }] } }] })), /I cannot/);
});

test('errors are mapped and never carry the key', () => {
  const bad = explainHttpError(400, JSON.stringify({ error: { message: `API key not valid. Please pass a valid API key. ${KEY}`, status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } }), [KEY]);
  assert.equal(bad.code, 'bad-key');
  assert.ok(!bad.message.includes(KEY));
  const quota = explainHttpError(429, JSON.stringify({ error: { message: `quota for key=${KEY}`, status: 'RESOURCE_EXHAUSTED' } }), [KEY]);
  assert.equal(quota.code, 'quota');
  assert.ok(!quota.message.includes(KEY));
  assert.equal(explainHttpError(404, '{}').code, 'no-model');
  assert.equal(explainHttpError(403, '{}').code, 'forbidden');
  assert.equal(explainHttpError(503, 'down').code, 'server');
  assert.equal(redact(`x ${KEY} y ?key=abc&z=1`), 'x [redacted] y ?key=[redacted]&z=1');
});

test('key store: credential store, private-file fallback and migration', async () => {
  const dir = tmp();
  try {
    const file = path.join(dir, 'secrets.json');
    const fileStore = createKeyStore({ credentials: undefined, file });
    assert.equal(fileStore.backend(), 'file');
    await fileStore.set(KEY);
    assert.equal(await fileStore.get(), KEY);
    await assert.rejects(fileStore.set('a b'), /single word/);
    const creds = fakeCredentials();
    const store = createKeyStore({ credentials: creds, file });
    assert.equal(await store.get(), KEY);
    assert.equal(creds.records.get('nano-banana/api-key').key, KEY);
    assert.ok(!readFileSync(file, 'utf8').includes(KEY), 'key left in the fallback file after migration');
    await store.remove();
    assert.equal(await store.has(), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('JSON field import: dotted path and pointer; missing and empty fields', async () => {
  const dir = tmp();
  try {
    const file = path.join(dir, 'google.json');
    writeFileSync(file, '\uFEFF' + JSON.stringify({ google: { api_key: KEY, empty: '' } }));
    assert.equal((await readJsonField(file, 'google.api_key')).value, KEY);
    assert.equal(pick({ a: { b: [1, 2] } }, '/a/b/1'), 2);
    await assert.rejects(readJsonField(file, 'google.empty'), /Nothing at/);
    await assert.rejects(readJsonField(path.join(dir, 'nope.json'), 'x'), /not found/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

function fakeGemini({ fail } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    if (fail) return new Response(JSON.stringify({ error: { message: `denied for ${KEY}`, status: 'PERMISSION_DENIED' } }), { status: 403 });
    if (url.includes('/models?')) return new Response(JSON.stringify({ models: [{ name: 'models/gemini-nano-banana-2.1', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-3.5-flash', supportedGenerationMethods: ['generateContent'] }, { name: 'models/imagen-4.0-generate-001' }] }), { status: 200 });
    return new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'done' }, { inlineData: { mimeType: 'image/png', data: PNG } }] } }] }), { status: 200 });
  };
  return { calls, fetchImpl };
}

test('service: import, generate with a local reference, save_to; key only in the header', async () => {
  const dir = tmp();
  try {
    const keyFile = path.join(dir, 'google.json');
    writeFileSync(keyFile, JSON.stringify({ google: { api_key: KEY } }));
    const refFile = path.join(dir, 'ref.png');
    writeFileSync(refFile, Buffer.from(PNG, 'base64'));
    const api = fakeGemini();
    const service = createService({ dataDir: path.join(dir, 'data'), credentials: fakeCredentials(), fetchImpl: api.fetchImpl });
    const imported = await service.importKey({ file: keyFile, field: 'google.api_key' });
    assert.ok(!imported.text.includes(KEY));
    const out = await service.run({ prompt: 'a slide visual', image_paths: [refFile], aspect_ratio: '16:9', count: 2, save_to: path.join(dir, 'figures') }, { cwd: dir, inline: false });
    assert.equal(api.calls.length, 2);
    for (const c of api.calls) {
      assert.ok(!c.url.includes(KEY), 'key leaked into the URL');
      assert.equal(c.init.headers['x-goog-api-key'], KEY);
      const body = JSON.parse(c.init.body);
      assert.equal(body.contents[0].parts.length, 2);
      assert.equal(body.generationConfig.imageConfig.aspectRatio, '16:9');
    }
    assert.match(api.calls[0].url, /models\/gemini-nano-banana-2\.1:generateContent$/);
    assert.equal(readdirSync(path.join(dir, 'figures')).length, 2);
    assert.equal(out.paths.length, 4);
    assert.ok(!JSON.stringify(out).includes(KEY));
    const tested = await service.test();
    assert.deepEqual(tested.models, ['gemini-nano-banana-2.1']);
    assert.ok(!tested.text.includes(KEY));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('service: missing key and API errors are explained without the key', async () => {
  const dir = tmp();
  try {
    const none = createService({ dataDir: path.join(dir, 'a'), credentials: fakeCredentials(), fetchImpl: fakeGemini().fetchImpl });
    await assert.rejects(none.run({ prompt: 'x' }, {}), /No Google API key/);
    const service = createService({ dataDir: path.join(dir, 'b'), credentials: fakeCredentials(), fetchImpl: fakeGemini({ fail: true }).fetchImpl });
    await service.keys.set(KEY);
    await assert.rejects(service.run({ prompt: 'x' }, {}), (e) => {
      assert.ok(!e.message.includes(KEY));
      assert.match(e.message, /refused the key/);
      return true;
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('rpc route: owner only, headers checked, state never contains the key', async () => {
  const dir = tmp();
  try {
    const service = createService({ dataDir: dir, credentials: fakeCredentials(), fetchImpl: fakeGemini().fetchImpl });
    const handler = createRpcHandler(service);
    const call = async (peer, headers, body) => {
      const { Readable } = await import('node:stream');
      const req = Readable.from([Buffer.from(JSON.stringify(body))]);
      req.method = 'POST';
      req.headers = headers;
      let status = 0;
      let text = '';
      const res = { headersSent: false, setHeader() {}, set statusCode(v) { status = v; }, end(t) { text = t; } };
      await handler(req, res, peer);
      return { status, json: JSON.parse(text) };
    };
    const owner = { principal: { kind: 'owner' } };
    const good = { 'x-dsh-nano-banana': '1', 'content-type': 'application/json' };
    assert.equal((await call(null, good, { method: 'state.get' })).status, 403);
    assert.equal((await call(owner, { 'content-type': 'application/json' }, { method: 'state.get' })).status, 403);
    const set = await call(owner, good, { method: 'key.set', args: { key: KEY } });
    assert.equal(set.json.ok, true);
    assert.equal(set.json.value.hasKey, true);
    assert.ok(!JSON.stringify(set.json).includes(KEY));
    const tested = await call(owner, good, { method: 'key.test' });
    assert.ok(!JSON.stringify(tested.json).includes(KEY));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
