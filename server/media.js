'use strict';
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const multer = require('multer');
const { run, get, DATA_DIR } = require('./db');
const storage = require('./storage');

let sharp = null;
try { sharp = require('sharp'); } catch { sharp = null; } // optional: images are kept as-is without it

const PUBLIC_UPLOADS = path.join(__dirname, '..', 'public', 'uploads');
const PRIVATE_UPLOADS = path.join(DATA_DIR, 'ticket-files');
fs.mkdirSync(PUBLIC_UPLOADS, { recursive: true });
fs.mkdirSync(PRIVATE_UPLOADS, { recursive: true });

const MB = 1024 * 1024;
const IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const DOC_MIME = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.oasis.opendocument.text',
]);
const VIDEO_MIME = new Set(['video/mp4', 'video/webm']);
const EXT = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/svg+xml': '.svg',
  'application/pdf': '.pdf', 'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.oasis.opendocument.text': '.odt', 'video/mp4': '.mp4', 'video/webm': '.webm',
};

const MAX_IMAGE_WIDTH = 1920;
const MOBILE_WIDTH = 720;

/** Admin uploads (memory, then processed). SVG only for users with customize permission. */
function adminUploader(allowSvg) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 60 * MB, files: 20 },
    fileFilter: (_req, file, cb) => {
      const ok = IMAGE_MIME.has(file.mimetype) || DOC_MIME.has(file.mimetype) || VIDEO_MIME.has(file.mimetype)
        || (allowSvg && file.mimetype === 'image/svg+xml');
      cb(ok ? null : Object.assign(new Error(`Tipo de arquivo não permitido: ${file.originalname}`), { status: 400 }), ok);
    },
  });
}

/** Citizen uploads on tickets/business requests: images + PDF, small. */
const publicUploader = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * MB, files: 5, fields: 30, fieldSize: 20000 },
  fileFilter: (_req, file, cb) => {
    const ok = IMAGE_MIME.has(file.mimetype) || file.mimetype === 'application/pdf';
    cb(ok ? null : Object.assign(new Error('Envie apenas imagens (JPG, PNG, WEBP) ou PDF.'), { status: 400 }), ok);
  },
});

function monthDir(base) {
  const d = new Date();
  const rel = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  fs.mkdirSync(path.join(base, rel), { recursive: true });
  return rel;
}

const randomName = () => crypto.randomBytes(9).toString('base64url');

/** Validate magic bytes so a renamed file cannot sneak in. */
function sniff(buf, mime) {
  const hex = buf.subarray(0, 12).toString('hex');
  if (mime === 'image/jpeg') return hex.startsWith('ffd8ff');
  if (mime === 'image/png') return hex.startsWith('89504e47');
  if (mime === 'image/gif') return hex.startsWith('47494638');
  if (mime === 'image/webp') return hex.startsWith('52494646') && buf.subarray(8, 12).toString() === 'WEBP';
  if (mime === 'application/pdf') return buf.subarray(0, 5).toString() === '%PDF-';
  if (mime === 'image/svg+xml') return /<svg[\s>]/i.test(buf.subarray(0, 4096).toString());
  return true;
}

/**
 * Convert an image to optimized WEBP (metadata/EXIF — including GPS — stripped) plus a
 * mobile variant, in memory. Returns { files: [{ suffix, buffer, mime }], width, height, size }.
 * Without sharp the original bytes are kept.
 */
async function processImage(buf, mime) {
  if (!sharp) return { files: [{ suffix: EXT[mime] || '.img', buffer: buf, mime }], size: buf.length };
  const img = sharp(buf, { failOn: 'error', animated: false }).rotate();
  const meta = await img.metadata();
  const main = await img.clone().resize({ width: MAX_IMAGE_WIDTH, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
  const files = [{ suffix: '.webp', buffer: main.data, mime: 'image/webp' }];
  if ((meta.width || 0) > MOBILE_WIDTH) {
    const mob = await img.clone().resize({ width: MOBILE_WIDTH }).webp({ quality: 72 }).toBuffer();
    files.push({ suffix: '-m.webp', buffer: mob, mime: 'image/webp', variant: 'mobile' });
  }
  return { files, width: main.info.width, height: main.info.height, size: main.info.size };
}

/** Private ticket attachments: always on local disk, served only to the team. */
async function savePrivate(file, name) {
  const relDir = monthDir(PRIVATE_UPLOADS);
  const isImage = IMAGE_MIME.has(file.mimetype) && file.mimetype !== 'image/gif';
  const processed = isImage ? await processImage(file.buffer, file.mimetype) : { files: [{ suffix: EXT[file.mimetype] || '', buffer: file.buffer, mime: file.mimetype }] };
  const out = {};
  processed.files.forEach((f) => {
    fs.writeFileSync(path.join(PRIVATE_UPLOADS, relDir, name + f.suffix), f.buffer);
    out[f.variant || 'main'] = { url: `/api/admin/ticket-files/${relDir}/${name}${f.suffix}`, mime: f.mime };
  });
  return { out, processed };
}

/** Public files: Cloudflare R2 when configured, local /uploads otherwise (see storage.js). */
async function savePublic(file, name) {
  const d = new Date();
  const relDir = `uploads/${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  const isImage = IMAGE_MIME.has(file.mimetype) && file.mimetype !== 'image/gif';
  const processed = isImage ? await processImage(file.buffer, file.mimetype) : { files: [{ suffix: EXT[file.mimetype] || '', buffer: file.buffer, mime: file.mimetype }] };
  const out = {};
  for (const f of processed.files) {
    out[f.variant || 'main'] = { url: await storage.put(`${relDir}/${name}${f.suffix}`, f.buffer, f.mime), mime: f.mime };
  }
  return { out, processed };
}

async function saveFile(file, { privateStore = false } = {}) {
  if (!sniff(file.buffer, file.mimetype)) throw Object.assign(new Error(`Arquivo corrompido ou inválido: ${file.originalname}`), { status: 400 });
  const name = randomName();
  const { out, processed } = privateStore ? await savePrivate(file, name) : await savePublic(file, name);
  const { main, ...variantFiles } = out;
  return {
    url: main.url,
    variants: Object.fromEntries(Object.entries(variantFiles).map(([k, v]) => [k, v.url])),
    width: processed.width || null, height: processed.height || null,
    size: processed.size || file.size, mime: main.mime,
    original: path.basename(file.originalname).slice(0, 200),
  };
}

async function registerMedia(file, folder, user) {
  const saved = await saveFile(file);
  const res = run(`INSERT INTO media (filename, original_name, url, mime, size, width, height, variants, folder, created_by)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  path.basename(saved.url), saved.original, saved.url, saved.mime, saved.size, saved.width, saved.height,
  saved.variants, String(folder || 'Geral').slice(0, 60), user ? user.id : null);
  return get('SELECT * FROM media WHERE id = ?', Number(res.lastInsertRowid));
}

/** Resolve a stored URL to its disk path, refusing anything outside the upload roots. */
function diskPath(url) {
  let base; let rel;
  if (url.startsWith('/uploads/')) { base = PUBLIC_UPLOADS; rel = url.slice('/uploads/'.length); }
  else if (url.startsWith('/api/admin/ticket-files/')) { base = PRIVATE_UPLOADS; rel = url.slice('/api/admin/ticket-files/'.length); }
  else return null;
  const full = path.resolve(base, rel);
  return full.startsWith(path.resolve(base) + path.sep) ? full : null;
}

async function deleteFiles(row) {
  const urls = [row.url, ...Object.values(row.variants ? JSON.parse(row.variants) : {})];
  for (const u of urls) {
    const p = diskPath(u);
    if (p && u.startsWith('/api/admin/ticket-files/')) { if (fs.existsSync(p)) fs.unlinkSync(p); } else await storage.remove(u);
  }
}

/** Replace the binary of an existing media item while keeping its URL (so every reference updates). */
async function replaceMedia(row, file) {
  const key = storage.keyFromUrl(row.url);
  if (!IMAGE_MIME.has(file.mimetype) || !sharp || !row.url.endsWith('.webp') || !key) {
    throw Object.assign(new Error('Substituição disponível apenas para imagens.'), { status: 400 });
  }
  if (!sniff(file.buffer, file.mimetype)) throw Object.assign(new Error('Imagem inválida.'), { status: 400 });
  const base = key.replace(/\.webp$/, '');
  const processed = await processImage(file.buffer, file.mimetype);
  const variants = {};
  for (const f of processed.files) {
    const url = await storage.put(`${base}${f.suffix}`, f.buffer, f.mime);
    if (f.variant) variants[f.variant] = url;
  }
  run('UPDATE media SET size = ?, width = ?, height = ?, variants = ?, original_name = ? WHERE id = ?',
    processed.size, processed.width, processed.height, variants, path.basename(file.originalname).slice(0, 200), row.id);
  return get('SELECT * FROM media WHERE id = ?', row.id);
}

module.exports = {
  adminUploader, publicUploader, saveFile, registerMedia, deleteFiles, replaceMedia, diskPath,
  PUBLIC_UPLOADS, PRIVATE_UPLOADS, hasSharp: () => !!sharp,
};
