'use strict';
const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const { get, all } = require('./db');
const auth = require('./auth');
const settings = require('./settings');
const crud = require('./crud');
const storage = require('./storage');
const { seedIfEmpty } = require('./seed');
const sine = require('./sine');
const evg = require('./evg');
const publicRoutes = require('./routes/public');
const adminRoutes = require('./routes/admin');
const { router: adminExtra, makeBackup } = require('./routes/admin-extra');

const PORT = Number(process.env.PORT || 3000);
const ROOT = path.join(__dirname, '..', 'public');
const app = express();

app.set('trust proxy', process.env.TRUST_PROXY === '1' ? 1 : false);
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'SAMEORIGIN',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self)',
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob: https:",
      "frame-src https://www.youtube-nocookie.com https://www.google.com https://www.instagram.com",
      `media-src 'self' ${storage.publicOrigin()}`.trim(),
      "connect-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
    ].join('; '),
  });
  next();
});

app.use(express.json({ limit: '2mb' }));
app.use(auth.parseCookies);
app.use(auth.loadUser);

// Static files
const staticOpts = (maxAge) => ({ maxAge, index: false, setHeaders: (res, file) => {
  if (file.endsWith('.svg')) res.set('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:");
} });
app.use('/uploads', express.static(path.join(ROOT, 'uploads'), staticOpts('30d')));
app.use('/assets', express.static(path.join(ROOT, 'assets'), staticOpts(0)));
app.use('/vendor/leaflet', express.static(path.join(__dirname, '..', 'node_modules', 'leaflet', 'dist'), staticOpts('30d')));
app.get('/manifest.webmanifest', (_req, res) => {
  const s = settings.read();
  res.type('application/manifest+json').send(JSON.stringify({
    name: s.identity.portalName, short_name: s.identity.councilorName, start_url: '/', display: 'standalone',
    background_color: s.theme.primary, theme_color: s.theme.primary, lang: 'pt-BR',
    icons: [{ src: '/assets/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
  }));
});
app.get('/sw.js', (_req, res) => res.sendFile(path.join(ROOT, 'sw.js'), { headers: { 'Cache-Control': 'no-cache' } }));

// APIs
app.use('/api/admin', auth.csrfGuard, adminRoutes, adminExtra);
app.use('/api', auth.csrfGuard, publicRoutes);
app.use('/api', (_req, res) => res.status(404).json({ success: false, error: 'Rota não encontrada.' }));

// SEO helpers
app.get('/robots.txt', (req, res) => res.type('text/plain').send(`User-agent: *\nDisallow: /admin\nDisallow: /api/\nSitemap: ${req.protocol}://${req.get('host')}/sitemap.xml\n`));
app.get('/sitemap.xml', (req, res) => {
  const base = `${req.protocol}://${req.get('host')}`;
  const staticPaths = ['/', '/quem-sou', '/mandato', '/noticias', '/servicos', '/denuncias', '/empregos', '/cursos', '/comercio', '/mapa', '/redes', '/fale-comigo', '/privacidade'];
  const news = all("SELECT slug, updated_at FROM news WHERE status = 'published' AND publish_at <= ?", crud.localNow());
  const mandate = all("SELECT slug, updated_at FROM mandate WHERE status = 'published'");
  const pages = all("SELECT slug, updated_at FROM pages WHERE status = 'published' AND visibility = 'public'");
  const urls = [
    ...staticPaths.map((p) => `<url><loc>${base}${p}</loc></url>`),
    ...news.map((n) => `<url><loc>${base}/noticias/${n.slug}</loc><lastmod>${n.updated_at.slice(0, 10)}</lastmod></url>`),
    ...mandate.map((n) => `<url><loc>${base}/mandato/${n.slug}</loc><lastmod>${n.updated_at.slice(0, 10)}</lastmod></url>`),
    ...pages.map((n) => `<url><loc>${base}/pagina/${n.slug}</loc><lastmod>${n.updated_at.slice(0, 10)}</lastmod></url>`),
  ];
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`);
});

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const SECTION_TITLES = {
  'quem-sou': 'Quem sou', mandato: 'Mandato e fiscalização', noticias: 'Notícias', servicos: 'Serviços',
  denuncias: 'Denúncias e solicitações', acompanhar: 'Acompanhar protocolo', empregos: 'Vagas de emprego', cursos: 'Cursos e profissionalização',
  comercio: 'Comércio local', mapa: 'Mapa da cidade', redes: 'Redes sociais', 'fale-comigo': 'Fale comigo',
  privacidade: 'Política de privacidade', busca: 'Busca', documentos: 'Documentos', galeria: 'Galeria',
};

function seoFor(reqPath, s) {
  const base = { title: s.seo.title, description: s.seo.description, image: s.seo.ogImage, type: 'website' };
  const [, section, slug] = reqPath.split('/');
  const now = crud.localNow();
  if (section === 'noticias' && slug) {
    const n = get("SELECT title, summary, cover FROM news WHERE slug = ? AND status = 'published' AND publish_at <= ?", slug, now);
    if (n) return { title: `${n.title} — ${s.identity.councilorName}`, description: n.summary || base.description, image: n.cover || base.image, type: 'article' };
  }
  if (section === 'mandato' && slug) {
    const m = get("SELECT title, description, images FROM mandate WHERE slug = ? AND status = 'published'", slug);
    if (m) return { ...base, title: `${m.title} — Mandato`, description: m.description || base.description };
  }
  if (section === 'pagina' && slug) {
    const p = get("SELECT title, intro, cover FROM pages WHERE slug = ? AND status = 'published' AND visibility = 'public'", slug);
    if (p) return { title: `${p.title} — ${s.identity.councilorName}`, description: p.intro || base.description, image: p.cover || base.image, type: 'website' };
  }
  if (SECTION_TITLES[section]) return { ...base, title: `${SECTION_TITLES[section]} — ${s.identity.councilorName}` };
  return base;
}

const indexTemplate = () => fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
let cachedIndex = null;

function renderIndex(req) {
  if (!cachedIndex || process.env.NODE_ENV !== 'production') cachedIndex = indexTemplate();
  const s = settings.read();
  const seo = seoFor(req.path, s);
  const abs = (u) => (u && u.startsWith('/') ? `${req.protocol}://${req.get('host')}${u}` : u);
  const url = `${req.protocol}://${req.get('host')}${req.path}`;
  const t = s.theme;
  const head = [
    `<title>${esc(seo.title)}</title>`,
    `<meta name="description" content="${esc(seo.description)}">`,
    `<meta name="keywords" content="${esc(s.seo.keywords)}">`,
    `<link rel="canonical" href="${esc(url)}">`,
    `<meta property="og:type" content="${seo.type}">`,
    `<meta property="og:title" content="${esc(seo.title)}">`,
    `<meta property="og:description" content="${esc(seo.description)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    seo.image ? `<meta property="og:image" content="${esc(abs(seo.image))}">` : '',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="theme-color" content="${esc(t.primary)}">`,
    `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${encodeURIComponent(t.font).replace(/%20/g, '+')}:wght@400;500;600;700;800&display=swap">`,
    `<style>:root{--navy:${t.primary};--navy-2:${t.secondary};--yellow:${t.accent};--white:${t.text};--muted:${t.muted};--radius:${t.radius / 16}rem;--font:'${esc(t.font)}',system-ui,sans-serif}</style>`,
    `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Person', name: s.identity.councilorName, jobTitle: s.identity.role, image: abs(s.identity.photo), address: { '@type': 'PostalAddress', addressLocality: s.identity.city, addressRegion: s.identity.state, addressCountry: 'BR' } }).replace(/</g, '\\u003c')}</script>`,
  ].join('\n  ');
  return cachedIndex.replace('<!--SEO-->', head);
}

app.get('/admin', (_req, res) => res.sendFile(path.join(ROOT, 'admin', 'index.html')));
app.use('/admin', express.static(path.join(ROOT, 'admin'), staticOpts(0)));
app.get('*', (req, res) => {
  if (path.extname(req.path)) return res.status(404).send('Não encontrado');
  res.set('Cache-Control', 'no-cache');
  return res.send(renderIndex(req));
});

// Errors: user-friendly messages, details only in the server log.
app.use((err, req, res, _next) => {
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
  if (status >= 500) process.stderr.write(`[erro] ${req.method} ${req.path}: ${err.stack || err}\n`);
  const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Arquivo muito grande.'
    : err.code === 'LIMIT_FILE_COUNT' ? 'Muitos arquivos de uma vez.'
      : String(err.message || '').includes('UNIQUE') ? 'Já existe um registro com estes dados (ex.: URL amigável repetida).'
        : status < 500 ? err.message : 'Ocorreu um erro inesperado. Tente novamente.';
  res.status(status).json({ success: false, error: msg, field: err.field });
});

function startJobs() {
  const HOUR = 3600 * 1000;
  setInterval(() => auth.cleanupExpired(), HOUR).unref();
  const daily = () => {
    try {
      makeBackup();
      require('./db').run("UPDATE jobs SET status = 'expired' WHERE status = 'published' AND deadline IS NOT NULL AND deadline != '' AND deadline < ?", crud.localNow().slice(0, 10));
    } catch (e) { process.stderr.write(`[backup] ${e.message}\n`); }
  };
  setTimeout(daily, 10 * 1000).unref();
  setInterval(daily, 24 * HOUR).unref();
}

if (require.main === module) {
  seedIfEmpty();
  sine.seedSources();
  startJobs();
  if (process.env.SINE_SYNC !== '0') sine.startScheduler();
  evg.seedSources();
  if (process.env.COURSES_SYNC !== '0') evg.startScheduler();
  app.listen(PORT, () => process.stdout.write(`\nPortal no ar: http://localhost:${PORT}  ·  Painel: http://localhost:${PORT}/admin\n`));
}

module.exports = app;
