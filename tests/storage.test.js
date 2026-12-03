'use strict';
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const R2_ENV = {
  R2_ACCOUNT_ID: 'acc123',
  R2_ACCESS_KEY_ID: 'test-key-id',
  R2_SECRET_ACCESS_KEY: 'test-secret',
  R2_BUCKET: 'portal-midia',
  R2_PUBLIC_URL: 'https://midia.example.test/',
};
const STORAGE = require.resolve('../server/storage.js');
const realFetch = globalThis.fetch;

function loadStorage(env) {
  Object.keys(R2_ENV).forEach((k) => { delete process.env[k]; });
  Object.assign(process.env, env);
  delete require.cache[STORAGE];
  return require(STORAGE);
}

afterEach(() => {
  globalThis.fetch = realFetch;
  Object.keys(R2_ENV).forEach((k) => { delete process.env[k]; });
  delete require.cache[STORAGE];
});

test('local mode writes under public/uploads and deletes the file again', async () => {
  const storage = loadStorage({});
  assert.equal(storage.driver(), 'local');
  const url = await storage.put('uploads/test-tmp/a1.txt', Buffer.from('oi'), 'text/plain');
  const file = path.join(__dirname, '..', 'public', 'uploads', 'test-tmp', 'a1.txt');
  assert.equal(url, '/uploads/test-tmp/a1.txt');
  assert.equal(fs.readFileSync(file, 'utf8'), 'oi');
  await storage.remove(url);
  assert.equal(fs.existsSync(file), false);
  fs.rmSync(path.dirname(file), { recursive: true, force: true });
});

test('R2 mode uploads with a signed PUT and returns the public Cloudflare URL', async () => {
  const calls = [];
  globalThis.fetch = async (req) => { calls.push(req); return new Response(null, { status: 200 }); };
  const storage = loadStorage(R2_ENV);
  assert.equal(storage.driver(), 'r2');
  assert.equal(storage.publicOrigin(), 'https://midia.example.test');

  const url = await storage.put('uploads/2026/12/abc.webp', Buffer.from('img'), 'image/webp');
  assert.equal(url, 'https://midia.example.test/uploads/2026/12/abc.webp');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'PUT');
  assert.equal(calls[0].url, 'https://acc123.r2.cloudflarestorage.com/portal-midia/uploads/2026/12/abc.webp');
  assert.match(calls[0].headers.get('authorization'), /^AWS4-HMAC-SHA256 Credential=test-key-id\//);
  assert.equal(calls[0].headers.get('content-type'), 'image/webp');

  await storage.remove(url);
  assert.equal(calls[1].method, 'DELETE');
});

test('R2 errors surface instead of silently losing the upload', async () => {
  globalThis.fetch = async () => new Response('denied', { status: 403 });
  const storage = loadStorage(R2_ENV);
  await assert.rejects(storage.put('uploads/x/y.webp', Buffer.from('1'), 'image/webp'), /HTTP 403/);
});

test('rejects incomplete R2 configuration and unsafe keys', () => {
  assert.throws(() => loadStorage({ R2_BUCKET: 'only-bucket' }), /incompleta/);
  const storage = loadStorage({});
  assert.equal(storage.keyFromUrl('/uploads/../data/portal.db'), null);
  assert.equal(storage.keyFromUrl('https://outro-site.com/uploads/a.webp'), null);
  assert.equal(storage.keyFromUrl('/uploads/2026/12/a.webp'), 'uploads/2026/12/a.webp');
});
