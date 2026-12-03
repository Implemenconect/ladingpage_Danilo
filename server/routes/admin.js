'use strict';
const express = require('express');
const { all, get, run } = require('../db');
const { MODULES, ROLES, ACTIONS, SYSTEM_PERMS, moduleByKey, TICKET_STATUS } = require('../schema');
const crud = require('../crud');
const settings = require('../settings');
const auth = require('../auth');
const mailer = require('../mailer');
const sine = require('../sine');
const evg = require('../evg');

const router = express.Router();
const ok = (res, data, meta) => res.json({ success: true, data, ...(meta ? { meta } : {}) });
const notFound = (res) => res.status(404).json({ success: false, error: 'Registro não encontrado.' });

// ---- Authentication -----------------------------------------------------

const loginLimiter = auth.rateLimit({ windowMs: 15 * 60 * 1000, max: 10, key: (req) => `${req.ip}:${String(req.body.email || '').toLowerCase()}` });

router.post('/auth/login', loginLimiter, (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const user = get('SELECT * FROM users WHERE email = ? AND active = 1', email);
  if (!user || !auth.verifyPassword(String(req.body.password || ''), user.password_hash)) {
    return res.status(401).json({ success: false, error: 'E-mail ou senha incorretos.' });
  }
  auth.createSession(res, user.id, req.secure);
  run("UPDATE users SET last_login = datetime('now') WHERE id = ?", user.id);
  auth.audit(user, 'login', 'users', user.id, 'Entrou no painel');
  return ok(res, { name: user.name });
});

router.post('/auth/logout', (req, res) => {
  if (req.user) auth.audit(req.user, 'logout', 'users', req.user.id, 'Saiu do painel');
  auth.destroySession(req, res);
  ok(res, true);
});

router.post('/auth/forgot', auth.rateLimit({ windowMs: 60 * 60 * 1000, max: 5 }), async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const user = get('SELECT id, name, email FROM users WHERE email = ? AND active = 1', email);
    if (user) {
      const token = auth.randomToken();
      run('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
        auth.sha256(token), user.id, new Date(Date.now() + 60 * 60 * 1000).toISOString());
      const link = `${req.protocol}://${req.get('host')}/admin#/redefinir/${token}`;
      await mailer.send(user.email, 'Redefinição de senha — Portal do Vereador',
        `Olá, ${user.name}.\n\nPara criar uma nova senha, acesse (válido por 1 hora):\n${link}\n\nSe você não pediu, ignore este e-mail.`);
    }
    // Same answer whether or not the e-mail exists (no account enumeration).
    ok(res, { message: 'Se o e-mail estiver cadastrado, enviaremos um link de redefinição.' });
  } catch (err) { next(err); }
});

router.post('/auth/reset', auth.rateLimit({ windowMs: 60 * 60 * 1000, max: 10 }), (req, res) => {
  const row = get('SELECT * FROM password_resets WHERE token_hash = ? AND used = 0 AND expires_at > ?',
    auth.sha256(String(req.body.token || '')), new Date().toISOString());
  if (!row) return res.status(400).json({ success: false, error: 'Link inválido ou expirado. Solicite novamente.' });
  const problem = auth.validatePassword(req.body.password);
  if (problem) return res.status(400).json({ success: false, error: problem });
  run("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?", auth.hashPassword(req.body.password), row.user_id);
  run('UPDATE password_resets SET used = 1 WHERE token_hash = ?', row.token_hash);
  run('DELETE FROM sessions WHERE user_id = ?', row.user_id);
  auth.audit({ id: row.user_id, name: 'Recuperação de senha' }, 'password_reset', 'users', row.user_id, 'Senha redefinida por link');
  return ok(res, true);
});

router.use(auth.requireAuth);

router.get('/auth/me', (req, res) => ok(res, req.user));

router.post('/auth/password', (req, res) => {
  const user = get('SELECT * FROM users WHERE id = ?', req.user.id);
  if (!auth.verifyPassword(String(req.body.current || ''), user.password_hash)) {
    return res.status(400).json({ success: false, error: 'Senha atual incorreta.' });
  }
  const problem = auth.validatePassword(req.body.password);
  if (problem) return res.status(400).json({ success: false, error: problem });
  run("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?", auth.hashPassword(req.body.password), user.id);
  auth.audit(req.user, 'password_change', 'users', user.id, 'Alterou a própria senha');
  return ok(res, true);
});

// ---- Meta / dashboard ---------------------------------------------------

router.get('/meta', (req, res) => {
  ok(res, {
    user: req.user,
    modules: MODULES.filter((m) => auth.can(req.user, m.perm || m.key, 'view') || auth.can(req.user, m.key, 'view')),
    roles: ROLES, actions: ACTIONS, systemPerms: SYSTEM_PERMS, allModules: MODULES.map((m) => ({ key: m.key, label: m.label })),
    fonts: settings.FONTS,
    users: all('SELECT id, name FROM users WHERE active = 1 ORDER BY name'),
    mail: mailer.configured(),
  });
});

const count = (sql, ...p) => get(sql, ...p).n;

router.get('/dashboard', (req, res) => {
  const now = crud.localNow();
  const weeks = all(`SELECT strftime('%Y-%W', created_at) AS wk, MIN(date(created_at)) AS day, COUNT(*) AS n
                     FROM tickets WHERE created_at >= date('now', '-56 days') GROUP BY wk ORDER BY wk`);
  ok(res, {
    kpis: {
      newsPublished: count("SELECT COUNT(*) n FROM news WHERE status = 'published' AND publish_at <= ?", now),
      newsScheduled: count("SELECT COUNT(*) n FROM news WHERE status = 'published' AND publish_at > ?", now),
      newsDraft: count("SELECT COUNT(*) n FROM news WHERE status = 'draft'"),
      complaints: count("SELECT COUNT(*) n FROM tickets WHERE type = 'denuncia'"),
      tickets: count('SELECT COUNT(*) n FROM tickets'),
      ticketsPending: count("SELECT COUNT(*) n FROM tickets WHERE status IN ('recebida','em_analise')"),
      jobsOpen: count("SELECT COUNT(*) n FROM jobs WHERE status = 'published' AND (deadline IS NULL OR deadline = '' OR deadline >= ?)", now.slice(0, 10)),
      coursesPublished: count("SELECT COUNT(*) n FROM courses WHERE status = 'published'"),
      businesses: count("SELECT COUNT(*) n FROM businesses WHERE status = 'approved'"),
      businessesPending: count("SELECT COUNT(*) n FROM businesses WHERE status = 'pending'"),
      mandate: count("SELECT COUNT(*) n FROM mandate WHERE status = 'published'"),
      demo: MODULES.reduce((s, m) => s + count(`SELECT COUNT(*) n FROM ${m.table} WHERE is_demo = 1`), 0),
    },
    ticketsByWeek: weeks,
    ticketsByType: all('SELECT type AS k, COUNT(*) AS n FROM tickets GROUP BY type ORDER BY n DESC'),
    ticketsByStatus: all('SELECT status AS k, COUNT(*) AS n FROM tickets GROUP BY status'),
    topNews: all("SELECT title, slug, views FROM news WHERE status = 'published' ORDER BY views DESC LIMIT 5"),
    activity: auth.can(req.user, 'audit', 'view') ? all('SELECT user_name, action, summary, at FROM audit_log ORDER BY id DESC LIMIT 12') : [],
    ticketStatus: TICKET_STATUS,
  });
});

router.get('/notifications', (_req, res) => ok(res, {
  items: all('SELECT * FROM notifications ORDER BY id DESC LIMIT 30'),
  unread: count('SELECT COUNT(*) n FROM notifications WHERE read = 0'),
}));
router.post('/notifications/read', (_req, res) => { run('UPDATE notifications SET read = 1'); ok(res, true); });

router.post('/demo/clear', auth.requirePerm('settings', 'edit'), (req, res) => {
  let removed = 0;
  MODULES.forEach((m) => { removed += Number(run(`DELETE FROM ${m.table} WHERE is_demo = 1`).changes); });
  auth.audit(req.user, 'delete', 'demo', null, `Removeu ${removed} itens de demonstração`);
  ok(res, { removed });
});

router.post('/sine/sync', auth.requirePerm('jobs', 'edit'), async (req, res, next) => {
  try { ok(res, await sine.syncAll(req.user)); } catch (err) { next(err); }
});

router.post('/courses/sync', auth.requirePerm('courses', 'edit'), async (req, res, next) => {
  try { ok(res, await evg.syncOnce(req.user)); } catch (err) { next(err); }
});

// ---- Portal customization (draft → preview → publish) -------------------

router.get('/settings', auth.requirePerm('customize', 'view'), (_req, res) => ok(res, { draft: settings.read('draft'), status: settings.status() }));

router.put('/settings', auth.requirePerm('customize', 'edit'), (req, res) => {
  const clean = settings.saveDraft(req.body);
  auth.audit(req.user, 'update', 'settings', null, 'Salvou rascunho da personalização');
  ok(res, { draft: clean, status: settings.status() });
});

router.post('/settings/publish', auth.requirePerm('customize', 'publish'), (req, res) => {
  run('INSERT INTO revisions (entity, entity_id, snapshot, user_id, user_name) VALUES (?, 0, ?, ?, ?)',
    'settings', JSON.stringify(settings.read('published')), req.user.id, req.user.name);
  settings.publish();
  auth.audit(req.user, 'publish', 'settings', null, 'Publicou a personalização do portal');
  ok(res, settings.status());
});

router.post('/settings/discard', auth.requirePerm('customize', 'edit'), (req, res) => {
  settings.saveDraft(settings.read('published'));
  auth.audit(req.user, 'update', 'settings', null, 'Descartou rascunho da personalização');
  ok(res, { draft: settings.read('draft'), status: settings.status() });
});

// ---- Generic module CRUD -----------------------------------------------

function withModule(action) {
  return (req, res, next) => {
    const mod = moduleByKey(req.params.module);
    if (!mod) return notFound(res);
    // Structural modules (menu, shortcuts) are governed by the "customize" permission:
    // any write on them requires customize:edit.
    const viaParent = mod.perm && auth.can(req.user, mod.perm, action === 'view' ? 'view' : 'edit');
    if (!viaParent && !auth.can(req.user, mod.key, action)) {
      return res.status(403).json({ success: false, error: 'Você não tem permissão para esta ação.' });
    }
    req.mod = mod;
    return next();
  };
}

router.get('/m/:module', withModule('view'), (req, res) => {
  const { q, page, limit, sort, ...rest } = req.query;
  const filters = Object.fromEntries(Object.entries(rest).filter(([k]) => req.mod.fields.some((f) => f.name === k)));
  const r = crud.list(req.mod, { q, page, limit: limit || 25, filters });
  ok(res, r.items, { total: r.total, page: r.page, pages: r.pages });
});

router.get('/m/:module/suggest/:field', withModule('view'), (req, res) => {
  const f = req.mod.fields.find((x) => x.name === req.params.field && x.suggest);
  if (!f) return ok(res, []);
  return ok(res, all(`SELECT DISTINCT "${f.name}" AS v FROM ${req.mod.table} WHERE "${f.name}" IS NOT NULL AND "${f.name}" != '' ORDER BY v LIMIT 50`).map((r) => r.v));
});

router.get('/m/:module/:id', withModule('view'), (req, res) => {
  const row = crud.findById(req.mod, Number(req.params.id));
  return row ? ok(res, row) : notFound(res);
});

router.post('/m/:module', withModule('create'), (req, res) => {
  if (req.mod.noCreate) return res.status(400).json({ success: false, error: 'Este módulo recebe registros apenas pelo portal.' });
  return res.status(201).json({ success: true, data: crud.create(req.mod, req.body, req.user) });
});

router.post('/m/:module/reorder', withModule('edit'), (req, res) => {
  if (!req.mod.sortable || !Array.isArray(req.body.ids)) return res.status(400).json({ success: false, error: 'Ordenação indisponível.' });
  crud.reorder(req.mod, req.body.ids, req.user);
  return ok(res, true);
});

const STATUS_LABEL = Object.fromEntries(TICKET_STATUS.map((s) => [s.value, s.label]));

router.put('/m/:module/:id', withModule('edit'), (req, res) => {
  const result = crud.update(req.mod, Number(req.params.id), req.body, req.user);
  if (!result) return notFound(res);
  const { row, before } = result;
  if (req.mod.key === 'tickets') {
    if (row.status !== before.status) {
      run('INSERT INTO ticket_history (ticket_id, user_name, change) VALUES (?, ?, ?)', row.id, req.user.name, `Status alterado para "${STATUS_LABEL[row.status]}"`);
    }
    if (row.assigned_to !== before.assigned_to) {
      const who = row.assigned_to ? get('SELECT name FROM users WHERE id = ?', row.assigned_to) : null;
      run('INSERT INTO ticket_history (ticket_id, user_name, change) VALUES (?, ?, ?)', row.id, req.user.name, `Responsável: ${who ? who.name : 'ninguém'}`);
    }
  }
  return ok(res, row);
});

router.delete('/m/:module/:id', withModule('delete'), (req, res) => (
  crud.remove(req.mod, Number(req.params.id), req.user) ? ok(res, true) : notFound(res)
));

router.get('/m/:module/:id/revisions', withModule('view'), (req, res) => ok(res,
  all('SELECT id, user_name, at FROM revisions WHERE entity = ? AND entity_id = ? ORDER BY id DESC LIMIT 30', req.mod.key, Number(req.params.id))));

router.post('/m/:module/:id/restore/:rev', withModule('edit'), (req, res) => {
  const rev = get('SELECT * FROM revisions WHERE id = ? AND entity = ? AND entity_id = ?', Number(req.params.rev), req.mod.key, Number(req.params.id));
  if (!rev) return notFound(res);
  const snap = JSON.parse(rev.snapshot);
  const result = crud.update(req.mod, Number(req.params.id), snap, req.user);
  if (!result) return notFound(res);
  auth.audit(req.user, 'restore', req.mod.key, result.row.id, `Restaurou versão de ${rev.at}`);
  return ok(res, result.row);
});

module.exports = router;
