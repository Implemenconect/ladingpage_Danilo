'use strict';
const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { all, get, run, db, DATA_DIR } = require('../db');
const { MODULES, ROLES, ACTIONS, TICKET_TYPES, TICKET_STATUS } = require('../schema');
const crud = require('../crud');
const auth = require('../auth');
const media = require('../media');

const router = express.Router();
const ok = (res, data, meta) => res.json({ success: true, data, ...(meta ? { meta } : {}) });
router.use(auth.requireAuth);

// ---- Media library -----------------------------------------------------

router.get('/media', auth.requirePerm('media', 'view'), (req, res) => {
  const where = [];
  const args = [];
  if (req.query.folder) { where.push('folder = ?'); args.push(String(req.query.folder)); }
  if (req.query.q) { where.push('(original_name LIKE ? OR alt LIKE ?)'); args.push(`%${req.query.q}%`, `%${req.query.q}%`); }
  if (req.query.kind === 'image') where.push("mime LIKE 'image/%'");
  if (req.query.kind === 'doc') where.push("mime NOT LIKE 'image/%' AND mime NOT LIKE 'video/%'");
  if (req.query.kind === 'video') where.push("mime LIKE 'video/%'");
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const limit = 48;
  const page = Math.max(Number(req.query.page) || 1, 1);
  const total = get(`SELECT COUNT(*) n FROM media ${w}`, ...args).n;
  const items = all(`SELECT * FROM media ${w} ORDER BY id DESC LIMIT ? OFFSET ?`, ...args, limit, (page - 1) * limit)
    .map((m) => ({ ...m, variants: m.variants ? JSON.parse(m.variants) : {} }));
  ok(res, items, { total, page, pages: Math.max(1, Math.ceil(total / limit)), folders: all('SELECT folder, COUNT(*) n FROM media GROUP BY folder ORDER BY folder') });
});

router.post('/media', auth.requirePerm('media', 'create'), (req, res, next) => {
  const uploader = media.adminUploader(auth.can(req.user, 'customize', 'edit')).array('files', 20);
  uploader(req, res, async (err) => {
    if (err) return next(err);
    try {
      const out = [];
      for (const f of req.files || []) out.push(await media.registerMedia(f, req.body.folder, req.user));
      auth.audit(req.user, 'upload', 'media', null, `Enviou ${out.length} arquivo(s)`);
      return res.status(201).json({ success: true, data: out.map((m) => ({ ...m, variants: m.variants ? JSON.parse(m.variants) : {} })) });
    } catch (e) { return next(e); }
  });
});

/** Find every record that references a media URL (used before deleting). */
function mediaUsage(url) {
  const hits = [];
  for (const m of MODULES) {
    const cols = m.fields.filter((f) => ['image', 'images', 'file', 'files', 'richtext', 'blocks'].includes(f.type)).map((f) => `"${f.name}"`);
    if (!cols.length) continue;
    const rows = all(`SELECT id, ${m.fields[0].name} AS label FROM ${m.table} WHERE ${cols.map((c) => `${c} LIKE ?`).join(' OR ')} LIMIT 5`, ...cols.map(() => `%${url}%`));
    rows.forEach((r) => hits.push({ module: m.label, key: m.key, id: r.id, label: r.label }));
  }
  if (get('SELECT 1 AS x FROM settings WHERE draft LIKE ? OR published LIKE ?', `%${url}%`, `%${url}%`)) hits.push({ module: 'Personalização', key: 'settings', label: 'Configurações do portal' });
  return hits;
}

router.get('/media/:id/usage', auth.requirePerm('media', 'view'), (req, res) => {
  const m = get('SELECT url FROM media WHERE id = ?', Number(req.params.id));
  return m ? ok(res, mediaUsage(m.url)) : res.status(404).json({ success: false, error: 'Arquivo não encontrado.' });
});

router.put('/media/:id', auth.requirePerm('media', 'edit'), (req, res) => {
  run('UPDATE media SET folder = ?, alt = ? WHERE id = ?', crud.plain(req.body.folder || 'Geral', 60), crud.plain(req.body.alt, 200), Number(req.params.id));
  ok(res, get('SELECT * FROM media WHERE id = ?', Number(req.params.id)));
});

router.post('/media/:id/replace', auth.requirePerm('media', 'edit'), (req, res, next) => {
  media.adminUploader(false).single('file')(req, res, async (err) => {
    if (err) return next(err);
    try {
      const row = get('SELECT * FROM media WHERE id = ?', Number(req.params.id));
      if (!row || !req.file) return res.status(400).json({ success: false, error: 'Envie a nova imagem.' });
      const updated = await media.replaceMedia(row, req.file);
      auth.audit(req.user, 'update', 'media', row.id, `Substituiu imagem ${row.original_name}`);
      return ok(res, updated);
    } catch (e) { return next(e); }
  });
});

router.delete('/media/:id', auth.requirePerm('media', 'delete'), async (req, res, next) => {
  try {
    const row = get('SELECT * FROM media WHERE id = ?', Number(req.params.id));
    if (!row) return res.status(404).json({ success: false, error: 'Arquivo não encontrado.' });
    const usage = mediaUsage(row.url);
    if (usage.length && req.query.force !== '1') {
      return res.status(409).json({ success: false, error: 'Este arquivo está em uso.', data: usage });
    }
    await media.deleteFiles(row); // local disk or Cloudflare R2
    run('DELETE FROM media WHERE id = ?', row.id);
    auth.audit(req.user, 'delete', 'media', row.id, `Excluiu arquivo ${row.original_name}`);
    return ok(res, true);
  } catch (err) {
    return next(err);
  }
});

// Private ticket attachments: only staff who can view tickets.
router.get('/ticket-files/*', auth.requirePerm('tickets', 'view'), (req, res) => {
  const p = media.diskPath(`/api/admin/ticket-files/${req.params[0]}`);
  if (!p || !fs.existsSync(p)) return res.status(404).end();
  res.set('Cache-Control', 'private, no-store');
  res.set('Content-Security-Policy', "sandbox; default-src 'none'; img-src 'self'");
  return res.sendFile(p);
});

// ---- Tickets: notes, history, export -----------------------------------

router.get('/tickets/:id/timeline', auth.requirePerm('tickets', 'view'), (req, res) => {
  const id = Number(req.params.id);
  ok(res, {
    notes: all('SELECT * FROM ticket_notes WHERE ticket_id = ? ORDER BY id DESC', id),
    history: all('SELECT * FROM ticket_history WHERE ticket_id = ? ORDER BY id DESC', id),
  });
});

router.post('/tickets/:id/notes', auth.requirePerm('tickets', 'edit'), (req, res) => {
  const note = crud.plain(req.body.note, 3000);
  if (!note) return res.status(400).json({ success: false, error: 'Escreva a observação.' });
  const id = Number(req.params.id);
  if (!get('SELECT id FROM tickets WHERE id = ?', id)) return res.status(404).json({ success: false, error: 'Solicitação não encontrada.' });
  run('INSERT INTO ticket_notes (ticket_id, user_id, user_name, note) VALUES (?, ?, ?, ?)', id, req.user.id, req.user.name, note);
  auth.audit(req.user, 'note', 'tickets', id, 'Registrou observação interna');
  return ok(res, true);
});

const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula injection guard
  return `"${s.replace(/"/g, '""')}"`;
};

router.get('/tickets/export.csv', auth.requirePerm('tickets', 'view'), (req, res) => {
  const where = [];
  const args = [];
  ['status', 'type'].forEach((k) => { if (req.query[k]) { where.push(`t.${k} = ?`); args.push(String(req.query[k])); } });
  if (req.query.from) { where.push('date(t.created_at) >= ?'); args.push(String(req.query.from)); }
  if (req.query.to) { where.push('date(t.created_at) <= ?'); args.push(String(req.query.to)); }
  const rows = all(`SELECT t.*, u.name AS assignee FROM tickets t LEFT JOIN users u ON u.id = t.assigned_to
                    ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY t.id DESC`, ...args);
  const T = Object.fromEntries(TICKET_TYPES.map((x) => [x.value, x.label]));
  const S = Object.fromEntries(TICKET_STATUS.map((x) => [x.value, x.label]));
  const head = ['Protocolo', 'Data', 'Categoria', 'Anônima', 'Nome', 'Contato', 'Bairro', 'Localização', 'Descrição', 'Status', 'Prioridade', 'Responsável'];
  const lines = rows.map((r) => [r.protocol, r.created_at, T[r.type], r.anonymous ? 'Sim' : 'Não', r.name, r.contact, r.neighborhood,
    r.location, r.description, S[r.status], r.priority, r.assignee].map(csvCell).join(';'));
  auth.audit(req.user, 'export', 'tickets', null, `Exportou relatório com ${rows.length} solicitações`);
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="solicitacoes-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(`﻿${head.join(';')}\n${lines.join('\n')}`);
});

// ---- Users & permissions -----------------------------------------------

const publicUser = (u) => ({
  id: u.id, name: u.name, email: u.email, role: u.role, active: !!u.active, last_login: u.last_login,
  permissions: u.permissions ? JSON.parse(u.permissions) : null, created_at: u.created_at,
});

function sanitizePerms(p) {
  if (!p || typeof p !== 'object') return null;
  const keys = new Set([...MODULES.map((m) => m.key), 'customize', 'media', 'settings', 'audit', 'users']);
  const out = {};
  for (const [k, v] of Object.entries(p)) {
    if (keys.has(k) && Array.isArray(v)) out[k] = v.filter((a) => ACTIONS.includes(a));
  }
  return out;
}

function validateUserBody(b, { isNew }) {
  const name = crud.plain(b.name, 120);
  const email = String(b.email || '').trim().toLowerCase();
  if (!name) throw new crud.ValidationError('Informe o nome.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new crud.ValidationError('E-mail inválido.');
  if (!ROLES[b.role]) throw new crud.ValidationError('Perfil inválido.');
  if (isNew || b.password) {
    const problem = auth.validatePassword(b.password);
    if (problem) throw new crud.ValidationError(problem);
  }
  return { name, email, role: b.role, active: b.active === false ? 0 : 1, permissions: b.role === 'admin' ? null : sanitizePerms(b.permissions) };
}

router.get('/users', auth.requirePerm('users', 'view'), (_req, res) => ok(res, all('SELECT * FROM users ORDER BY name').map(publicUser)));

router.post('/users', auth.requirePerm('users', 'create'), (req, res) => {
  const d = validateUserBody(req.body, { isNew: true });
  if (get('SELECT id FROM users WHERE email = ?', d.email)) throw new crud.ValidationError('Já existe um usuário com este e-mail.');
  const r = run('INSERT INTO users (name, email, password_hash, role, permissions, active) VALUES (?, ?, ?, ?, ?, ?)',
    d.name, d.email, auth.hashPassword(req.body.password), d.role, d.permissions, d.active);
  auth.audit(req.user, 'create', 'users', Number(r.lastInsertRowid), `Criou usuário ${d.name} (${ROLES[d.role].label})`);
  res.status(201).json({ success: true, data: publicUser(get('SELECT * FROM users WHERE id = ?', Number(r.lastInsertRowid))) });
});

router.put('/users/:id', auth.requirePerm('users', 'edit'), (req, res) => {
  const id = Number(req.params.id);
  const existing = get('SELECT * FROM users WHERE id = ?', id);
  if (!existing) return res.status(404).json({ success: false, error: 'Usuário não encontrado.' });
  const d = validateUserBody(req.body, { isNew: false });
  const admins = get("SELECT COUNT(*) n FROM users WHERE role = 'admin' AND active = 1 AND id != ?", id).n;
  if (existing.role === 'admin' && (d.role !== 'admin' || !d.active) && admins === 0) {
    throw new crud.ValidationError('O portal precisa de pelo menos um administrador ativo.');
  }
  if (get('SELECT id FROM users WHERE email = ? AND id != ?', d.email, id)) throw new crud.ValidationError('E-mail já utilizado.');
  run("UPDATE users SET name = ?, email = ?, role = ?, permissions = ?, active = ?, updated_at = datetime('now') WHERE id = ?",
    d.name, d.email, d.role, d.permissions, d.active, id);
  if (req.body.password) run('UPDATE users SET password_hash = ? WHERE id = ?', auth.hashPassword(req.body.password), id);
  if (!d.active || req.body.password) run('DELETE FROM sessions WHERE user_id = ? AND user_id != ?', id, req.user.id);
  auth.audit(req.user, 'update', 'users', id, `Editou usuário ${d.name}`);
  return ok(res, publicUser(get('SELECT * FROM users WHERE id = ?', id)));
});

router.delete('/users/:id', auth.requirePerm('users', 'delete'), (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) throw new crud.ValidationError('Você não pode excluir o próprio usuário.');
  const u = get('SELECT * FROM users WHERE id = ?', id);
  if (!u) return res.status(404).json({ success: false, error: 'Usuário não encontrado.' });
  if (u.role === 'admin' && get("SELECT COUNT(*) n FROM users WHERE role = 'admin' AND active = 1").n <= 1) {
    throw new crud.ValidationError('O portal precisa de pelo menos um administrador ativo.');
  }
  run('DELETE FROM users WHERE id = ?', id);
  auth.audit(req.user, 'delete', 'users', id, `Excluiu usuário ${u.name}`);
  return ok(res, true);
});

// ---- Audit log & backup -------------------------------------------------

router.get('/audit', auth.requirePerm('audit', 'view'), (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = 50;
  const where = req.query.entity ? 'WHERE entity = ?' : '';
  const args = req.query.entity ? [String(req.query.entity)] : [];
  const total = get(`SELECT COUNT(*) n FROM audit_log ${where}`, ...args).n;
  ok(res, all(`SELECT * FROM audit_log ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, ...args, limit, (page - 1) * limit),
    { total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

const BACKUP_DIR = path.join(DATA_DIR, '..', 'backups');

function makeBackup() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const file = path.join(BACKUP_DIR, `portal-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.db`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  // keep the 14 most recent backups
  fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith('.db')).sort().slice(0, -14).forEach((f) => fs.unlinkSync(path.join(BACKUP_DIR, f)));
  return file;
}

router.get('/backups', auth.requirePerm('settings', 'view'), (_req, res) => {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  ok(res, fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith('.db')).sort().reverse()
    .map((f) => ({ name: f, size: fs.statSync(path.join(BACKUP_DIR, f)).size })));
});

router.post('/backups', auth.requirePerm('settings', 'edit'), (req, res) => {
  const file = makeBackup();
  auth.audit(req.user, 'backup', 'settings', null, 'Gerou backup do banco de dados');
  ok(res, { name: path.basename(file) });
});

router.get('/backups/:name', auth.requirePerm('settings', 'edit'), (req, res) => {
  const name = path.basename(req.params.name);
  const file = path.join(BACKUP_DIR, name);
  if (!/^portal-[\w-]+\.db$/.test(name) || !fs.existsSync(file)) return res.status(404).end();
  auth.audit(req.user, 'download', 'settings', null, `Baixou backup ${name}`);
  return res.download(file);
});

module.exports = { router, makeBackup };
