'use strict';
/**
 * End-to-end API tests: runs the real app against a throwaway database.
 * Covers the publishing flow (admin → public), scheduling, draft/preview/publish
 * of the customization, anonymous complaints + tracking, business approval,
 * XSS sanitizing, permissions and CSRF.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'portal-test-'));
process.env.DATA_DIR = TMP;
process.env.ADMIN_EMAIL = 'admin@teste.local';
process.env.ADMIN_PASSWORD = 'Teste12345';
process.env.SEED_DEMO = '0';

const app = require('../server/index.js');
const { seedIfEmpty } = require('../server/seed.js');

let server;
let base;
let cookie = '';

async function call(method, url, { body, form, auth = true, headers = {} } = {}) {
  const h = { 'X-Requested-With': 'portal', ...headers };
  if (auth && cookie) h.Cookie = cookie;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { h['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(base + url, { method, headers: h, body: payload });
  const set = res.headers.get('set-cookie');
  if (set && set.startsWith('pv_session=')) cookie = set.split(';')[0];
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

const localISO = (days) => {
  const d = new Date(Date.now() + days * 864e5 - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
};

before(async () => {
  seedIfEmpty();
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await call('POST', '/api/admin/auth/login', { body: { email: 'admin@teste.local', password: 'Teste12345' } });
  assert.equal(r.status, 200);
});

after(() => { server.close(); });

test('rejects wrong password and blocks requests without the CSRF header', async () => {
  const bad = await call('POST', '/api/admin/auth/login', { auth: false, body: { email: 'admin@teste.local', password: 'errada' } });
  assert.equal(bad.status, 401);
  const res = await fetch(`${base}/api/admin/m/news`, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(res.status, 403);
});

test('published news appears on the public site; scheduled and draft news do not', async () => {
  const now = await call('POST', '/api/admin/m/news', { body: { title: 'Notícia publicada', content: '<p>ok<script>alert(1)</script></p>', status: 'published' } });
  assert.equal(now.status, 201);
  assert.ok(!now.json.data.content.includes('<script'), 'rich text must be sanitized');
  await call('POST', '/api/admin/m/news', { body: { title: 'Notícia agendada', status: 'published', publish_at: localISO(3) } });
  await call('POST', '/api/admin/m/news', { body: { title: 'Notícia rascunho', status: 'draft' } });
  const pub = await call('GET', '/api/news', { auth: false });
  assert.deepEqual(pub.json.data.map((n) => n.title), ['Notícia publicada']);
  assert.equal((await call('GET', `/api/news/${now.json.data.slug}`, { auth: false })).status, 200);
});

test('customization: draft is visible only in preview until published', async () => {
  const { json } = await call('GET', '/api/admin/settings');
  const draft = { ...json.data.draft, hero: { ...json.data.draft.hero, title: 'Título novo' } };
  const saved = await call('PUT', '/api/admin/settings', { body: draft });
  assert.equal(saved.json.data.status.hasDraft, true);
  assert.notEqual((await call('GET', '/api/site', { auth: false })).json.data.settings.hero.title, 'Título novo');
  assert.equal((await call('GET', '/api/site?preview=1')).json.data.settings.hero.title, 'Título novo');
  await call('POST', '/api/admin/settings/publish');
  assert.equal((await call('GET', '/api/site', { auth: false })).json.data.settings.hero.title, 'Título novo');
});

test('anonymous complaint never stores identity and can be tracked with protocol + code', async () => {
  const fd = new FormData();
  fd.set('anonymous', '1');
  fd.set('type', 'iluminacao');
  fd.set('description', 'Poste apagado há duas semanas na rua principal');
  fd.set('name', 'Não deve salvar');
  fd.set('contact', '62 90000-0000');
  const sent = await call('POST', '/api/tickets', { auth: false, form: fd });
  assert.equal(sent.status, 201);
  const { protocol, code } = sent.json.data;
  const t = (await call('GET', `/api/admin/m/tickets?q=${protocol}`)).json.data[0];
  assert.ok(!t.name, 'name must not be stored');
  assert.ok(!t.contact, 'contact must not be stored');
  assert.equal(t.anonymous, true);
  assert.equal((await call('GET', `/api/tickets/track?protocol=${protocol}&code=ZZZZZZ`, { auth: false })).status, 404);
  await call('PUT', `/api/admin/m/tickets/${t.id}`, { body: { status: 'encaminhada', public_reply: 'Encaminhado à Secretaria de Obras' } });
  await call('POST', `/api/admin/tickets/${t.id}/notes`, { body: { note: 'Nota interna sigilosa' } });
  const tr = await call('GET', `/api/tickets/track?protocol=${protocol}&code=${code}`, { auth: false });
  assert.equal(tr.json.data.status, 'encaminhada');
  assert.equal(tr.json.data.public_reply, 'Encaminhado à Secretaria de Obras');
  assert.ok(!JSON.stringify(tr.json).includes('sigilosa'), 'internal notes must stay private');
});

test('business requests stay pending until approved and hide the owner contact', async () => {
  const fd = new FormData();
  fd.set('name', 'Sorveteria Teste');
  fd.set('category', 'Alimentação');
  fd.set('owner_name', 'Fulano');
  fd.set('owner_contact', '62 99999-0000');
  fd.set('consent', '1');
  const req = await call('POST', '/api/businesses/request', { auth: false, form: fd });
  assert.equal(req.status, 201);
  assert.equal((await call('GET', '/api/businesses?q=Sorveteria', { auth: false })).json.data.length, 0);
  await call('PUT', `/api/admin/m/businesses/${req.json.data.id}`, { body: { status: 'approved' } });
  const pub = await call('GET', '/api/businesses?q=Sorveteria', { auth: false });
  assert.equal(pub.json.data.length, 1);
  assert.equal(pub.json.data[0].owner_contact, undefined);
});

test('attendant role can update tickets but cannot create news or see users', async () => {
  const created = await call('POST', '/api/admin/users', { body: { name: 'Atendente', email: 'at@teste.local', role: 'attendant', password: 'Atende1234' } });
  assert.equal(created.status, 201);
  const adminCookie = cookie;
  cookie = '';
  await call('POST', '/api/admin/auth/login', { body: { email: 'at@teste.local', password: 'Atende1234' } });
  assert.equal((await call('POST', '/api/admin/m/news', { body: { title: 'x' } })).status, 403);
  assert.equal((await call('GET', '/api/admin/users')).status, 403);
  assert.equal((await call('GET', '/api/admin/m/tickets')).status, 200);
  cookie = adminCookie;
});

test('javascript: URLs are rejected in links', async () => {
  const r = await call('POST', '/api/admin/m/menu', { body: { label: 'Mal', url: 'javascript:alert(1)' } });
  assert.equal(r.status, 400);
});
