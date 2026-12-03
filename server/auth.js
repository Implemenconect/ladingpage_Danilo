'use strict';
const crypto = require('node:crypto');
const { get, run, all } = require('./db');
const { roleDefaults } = require('./schema');

const SESSION_COOKIE = 'pv_session';
const SESSION_DAYS = 7;
const SCRYPT_N = 16384;

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, { N: SCRYPT_N });
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPassword(password, stored) {
  const [algo, saltHex, hashHex] = String(stored || '').split('$');
  if (algo !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length, { N: SCRYPT_N });
  return crypto.timingSafeEqual(expected, actual);
}

const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
const randomToken = () => crypto.randomBytes(32).toString('base64url');

function validatePassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'A senha deve ter pelo menos 8 caracteres.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'A senha deve conter letras e números.';
  return null;
}

function createSession(res, userId, secure) {
  const token = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
  run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', sha256(token), userId, expires.toISOString());
  res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure, expires, path: '/' });
}

function destroySession(req, res) {
  const token = req.cookies[SESSION_COOKIE];
  if (token) run('DELETE FROM sessions WHERE token_hash = ?', sha256(token));
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

function parseCookies(req, _res, next) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  req.cookies = out;
  next();
}

function effectivePermissions(user) {
  const base = roleDefaults(user.role);
  if (user.role === 'admin') return base;
  let custom = {};
  try { custom = user.permissions ? JSON.parse(user.permissions) : {}; } catch { custom = {}; }
  return { ...base, ...custom };
}

/** Attaches req.user when a valid session cookie exists. */
function loadUser(req, _res, next) {
  req.user = null;
  const token = req.cookies[SESSION_COOKIE];
  if (!token) return next();
  const row = get(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
                   WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`, sha256(token), new Date().toISOString());
  if (row) {
    req.user = { id: row.id, name: row.name, email: row.email, role: row.role, perms: effectivePermissions(row) };
  }
  return next();
}

function can(user, module, action) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return (user.perms[module] || []).includes(action);
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ success: false, error: 'Sessão expirada. Entre novamente.' });
  return next();
}

function requirePerm(module, action) {
  return (req, res, next) => {
    if (!can(req.user, module, action)) {
      return res.status(403).json({ success: false, error: 'Você não tem permissão para esta ação.' });
    }
    return next();
  };
}

/**
 * CSRF defence for cookie-authenticated mutations: SameSite=Lax cookie +
 * mandatory custom header that cross-site forms cannot send.
 */
function csrfGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('X-Requested-With') !== 'portal') {
    return res.status(403).json({ success: false, error: 'Requisição bloqueada.' });
  }
  return next();
}

/** Tiny in-memory fixed-window rate limiter. */
function rateLimit({ windowMs, max, key = (req) => req.ip }) {
  const hits = new Map();
  setInterval(() => hits.clear(), windowMs).unref();
  return (req, res, next) => {
    const k = key(req);
    const n = (hits.get(k) || 0) + 1;
    hits.set(k, n);
    if (n > max) return res.status(429).json({ success: false, error: 'Muitas tentativas. Aguarde alguns minutos.' });
    return next();
  };
}

function audit(user, action, entity, entityId, summary) {
  run('INSERT INTO audit_log (user_id, user_name, action, entity, entity_id, summary) VALUES (?, ?, ?, ?, ?, ?)',
    user ? user.id : null, user ? user.name : 'Sistema', action, entity || null, entityId || null, summary || null);
}

function cleanupExpired() {
  const now = new Date().toISOString();
  run('DELETE FROM sessions WHERE expires_at < ?', now);
  run('DELETE FROM password_resets WHERE expires_at < ? OR used = 1', now);
}

module.exports = {
  hashPassword, verifyPassword, validatePassword, sha256, randomToken,
  createSession, destroySession, parseCookies, loadUser, can, requireAuth, requirePerm,
  csrfGuard, rateLimit, audit, cleanupExpired, effectivePermissions, listUsers: () => all('SELECT id, name FROM users WHERE active = 1'),
};
