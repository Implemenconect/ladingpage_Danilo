'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { MODULES } = require('./schema');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'portal.db');

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

const SQL_TYPE = { number: 'REAL', bool: 'INTEGER', user: 'INTEGER' };
const JSON_TYPES = new Set(['tags', 'images', 'files', 'blocks']);

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'editor',
  permissions TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  last_login TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  draft TEXT NOT NULL,
  published TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  published_at TEXT
);
CREATE TABLE IF NOT EXISTS media (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  filename TEXT NOT NULL,
  original_name TEXT,
  url TEXT NOT NULL,
  mime TEXT,
  size INTEGER,
  width INTEGER,
  height INTEGER,
  variants TEXT,
  folder TEXT NOT NULL DEFAULT 'Geral',
  alt TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  user_name TEXT,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id INTEGER,
  summary TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  snapshot TEXT NOT NULL,
  user_id INTEGER,
  user_name TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_revisions ON revisions(entity, entity_id);
CREATE TABLE IF NOT EXISTS ticket_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id INTEGER NOT NULL,
  user_id INTEGER,
  user_name TEXT,
  note TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS ticket_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id INTEGER NOT NULL,
  user_name TEXT,
  change TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  link TEXT,
  read INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

/** Create module tables from schema and add any missing column (light migration). */
function syncModuleTables() {
  for (const mod of MODULES) {
    const cols = mod.fields.map((f) => `"${f.name}" ${SQL_TYPE[f.type] || 'TEXT'}`);
    db.exec(`CREATE TABLE IF NOT EXISTS ${mod.table} (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ${cols.join(',\n      ')},
      sort INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      views INTEGER NOT NULL DEFAULT 0,
      secret TEXT,
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`);
    const existing = new Set(db.prepare(`PRAGMA table_info(${mod.table})`).all().map((c) => c.name));
    for (const f of mod.fields) {
      if (!existing.has(f.name)) db.exec(`ALTER TABLE ${mod.table} ADD COLUMN "${f.name}" ${SQL_TYPE[f.type] || 'TEXT'}`);
    }
    if (mod.fields.some((f) => f.type === 'slug')) {
      db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_${mod.table}_slug ON ${mod.table}(slug) WHERE slug IS NOT NULL`);
    }
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_tickets_protocol ON tickets(protocol)');
}
syncModuleTables();

/** node:sqlite only binds null/number/string/bigint/buffer. */
function bindable(v) {
  if (v === undefined || v === null) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'object' && !Buffer.isBuffer(v)) return JSON.stringify(v);
  return v;
}

const all = (sql, ...p) => db.prepare(sql).all(...p.map(bindable));
const get = (sql, ...p) => db.prepare(sql).get(...p.map(bindable));
const run = (sql, ...p) => db.prepare(sql).run(...p.map(bindable));

function tx(fn) {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** Parse JSON-typed columns of a row according to module schema. */
function hydrate(mod, row) {
  if (!row) return row;
  const out = { ...row };
  for (const f of mod.fields) {
    if (JSON_TYPES.has(f.type)) {
      try { out[f.name] = row[f.name] ? JSON.parse(row[f.name]) : []; } catch { out[f.name] = []; }
    } else if (f.type === 'bool') {
      out[f.name] = !!row[f.name];
    }
  }
  delete out.secret;
  return out;
}

module.exports = { db, all, get, run, tx, hydrate, bindable, DB_PATH, DATA_DIR, JSON_TYPES };
