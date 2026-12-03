'use strict';
const sanitizeHtml = require('sanitize-html');
const { all, get, run, tx, hydrate, JSON_TYPES } = require('./db');
const { can, audit } = require('./auth');

class ValidationError extends Error {
  constructor(message, field) { super(message); this.status = 400; this.field = field; }
}

const RICH_OPTIONS = {
  allowedTags: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'a', 'img', 'figure', 'figcaption', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
  allowedAttributes: { a: ['href', 'target', 'rel'], img: ['src', 'alt', 'width', 'height', 'loading'] },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowedSchemesAppliedToAttributes: ['href', 'src'],
  allowProtocolRelative: false,
  transformTags: {
    a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer' }, true),
    img: sanitizeHtml.simpleTransform('img', { loading: 'lazy' }, true),
  },
};
const sanitizeRich = (html) => sanitizeHtml(String(html || ''), RICH_OPTIONS);
const plain = (v, max = 5000) => sanitizeHtml(String(v ?? ''), { allowedTags: [], allowedAttributes: {} })
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .trim().slice(0, max);

function safeUrl(v, { allowRelative = true } = {}) {
  const s = String(v || '').trim();
  if (!s) return '';
  if (allowRelative && /^\/(?!\/)/.test(s)) return s.slice(0, 1000);
  if (/^#[\w-]*$/.test(s)) return s;
  if (/^(mailto:|tel:)/i.test(s)) return s.slice(0, 300);
  try {
    const u = new URL(s);
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
  } catch { /* fall through */ }
  throw new ValidationError(`Endereço inválido: ${s.slice(0, 60)}`);
}

function slugify(text) {
  return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90) || 'item';
}

function uniqueSlug(mod, base, excludeId) {
  let slug = slugify(base);
  let i = 2;
  while (get(`SELECT id FROM ${mod.table} WHERE slug = ? AND id != ?`, slug, excludeId || 0)) {
    slug = `${slugify(base)}-${i++}`;
  }
  return slug;
}

const fileList = (arr) => (Array.isArray(arr) ? arr : []).slice(0, 30).map((f) => ({
  url: safeUrl(typeof f === 'string' ? f : f.url),
  name: plain(typeof f === 'string' ? '' : f.name || '', 200),
})).filter((f) => f.url);

const BLOCK_TYPES = new Set(['text', 'image', 'video', 'cta', 'cards', 'quote']);
function sanitizeBlocks(arr) {
  return (Array.isArray(arr) ? arr : []).slice(0, 50).filter((b) => BLOCK_TYPES.has(b && b.type)).map((b) => ({
    type: b.type,
    title: plain(b.title, 200),
    body: b.type === 'text' ? sanitizeRich(b.body) : plain(b.body, 2000),
    image: b.image ? safeUrl(b.image) : '',
    url: b.url ? safeUrl(b.url) : '',
    button: plain(b.button, 80),
    items: (Array.isArray(b.items) ? b.items : []).slice(0, 12).map((it) => ({
      title: plain(it.title, 120), text: plain(it.text, 400), image: it.image ? safeUrl(it.image) : '', url: it.url ? safeUrl(it.url) : '',
    })),
  }));
}

function coerce(field, value) {
  const t = field.type;
  if (value === undefined) return undefined;
  if (value === null || value === '') {
    if (JSON_TYPES.has(t)) return [];
    if (t === 'bool') return 0;
    return null;
  }
  switch (t) {
    case 'richtext': return sanitizeRich(value);
    case 'textarea': return plain(value, field.max || 8000);
    case 'url': return safeUrl(value);
    case 'image': case 'file': return safeUrl(typeof value === 'object' ? value.url : value);
    case 'number': {
      const n = Number(String(value).replace(',', '.'));
      if (!Number.isFinite(n)) throw new ValidationError(`${field.label}: número inválido`, field.name);
      return n;
    }
    case 'bool': return value === true || value === 1 || value === '1' || value === 'true' || value === 'on' ? 1 : 0;
    case 'user': return Number.parseInt(value, 10) || null;
    case 'date':
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new ValidationError(`${field.label}: data inválida`, field.name);
      return value;
    case 'datetime':
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) throw new ValidationError(`${field.label}: data inválida`, field.name);
      return String(value).slice(0, 16);
    case 'select':
      if (!field.options.some((o) => o.value === value)) throw new ValidationError(`${field.label}: opção inválida`, field.name);
      return value;
    case 'tags': return (Array.isArray(value) ? value : String(value).split(',')).map((s) => plain(s, 40)).filter(Boolean).slice(0, 20);
    case 'images': case 'files': return fileList(value);
    case 'blocks': return sanitizeBlocks(value);
    case 'phone': return plain(value, 40).replace(/[^\d+() -]/g, '');
    default: return plain(value, field.max || 500);
  }
}

/** Build a validated record from request body. */
function normalize(mod, body, { existing = null, user = null, system = false } = {}) {
  const data = {};
  for (const f of mod.fields) {
    if (f.readonly && !system) continue;
    if (f.type === 'slug') continue;
    let v = coerce(f, body[f.name]);
    if (v === undefined) {
      if (existing) continue;
      v = f.default !== undefined ? f.default : coerce(f, null);
    }
    data[f.name] = v;
  }
  for (const f of mod.fields) {
    const v = data[f.name] !== undefined ? data[f.name] : existing && existing[f.name];
    if (f.required && (v === null || v === '' || (Array.isArray(v) && !v.length))) {
      throw new ValidationError(`Preencha o campo "${f.label}".`, f.name);
    }
  }
  if (mod.fields.some((f) => f.type === 'slug')) {
    const wanted = body.slug ? String(body.slug) : '';
    const source = data[mod.slugFrom] || (existing && existing[mod.slugFrom]);
    if (wanted || !existing || !existing.slug) data.slug = uniqueSlug(mod, wanted || source, existing && existing.id);
  }
  if (mod.key === 'news' && !data.publish_at && !(existing && existing.publish_at)) {
    data.publish_at = localNow();
  }
  // Without "publish" permission, content stays as draft / pending.
  if (user && !system && !can(user, mod.key, 'publish') && data.status) {
    const safeStatus = mod.key === 'businesses' ? 'pending' : 'draft';
    if (['published', 'approved'].includes(data.status) && !(existing && existing.status === data.status)) data.status = safeStatus;
  }
  return data;
}

function localNow() {
  const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}

function list(mod, { q, page = 1, limit = 20, filters = {}, where = [], params = [], orderBy } = {}) {
  const clauses = [...where];
  const args = [...params];
  if (q && mod.search) {
    clauses.push(`(${mod.search.map((c) => `${c} LIKE ?`).join(' OR ')})`);
    mod.search.forEach(() => args.push(`%${q}%`));
  }
  for (const [k, v] of Object.entries(filters)) {
    if (v === undefined || v === '' || !mod.fields.some((f) => f.name === k)) continue;
    clauses.push(`"${k}" = ?`);
    args.push(v);
  }
  const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const lim = Math.min(Math.max(Number.parseInt(limit, 10) || 20, 1), 100);
  const pg = Math.max(Number.parseInt(page, 10) || 1, 1);
  const total = get(`SELECT COUNT(*) AS n FROM ${mod.table} ${whereSql}`, ...args).n;
  const rows = all(`SELECT * FROM ${mod.table} ${whereSql} ORDER BY ${orderBy || mod.orderBy} LIMIT ? OFFSET ?`, ...args, lim, (pg - 1) * lim);
  return { items: rows.map((r) => hydrate(mod, r)), total, page: pg, limit: lim, pages: Math.max(1, Math.ceil(total / lim)) };
}

const findById = (mod, id) => hydrate(mod, get(`SELECT * FROM ${mod.table} WHERE id = ?`, id));

function snapshot(mod, row, user) {
  run('INSERT INTO revisions (entity, entity_id, snapshot, user_id, user_name) VALUES (?, ?, ?, ?, ?)',
    mod.key, row.id, JSON.stringify(row), user ? user.id : null, user ? user.name : 'Sistema');
}

const labelOf = (mod, row) => row[mod.fields[0].name] || row.title || row.name || `#${row.id}`;

function create(mod, body, user, extra = {}) {
  const data = { ...normalize(mod, body, { user, system: !!extra.system }), ...(extra.columns || {}) };
  if (mod.sortable) data.sort = (get(`SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM ${mod.table}`).n);
  data.created_by = user ? user.id : null;
  const cols = Object.keys(data);
  const res = run(`INSERT INTO ${mod.table} (${cols.map((c) => `"${c}"`).join(',')}) VALUES (${cols.map(() => '?').join(',')})`, ...cols.map((c) => data[c]));
  const row = findById(mod, Number(res.lastInsertRowid));
  if (user) audit(user, 'create', mod.key, row.id, `Criou ${mod.singular.toLowerCase()}: ${labelOf(mod, row)}`);
  return row;
}

function update(mod, id, body, user) {
  const existing = findById(mod, id);
  if (!existing) return null;
  const data = normalize(mod, body, { existing, user });
  return tx(() => {
    snapshot(mod, existing, user);
    data.updated_at = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const cols = Object.keys(data);
    run(`UPDATE ${mod.table} SET ${cols.map((c) => `"${c}" = ?`).join(', ')} WHERE id = ?`, ...cols.map((c) => data[c]), id);
    const row = findById(mod, id);
    audit(user, 'update', mod.key, id, `Editou ${mod.singular.toLowerCase()}: ${labelOf(mod, row)}`);
    return { row, before: existing };
  });
}

function remove(mod, id, user) {
  const existing = findById(mod, id);
  if (!existing) return false;
  tx(() => {
    snapshot(mod, existing, user);
    run(`DELETE FROM ${mod.table} WHERE id = ?`, id);
    audit(user, 'delete', mod.key, id, `Excluiu ${mod.singular.toLowerCase()}: ${labelOf(mod, existing)}`);
  });
  return true;
}

function reorder(mod, ids, user) {
  tx(() => ids.forEach((id, i) => run(`UPDATE ${mod.table} SET sort = ? WHERE id = ?`, i + 1, Number(id))));
  audit(user, 'reorder', mod.key, null, `Reorganizou ${mod.label.toLowerCase()}`);
}

module.exports = {
  ValidationError, sanitizeRich, plain, safeUrl, slugify, normalize, list, findById, create, update, remove, reorder, localNow,
};
