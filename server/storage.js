'use strict';
/**
 * Public file storage (images, documents and videos uploaded in the panel).
 *
 * - Cloudflare R2, when R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY /
 *   R2_BUCKET / R2_PUBLIC_URL are set. Files are served by Cloudflare from R2_PUBLIC_URL.
 * - Local disk (public/uploads, served at /uploads) otherwise.
 *
 * Private ticket attachments never go through here: they always stay on local disk.
 * Object keys look like "uploads/2026/12/abc123.webp".
 */
const path = require('node:path');
const fs = require('node:fs');

const LOCAL_ROOT = path.join(__dirname, '..', 'public');
const R2_TIMEOUT_MS = 30000;
const CACHE_CONTROL = 'public, max-age=3600';

const env = (k) => String(process.env[k] || '').trim();

function r2Config() {
  const cfg = {
    accountId: env('R2_ACCOUNT_ID'),
    accessKeyId: env('R2_ACCESS_KEY_ID'),
    secretAccessKey: env('R2_SECRET_ACCESS_KEY'),
    bucket: env('R2_BUCKET'),
    publicUrl: env('R2_PUBLIC_URL').replace(/\/+$/, ''),
  };
  const set = Object.values(cfg).filter(Boolean).length;
  if (set === 0) return null;
  if (set < 5) throw new Error('Configuração do Cloudflare R2 incompleta: defina R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET e R2_PUBLIC_URL.');
  if (!/^https:\/\//.test(cfg.publicUrl)) throw new Error('R2_PUBLIC_URL deve começar com https:// (domínio público do bucket).');
  return cfg;
}

const R2 = r2Config();
let client = null;
function r2Client() {
  if (!client) {
    const { AwsClient } = require('aws4fetch');
    client = new AwsClient({ accessKeyId: R2.accessKeyId, secretAccessKey: R2.secretAccessKey, service: 's3', region: 'auto' });
  }
  return client;
}

const safeKey = (key) => {
  const k = String(key).replace(/^\/+/, '');
  if (!/^uploads\/[A-Za-z0-9/_.-]+$/.test(k) || k.includes('..')) throw new Error(`Chave de arquivo inválida: ${key}`);
  return k;
};
const objectUrl = (key) => `https://${R2.accountId}.r2.cloudflarestorage.com/${encodeURIComponent(R2.bucket)}/${key}`;

async function r2Request(method, key, body, contentType) {
  const headers = body ? { 'Content-Type': contentType || 'application/octet-stream', 'Cache-Control': CACHE_CONTROL } : {};
  const res = await r2Client().fetch(objectUrl(key), { method, body, headers, signal: AbortSignal.timeout(R2_TIMEOUT_MS) });
  if (!res.ok && !(method === 'DELETE' && res.status === 404)) {
    throw new Error(`Cloudflare R2 recusou ${method} ${key} (HTTP ${res.status}).`);
  }
}

/** Store a buffer and return its public URL. */
async function put(key, buffer, contentType) {
  const k = safeKey(key);
  if (R2) {
    await r2Request('PUT', k, buffer, contentType);
    return `${R2.publicUrl}/${k}`;
  }
  const full = path.join(LOCAL_ROOT, k);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, buffer);
  return `/${k}`;
}

/** Object key for a public URL produced by put() (null when the URL is not ours). */
function keyFromUrl(url) {
  const u = String(url || '');
  let k = null;
  if (R2 && u.startsWith(`${R2.publicUrl}/`)) k = u.slice(R2.publicUrl.length + 1);
  else if (u.startsWith('/uploads/')) k = u.slice(1);
  if (!k) return null;
  try { return safeKey(k); } catch { return null; }
}

/** Delete the file behind a public URL (local files stay deletable after switching to R2). */
async function remove(url) {
  const k = keyFromUrl(url);
  if (!k) return;
  if (R2 && String(url).startsWith(`${R2.publicUrl}/`)) { await r2Request('DELETE', k); return; }
  const full = path.resolve(LOCAL_ROOT, k);
  if (full.startsWith(path.resolve(LOCAL_ROOT, 'uploads') + path.sep) && fs.existsSync(full)) fs.unlinkSync(full);
}

/** Origin of the public bucket, for the Content-Security-Policy (empty when using local disk). */
const publicOrigin = () => (R2 ? new URL(R2.publicUrl).origin : '');

module.exports = { put, remove, keyFromUrl, publicOrigin, driver: () => (R2 ? 'r2' : 'local') };
