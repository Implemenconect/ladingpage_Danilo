'use strict';
const { get, run } = require('./db');
const { plain, safeUrl, sanitizeRich, ValidationError } = require('./crud');

/**
 * Default portal configuration. Inserted once into the `settings` table by the
 * seed; from then on everything is edited through "Personalização do Portal".
 */
const DEFAULTS = {
  identity: {
    portalName: 'Portal do Vereador Danillo Bengala',
    councilorName: 'Danillo Bengala',
    role: 'Vereador',
    slogan: 'Firme na luta, forte nas ações.',
    party: '',
    city: 'Santo Antônio da Barra',
    state: 'GO',
    logo: '/uploads/logo.svg',
    photo: '/uploads/retrato.webp',
  },
  theme: {
    primary: '#0A1733', secondary: '#0D1F47', accent: '#FFD60A', text: '#FFFFFF', muted: '#B7C4E0',
    font: 'Plus Jakarta Sans', radius: 6,
  },
  announcement: { enabled: false, text: '', url: '' },
  hero: {
    title: 'Bora para cima,',
    highlight: 'Santo Antônio da Barra',
    subtitle: 'Um portal criado para conectar a população a novas oportunidades, facilitar o acesso a vagas de emprego, oferecer cursos de qualificação profissional e manter os cidadãos informados sobre as principais notícias da cidade.',
    background: '/uploads/hero.webp',
    backgroundMobile: '/uploads/hero-mobile.webp',
    photo: '',
    showBackground: true,
    showPhoto: false,
    showMap: true,
    primaryButton: { label: 'Fale com o vereador', url: '/fale-comigo' },
    secondaryButton: { label: 'Faça uma denúncia', url: '/denuncias' },
  },
  about: {
    photo: '/uploads/retrato.webp',
    fullName: 'Danillo Bengala',
    headline: 'Vereador de Santo Antônio da Barra',
    bio: '',
    story: '',
    education: '',
    experience: '',
    trajectory: '',
    values: [],
    timeline: [],
  },
  contact: {
    phone: '', whatsapp: '', email: '', address: '', hours: '', mapsUrl: '',
    whatsappMessage: 'Olá, vereador! Vim pelo portal e gostaria de falar sobre…',
  },
  social: { instagram: '', facebook: '', youtube: '', tiktok: '', x: '', instagramFeed: '' },
  home: {
    sections: [
      { key: 'shortcuts', enabled: true, title: 'Como posso te ajudar hoje?', subtitle: 'Serviços e canais diretos com o mandato' },
      { key: 'mandate', enabled: true, title: 'Ação em destaque', subtitle: 'O trabalho do mandato na prática' },
      { key: 'news', enabled: true, title: 'Notícias da cidade', subtitle: 'O que está acontecendo em Santo Antônio da Barra' },
      { key: 'map', enabled: true, title: 'Mapa da cidade', subtitle: 'Escolas, saúde, praças, obras e serviços' },
      { key: 'jobs', enabled: true, title: 'Vagas de emprego', subtitle: 'Oportunidades abertas na região, atualizadas pelo SINE' },
      { key: 'courses', enabled: true, title: 'Cursos gratuitos', subtitle: 'Capacitação on-line com certificado' },
      { key: 'businesses', enabled: true, title: 'Compre na cidade', subtitle: 'Valorize o comércio local' },
      { key: 'social', enabled: true, title: 'Nas redes', subtitle: 'Acompanhe o dia a dia do mandato' },
      { key: 'about', enabled: true, title: 'Quem sou', subtitle: '' },
      { key: 'cta', enabled: true, title: 'Sua voz muda a cidade.', subtitle: 'Registre uma denúncia ou solicitação. Você recebe um protocolo e acompanha cada etapa.' },
    ],
  },
  map: { centerLat: -17.5553, centerLng: -50.6372, zoom: 14 },
  footer: { text: 'Mandato do vereador Danillo Bengala na Câmara Municipal de Santo Antônio da Barra – GO.', showLinks: true },
  seo: {
    title: 'Vereador Danillo Bengala — Santo Antônio da Barra (GO)',
    description: 'Portal oficial do mandato do vereador Danillo Bengala: notícias, projetos, fiscalização, denúncias, vagas de emprego, cursos e comércio local de Santo Antônio da Barra.',
    keywords: 'vereador, Santo Antônio da Barra, Goiás, câmara municipal, denúncia, vagas de emprego',
    ogImage: '/uploads/og.jpg',
    analytics: '',
  },
  privacy: {
    policy: '<h2>Política de privacidade</h2><p>Este portal coleta apenas os dados estritamente necessários para responder às suas solicitações, conforme a Lei Geral de Proteção de Dados (Lei nº 13.709/2018).</p><h3>Denúncias anônimas</h3><p>Na modalidade anônima não solicitamos nome, telefone ou e-mail e não registramos o endereço IP do envio. Evite incluir na descrição ou nos anexos informações que permitam identificar você.</p><h3>Solicitações identificadas</h3><p>Nome e contato são usados exclusivamente para retorno sobre a demanda e não são compartilhados com terceiros sem base legal.</p><h3>Seus direitos</h3><p>Você pode solicitar acesso, correção ou exclusão dos seus dados pelos canais de contato do gabinete.</p>',
    cookieNotice: 'Este portal usa apenas cookies essenciais ao funcionamento. Não usamos rastreadores de publicidade.',
  },
};

const SETTINGS_KEY = 'site';

function deepMerge(base, over) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return over === undefined ? base : over;
  const out = { ...base };
  for (const k of Object.keys(over || {})) {
    out[k] = k in base ? deepMerge(base[k], over[k]) : over[k];
  }
  return out;
}

function read(which = 'published') {
  const row = get('SELECT * FROM settings WHERE key = ?', SETTINGS_KEY);
  if (!row) return structuredClone(DEFAULTS);
  try { return deepMerge(DEFAULTS, JSON.parse(row[which === 'draft' ? 'draft' : 'published'])); } catch { return structuredClone(DEFAULTS); }
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const FONTS = ['Plus Jakarta Sans', 'Inter', 'Manrope', 'Sora', 'Montserrat', 'Nunito Sans'];

const IG_USER = /^[A-Za-z0-9._]{1,30}$/;
const IG_RESERVED = new Set(['p', 'reel', 'reels', 'explore', 'stories', 'accounts', 'tv']);

/**
 * Normalize the Instagram profile used for the automatic feed.
 * Accepts "https://instagram.com/user", "instagram.com/user/?hl=pt", "@user" or "user";
 * returns "https://www.instagram.com/user/" or '' (empty input).
 */
function instagramProfile(value) {
  const v = String(value || '').trim();
  if (!v) return '';
  const m = v.match(/^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/([^/?#]+)/i) || v.match(/^@?([^/?#\s]+)$/);
  const user = m && m[1].replace(/^@/, '');
  if (!user || !IG_USER.test(user) || IG_RESERVED.has(user.toLowerCase())) {
    throw new ValidationError('Link do perfil do Instagram inválido. Use, por exemplo, https://www.instagram.com/seuperfil');
  }
  return `https://www.instagram.com/${user}/`;
}

/**
 * The old combined "opportunities" home section became two sections ("jobs" and "courses").
 * Replace it in place, keeping its position and on/off state.
 */
function splitLegacySections(sections) {
  const byKey = Object.fromEntries(DEFAULTS.home.sections.map((d) => [d.key, d]));
  return sections.flatMap((x) => (x && x.key === 'opportunities'
    ? [{ ...byKey.jobs, enabled: !!x.enabled }, { ...byKey.courses, enabled: !!x.enabled }]
    : [x]));
}

/** Validate/sanitize a full settings object coming from the admin. */
function sanitize(input) {
  const s = deepMerge(DEFAULTS, input || {});
  const url = (v) => (v ? safeUrl(v) : '');
  const txt = (v, n = 300) => plain(v, n);
  const out = structuredClone(DEFAULTS);

  for (const k of Object.keys(DEFAULTS.identity)) out.identity[k] = ['logo', 'photo'].includes(k) ? url(s.identity[k]) : txt(s.identity[k], 120);
  for (const k of ['primary', 'secondary', 'accent', 'text', 'muted']) {
    if (!HEX.test(s.theme[k])) throw new ValidationError(`Cor inválida em "${k}". Use o formato #RRGGBB.`);
    out.theme[k] = s.theme[k];
  }
  out.theme.font = FONTS.includes(s.theme.font) ? s.theme.font : DEFAULTS.theme.font;
  out.theme.radius = Math.min(Math.max(Number(s.theme.radius) || 0, 0), 16);

  out.announcement = { enabled: !!s.announcement.enabled, text: txt(s.announcement.text, 200), url: url(s.announcement.url) };

  const h = s.hero;
  out.hero = {
    title: txt(h.title, 120), highlight: txt(h.highlight, 120), subtitle: txt(h.subtitle, 400),
    background: url(h.background), backgroundMobile: url(h.backgroundMobile), photo: url(h.photo),
    showBackground: !!h.showBackground, showPhoto: !!h.showPhoto, showMap: !!h.showMap,
    primaryButton: { label: txt(h.primaryButton.label, 40), url: url(h.primaryButton.url) },
    secondaryButton: { label: txt(h.secondaryButton.label, 40), url: url(h.secondaryButton.url) },
  };

  const a = s.about;
  out.about = {
    photo: url(a.photo), fullName: txt(a.fullName, 120), headline: txt(a.headline, 160),
    bio: sanitizeRich(a.bio), story: sanitizeRich(a.story), education: sanitizeRich(a.education),
    experience: sanitizeRich(a.experience), trajectory: sanitizeRich(a.trajectory),
    values: (Array.isArray(a.values) ? a.values : []).slice(0, 12).map((v) => ({ title: txt(v.title, 80), text: txt(v.text, 300) })).filter((v) => v.title),
    timeline: (Array.isArray(a.timeline) ? a.timeline : []).slice(0, 30).map((v) => ({ year: txt(v.year, 12), title: txt(v.title, 120), text: txt(v.text, 400) })).filter((v) => v.title),
  };

  for (const k of Object.keys(DEFAULTS.contact)) out.contact[k] = k === 'mapsUrl' ? url(s.contact[k]) : txt(s.contact[k], 300);
  for (const k of Object.keys(DEFAULTS.social)) if (k !== 'instagramFeed') out.social[k] = url(s.social[k]);
  out.social.instagramFeed = instagramProfile(s.social.instagramFeed);

  const known = new Set(DEFAULTS.home.sections.map((x) => x.key));
  const seen = new Set();
  out.home.sections = splitLegacySections(Array.isArray(s.home.sections) ? s.home.sections : [])
    .filter((x) => known.has(x.key) && !seen.has(x.key) && seen.add(x.key))
    .map((x) => ({ key: x.key, enabled: !!x.enabled, title: txt(x.title, 120), subtitle: txt(x.subtitle, 300) }));
  DEFAULTS.home.sections.forEach((d) => { if (!seen.has(d.key)) out.home.sections.push({ ...d }); });

  out.map = {
    centerLat: Number(s.map.centerLat) || DEFAULTS.map.centerLat,
    centerLng: Number(s.map.centerLng) || DEFAULTS.map.centerLng,
    zoom: Math.min(Math.max(Number(s.map.zoom) || 14, 3), 19),
  };
  out.footer = { text: txt(s.footer.text, 400), showLinks: !!s.footer.showLinks };
  out.seo = {
    title: txt(s.seo.title, 120), description: txt(s.seo.description, 300), keywords: txt(s.seo.keywords, 300),
    ogImage: url(s.seo.ogImage), analytics: txt(s.seo.analytics, 40).replace(/[^\w-]/g, ''),
  };
  out.privacy = { policy: sanitizeRich(s.privacy.policy), cookieNotice: txt(s.privacy.cookieNotice, 300) };
  return out;
}

function saveDraft(data) {
  const clean = sanitize(data);
  const json = JSON.stringify(clean);
  const exists = get('SELECT key FROM settings WHERE key = ?', SETTINGS_KEY);
  if (exists) run("UPDATE settings SET draft = ?, updated_at = datetime('now') WHERE key = ?", json, SETTINGS_KEY);
  else run('INSERT INTO settings (key, draft, published) VALUES (?, ?, ?)', SETTINGS_KEY, json, json);
  return clean;
}

function publish() {
  run("UPDATE settings SET published = draft, published_at = datetime('now') WHERE key = ?", SETTINGS_KEY);
}

function status() {
  const row = get('SELECT draft = published AS same, updated_at, published_at FROM settings WHERE key = ?', SETTINGS_KEY);
  return row ? { hasDraft: !row.same, updatedAt: row.updated_at, publishedAt: row.published_at } : { hasDraft: false };
}

const OLD_HERO_TITLE = 'Firme na luta,';
const NEW_HERO_FIELDS = ['title', 'highlight', 'subtitle', 'primaryButton', 'secondaryButton'];

/** One-off: swap the old default banner copy for the new one, only where it was never edited. */
function migrateHeroCopy() {
  const row = get('SELECT draft, published FROM settings WHERE key = ?', SETTINGS_KEY);
  if (!row) return;
  const update = (raw) => {
    const data = JSON.parse(raw);
    if (!data.hero || data.hero.title !== OLD_HERO_TITLE) return raw;
    const fresh = Object.fromEntries(NEW_HERO_FIELDS.map((k) => [k, DEFAULTS.hero[k]]));
    return JSON.stringify({ ...data, hero: { ...data.hero, ...fresh, kicker: undefined } });
  };
  try {
    const draft = update(row.draft);
    const published = update(row.published);
    if (draft !== row.draft || published !== row.published) {
      run('UPDATE settings SET draft = ?, published = ? WHERE key = ?', draft, published, SETTINGS_KEY);
    }
  } catch (err) {
    process.stderr.write(`[settings] migração do banner ignorada: ${err.message}\n`);
  }
}

module.exports = { DEFAULTS, FONTS, read, sanitize, saveDraft, publish, status, migrateHeroCopy };
