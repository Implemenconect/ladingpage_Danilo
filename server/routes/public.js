'use strict';
const express = require('express');
const crypto = require('node:crypto');
const { all, get, run, hydrate } = require('../db');
const { moduleByKey, TICKET_TYPES } = require('../schema');
const crud = require('../crud');
const settings = require('../settings');
const { can, rateLimit, sha256 } = require('../auth');
const { publicUploader, saveFile } = require('../media');

const router = express.Router();
const M = (k) => moduleByKey(k);
const today = () => crud.localNow().slice(0, 10);

const PUB = {
  news: () => ({ where: ["status = 'published'", 'publish_at <= ?'], params: [crud.localNow()] }),
  mandate: () => ({ where: ["status = 'published'"], params: [] }),
  jobs: () => ({ where: ["status = 'published'", "(deadline IS NULL OR deadline = '' OR deadline >= ?)"], params: [today()] }),
  courses: () => ({ where: ["status = 'published'"], params: [] }),
  businesses: () => ({ where: ["status = 'approved'"], params: [] }),
  places: () => ({ where: ["status = 'published'"], params: [] }),
  gallery: () => ({ where: ["status = 'published'"], params: [] }),
  documents: () => ({ where: ["status = 'published'"], params: [] }),
  social: () => ({ where: ["status = 'published'"], params: [] }),
};

function pubList(key, opts = {}) {
  const base = PUB[key]();
  return crud.list(M(key), { ...opts, where: [...base.where, ...(opts.where || [])], params: [...base.params, ...(opts.params || [])] });
}

function pubOne(key, slug) {
  const base = PUB[key]();
  const row = get(`SELECT * FROM ${M(key).table} WHERE slug = ? AND ${base.where.join(' AND ')}`, slug, ...base.params);
  return row ? hydrate(M(key), row) : null;
}

/** Strip internal-only fields before sending businesses to the public. */
const publicBusiness = (b) => { const { owner_contact: _o, created_by: _c, ...rest } = b; return rest; };

const isPreview = (req) => req.query.preview === '1' && can(req.user, 'customize', 'view');
const ok = (res, data, meta) => res.json({ success: true, data, ...(meta ? { meta } : {}) });

router.get('/site', (req, res) => {
  const preview = isPreview(req);
  ok(res, {
    preview,
    settings: settings.read(preview ? 'draft' : 'published'),
    menu: all('SELECT label, url, highlight FROM menu_items WHERE active = 1 ORDER BY sort, id'),
    shortcuts: all('SELECT title, subtitle, icon, url FROM shortcuts WHERE active = 1 ORDER BY sort, id'),
    links: all('SELECT title, url, grp FROM links WHERE active = 1 ORDER BY sort, id'),
    ticketTypes: TICKET_TYPES,
  });
});

router.get('/home', (_req, res) => {
  ok(res, {
    news: pubList('news', { limit: 7, orderBy: 'featured DESC, publish_at DESC' }).items,
    spotlight: pubList('mandate', { limit: 1, where: ['featured = 1'], orderBy: 'date DESC, id DESC' }).items[0] || null,
    jobs: pubList('jobs', { limit: 4 }),
    courses: pubList('courses', { limit: 3, orderBy: `COALESCE(featured, 0) DESC, ${M('courses').orderBy}` }),
    businesses: pubList('businesses', { limit: 8, orderBy: 'RANDOM()' }).items.map(publicBusiness),
    social: pubList('social', { limit: 6 }).items,
    places: pubList('places', { limit: 100 }).items,
    aboutGallery: pubList('gallery', { limit: 8, where: ["album = 'Quem sou'"] }).items,
  });
});

const listRoute = (key, filterKeys = [], mapFn = (x) => x) => (req, res) => {
  const filters = Object.fromEntries(filterKeys.map((k) => [k, req.query[k]]));
  const r = pubList(key, { q: crud.plain(req.query.q, 80), page: req.query.page, limit: req.query.limit || 12, filters });
  ok(res, r.items.map(mapFn), { total: r.total, page: r.page, pages: r.pages });
};

const distinct = (key, col) => {
  const base = PUB[key]();
  return all(`SELECT ${col} AS v, COUNT(*) AS n FROM ${M(key).table}
              WHERE ${base.where.join(' AND ')} AND ${col} IS NOT NULL AND ${col} != ''
              GROUP BY ${col} ORDER BY n DESC`, ...base.params);
};

router.get('/news', listRoute('news', ['category']));
router.get('/news-categories', (_req, res) => ok(res, distinct('news', 'category')));
router.get('/news/:slug', (req, res) => {
  const item = pubOne('news', req.params.slug);
  if (!item) return res.status(404).json({ success: false, error: 'Notícia não encontrada.' });
  run('UPDATE news SET views = views + 1 WHERE id = ?', item.id);
  const related = pubList('news', { limit: 3, where: ['id != ?', 'category = ?'], params: [item.id, item.category || ''] }).items;
  const fill = related.length < 3
    ? pubList('news', { limit: 3 - related.length, where: ['id != ?', 'category IS NOT ?'], params: [item.id, item.category || ''] }).items
    : [];
  return ok(res, { item, related: [...related, ...fill] });
});

router.get('/mandate', listRoute('mandate', ['type', 'progress']));
router.get('/mandate/:slug', (req, res) => {
  const item = pubOne('mandate', req.params.slug);
  if (!item) return res.status(404).json({ success: false, error: 'Publicação não encontrada.' });
  return ok(res, { item });
});

router.get('/jobs', listRoute('jobs', ['kind', 'company', 'category', 'location', 'source', 'pcd']));
router.get('/jobs-filters', (_req, res) => ok(res, {
  companies: distinct('jobs', 'company'), categories: distinct('jobs', 'category'), cities: distinct('jobs', 'location'),
  sine: all("SELECT city, url, last_sync, last_status FROM job_sources WHERE active = 1 ORDER BY city"),
}));
router.get('/courses', listRoute('courses', ['modality', 'is_free', 'category', 'source']));
router.get('/course-filters', (_req, res) => ok(res, {
  categories: distinct('courses', 'category'),
  evg: get("SELECT MAX(last_sync) AS last_sync, SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END) AS themes FROM course_sources"),
}));
router.get('/businesses', listRoute('businesses', ['category'], publicBusiness));
router.get('/business-categories', (_req, res) => ok(res, distinct('businesses', 'category')));
router.get('/places', (_req, res) => ok(res, pubList('places', { limit: 100 }).items));
router.get('/gallery', listRoute('gallery', ['album']));
router.get('/documents', listRoute('documents', ['category']));
router.get('/social', (_req, res) => ok(res, pubList('social', { limit: 24 }).items));

router.get('/pages/:slug', (req, res) => {
  const row = get('SELECT * FROM pages WHERE slug = ?', req.params.slug);
  const page = row && hydrate(M('pages'), row);
  const staff = !!req.user;
  if (!page || (page.status !== 'published' && !staff) || (page.visibility === 'private' && !staff)) {
    return res.status(404).json({ success: false, error: 'Página não encontrada.' });
  }
  return ok(res, page);
});

router.get('/search', (req, res) => {
  const q = crud.plain(req.query.q, 80);
  if (q.length < 2) return ok(res, []);
  const take = (key, type, label, url, sub) => pubList(key, { q, limit: 6 }).items
    .map((x) => ({ type, title: label(x), url: url(x), sub: sub(x) }));
  const pages = all(`SELECT title, slug, intro FROM pages WHERE status = 'published' AND visibility = 'public'
                     AND (title LIKE ? OR intro LIKE ?) LIMIT 5`, `%${q}%`, `%${q}%`)
    .map((p) => ({ type: 'Página', title: p.title, url: `/pagina/${p.slug}`, sub: p.intro }));
  ok(res, [
    ...take('news', 'Notícia', (x) => x.title, (x) => `/noticias/${x.slug}`, (x) => x.summary),
    ...take('mandate', 'Mandato', (x) => x.title, (x) => `/mandato/${x.slug}`, (x) => x.description),
    ...take('jobs', 'Vaga', (x) => `${x.title} — ${x.company}`, () => '/empregos', (x) => x.location),
    ...take('courses', 'Curso', (x) => x.name, () => '/cursos', (x) => x.institution),
    ...take('businesses', 'Comércio', (x) => x.name, () => '/comercio', (x) => x.category),
    ...pages,
  ]);
});

// ---- Citizen submissions -------------------------------------------------

const submitLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 8 });
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randomCode = (n) => Array.from(crypto.randomBytes(n), (b) => ALPHABET[b % ALPHABET.length]).join('');

function newProtocol() {
  for (;;) {
    const p = `${new Date().getFullYear()}-${randomCode(6)}`;
    if (!get('SELECT id FROM tickets WHERE protocol = ?', p)) return p;
  }
}

const notify = (kind, title, link) => run('INSERT INTO notifications (kind, title, link) VALUES (?, ?, ?)', kind, title, link);

function validateTicket(b, anonymous) {
  if (!TICKET_TYPES.some((t) => t.value === b.type)) throw new crud.ValidationError('Escolha uma categoria.');
  const description = crud.plain(b.description, 4000);
  if (description.length < 15) throw new crud.ValidationError('Descreva a situação com pelo menos 15 caracteres.');
  if (!anonymous && b.consent !== '1') throw new crud.ValidationError('É preciso concordar com o uso dos dados para retorno.');
  if (!anonymous && !crud.plain(b.contact, 120)) throw new crud.ValidationError('Informe um telefone ou e-mail para retorno.');
  return description;
}

router.post('/tickets', submitLimiter, publicUploader.array('attachments', 5), async (req, res, next) => {
  try {
    const b = req.body;
    if (b.website) return res.status(400).json({ success: false, error: 'Envio bloqueado.' }); // honeypot
    const anonymous = b.anonymous === '1';
    const description = validateTicket(b, anonymous);
    // Anonymous mode: identity fields are never stored (even if sent), IP is never stored,
    // and image metadata (EXIF/GPS) is stripped during processing.
    const attachments = [];
    for (const f of req.files || []) {
      const saved = await saveFile(f, { privateStore: true });
      attachments.push({ url: saved.url, name: anonymous ? `anexo-${attachments.length + 1}` : saved.original });
    }
    const protocol = newProtocol();
    const code = randomCode(6);
    const row = crud.create(M('tickets'), {
      protocol, type: b.type, anonymous: anonymous ? 1 : 0,
      name: anonymous ? '' : crud.plain(b.name, 120),
      contact: anonymous ? '' : crud.plain(b.contact, 120),
      description, neighborhood: crud.plain(b.neighborhood, 120), location: crud.plain(b.location, 300),
      attachments, status: 'recebida', priority: 'media',
    }, null, { system: true, columns: { secret: sha256(code) } });
    run('INSERT INTO ticket_history (ticket_id, user_name, change) VALUES (?, ?, ?)', row.id, 'Portal', 'Solicitação registrada');
    const label = TICKET_TYPES.find((t) => t.value === b.type).label;
    notify('ticket', `Nova ${anonymous ? 'denúncia anônima' : 'solicitação'}: ${label}`, `#/m/tickets/${row.id}`);
    return res.status(201).json({ success: true, data: { protocol, code } });
  } catch (err) { return next(err); }
});

router.get('/tickets/track', rateLimit({ windowMs: 10 * 60 * 1000, max: 30 }), (req, res) => {
  const protocol = crud.plain(req.query.protocol, 20).toUpperCase();
  const code = crud.plain(req.query.code, 12).toUpperCase();
  const t = get(`SELECT id, protocol, type, status, neighborhood, public_reply, created_at, updated_at, secret
                 FROM tickets WHERE protocol = ?`, protocol);
  if (!t || !code || t.secret !== sha256(code)) {
    return res.status(404).json({ success: false, error: 'Protocolo ou código de acompanhamento não conferem.' });
  }
  // Only citizen-safe events (registration + status changes); internal notes/assignments stay private.
  const history = all(`SELECT change, at FROM ticket_history
                       WHERE ticket_id = ? AND (change LIKE 'Status%' OR user_name = 'Portal') ORDER BY id`, t.id);
  const { secret: _s, id: _id, ...data } = t;
  return ok(res, { ...data, history });
});

router.post('/businesses/request', submitLimiter, publicUploader.single('logo'), async (req, res, next) => {
  try {
    const b = req.body;
    if (b.website_hp) return res.status(400).json({ success: false, error: 'Envio bloqueado.' });
    if (b.consent !== '1') throw new crud.ValidationError('É preciso autorizar a publicação dos dados do estabelecimento.');
    let logo = '';
    if (req.file) {
      if (req.file.mimetype === 'application/pdf') throw new crud.ValidationError('O logotipo deve ser uma imagem.');
      logo = (await saveFile(req.file)).url;
    }
    const row = crud.create(M('businesses'), {
      name: b.name, category: b.category, description: b.description, phone: b.phone, whatsapp: b.whatsapp,
      address: b.address, hours: b.hours, instagram: b.instagram, facebook: b.facebook, website: b.site,
      owner_contact: crud.plain(`${b.owner_name || ''} · ${b.owner_contact || ''}`, 200), logo, status: 'pending',
    }, null, { system: true });
    notify('business', `Novo comércio aguardando aprovação: ${row.name}`, `#/m/businesses/${row.id}`);
    return res.status(201).json({ success: true, data: { id: row.id } });
  } catch (err) { return next(err); }
});

module.exports = router;
