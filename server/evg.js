'use strict';
/**
 * Free-course importer — Escola Virtual.Gov (EV.G / ENAP, Governo Federal).
 *
 * Uses the public catalog API that powers escolavirtual.gov.br/cursos
 * (online, self-paced, free, with certificate). For every configured theme
 * (module "course_sources") it imports Portuguese-language active courses,
 * updates existing ones and marks courses that left the catalog as 'expired'.
 * Courses created manually in the panel are never touched.
 */
const { all, get, run, tx } = require('./db');
const { moduleByKey, EVG_THEMES } = require('./schema');
const crud = require('./crud');
const { audit } = require('./auth');

const API = 'https://api-evg.enap.gov.br/v1/busca';
const COURSE_URL = 'https://www.escolavirtual.gov.br/cursos/';
const PORTUGUESE = 1;
const PAGE_SIZE = 100;
const MAX_PAGES = 10;
const FETCH_TIMEOUT_MS = 20000;
const SYNC_INTERVAL_MS = 12 * 3600 * 1000;
const INSTITUTION = 'Escola Virtual.Gov (ENAP)';

const themeName = (id) => (EVG_THEMES.find((t) => t.value === String(id)) || {}).label || 'Cursos';

async function fetchTheme(themeId) {
  const items = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const url = `${API}?resource_type=curso&id_idioma=${PORTUGUESE}&id_tematica_curso=${encodeURIComponent(themeId)}&limit=${PAGE_SIZE}&page=${page}`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { 'User-Agent': 'PortalDoVereador/1.0 (catalogo de cursos gratuitos)', Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`Catálogo indisponível (HTTP ${res.status}).`);
    const json = await res.json();
    const batch = Array.isArray(json.data) ? json.data : [];
    items.push(...batch);
    if (batch.length < PAGE_SIZE || items.length >= (json.meta?.total || 0)) break;
  }
  return items;
}

/** Normalize one API record into a course row (null when not importable). Exported for tests. */
function mapCourse(record, category) {
  const a = record.attributes || {};
  if (!a.id_curso || !a.tx_nome_curso || !a.tx_slug) return null;
  if (a.tp_situacao_curso && a.tp_situacao_curso !== 'A') return null;
  if (a.tp_visible === false) return null;
  const hours = Number(a.qt_carga_horaria_minima) || 0;
  const desc = String(a.tx_apresentacao || '').replace(/\s+/g, ' ').trim();
  return {
    key: `evg:${a.id_curso}`,
    launched: a.dt_lancamento || '',
    data: {
      name: String(a.tx_nome_curso).slice(0, 180),
      institution: INSTITUTION,
      category,
      description: desc.length > 600 ? `${desc.slice(0, 597)}…` : desc,
      image: /^https:\/\//.test(a.tx_url_imagem_curso || '') ? a.tx_url_imagem_curso : '',
      modality: 'online',
      hours: hours ? `${hours}h` : '',
      is_free: 1,
      url: COURSE_URL + encodeURIComponent(a.tx_slug),
    },
  };
}

const nowStamp = () => crud.localNow().replace('T', ' ');

function applyCourses(source, courses, seenGlobal) {
  const mod = moduleByKey('courses');
  let created = 0;
  tx(() => {
    courses.forEach(({ key, data }) => {
      if (seenGlobal.has(key)) return; // same course listed under two themes: keep the first
      seenGlobal.add(key);
      const existing = get("SELECT id, status FROM courses WHERE external_key = ? AND source = 'evg'", key);
      if (existing) {
        const status = existing.status === 'expired' ? (source.auto_publish ? 'published' : 'draft') : existing.status;
        const cols = Object.keys(data);
        run(`UPDATE courses SET ${cols.map((c) => `"${c}" = ?`).join(', ')}, status = ?, updated_at = datetime('now') WHERE id = ?`,
          ...cols.map((c) => data[c]), status, existing.id);
      } else {
        crud.create(mod, { ...data, source: 'evg', external_key: key, status: source.auto_publish ? 'published' : 'draft' }, null, { system: true });
        created += 1;
      }
    });
  });
  return created;
}

async function syncAll(user = null) {
  const sources = all('SELECT * FROM course_sources WHERE active = 1 ORDER BY id');
  const seen = new Set();
  const results = [];
  let anyFailure = false;
  for (const source of sources) {
    const label = source.theme_label || themeName(source.theme_id);
    try {
      const raw = await fetchTheme(source.theme_id);
      const courses = raw.map((r) => mapCourse(r, label)).filter(Boolean)
        .sort((x, y) => String(y.launched).localeCompare(String(x.launched)))
        .slice(0, Math.max(1, Math.min(Number(source.max_items) || 30, 200)));
      const created = applyCourses(source, courses, seen);
      const status = `OK: ${courses.length} cursos, ${created} novos`;
      run('UPDATE course_sources SET last_sync = ?, last_status = ?, last_count = ? WHERE id = ?', nowStamp(), status, courses.length, source.id);
      results.push({ theme: label, ok: true, status });
    } catch (err) {
      anyFailure = true;
      run('UPDATE course_sources SET last_sync = ?, last_status = ? WHERE id = ?', nowStamp(), `Erro: ${err.message}`.slice(0, 300), source.id);
      results.push({ theme: label, ok: false, status: `Erro: ${err.message}` });
    }
  }
  // Only expire when every source was read successfully, so a network failure never empties the site.
  if (!anyFailure) {
    const stale = all("SELECT id, external_key FROM courses WHERE source = 'evg' AND status != 'expired'").filter((r) => !seen.has(r.external_key));
    stale.forEach((r) => run("UPDATE courses SET status = 'expired', updated_at = datetime('now') WHERE id = ?", r.id));
    if (stale.length) results.push({ theme: 'Catálogo', ok: true, status: `${stale.length} cursos encerrados` });
  }
  if (user) audit(user, 'sync', 'courses', null, `Sincronizou cursos da Escola Virtual.Gov (${results.length} temas)`);
  return results;
}

let running = null;
async function syncOnce(user) {
  if (!running) running = syncAll(user).finally(() => { running = null; });
  return running;
}

function startScheduler() {
  const tick = () => syncOnce().catch((e) => process.stderr.write(`[evg] ${e.message}\n`));
  setTimeout(tick, 25 * 1000).unref();
  setInterval(tick, SYNC_INTERVAL_MS).unref();
}

// Themes most useful to the general public (job market, digital skills, citizenship).
const DEFAULT_THEMES = [
  ['42', 'Desenvolvimento pessoal e carreira', 30],
  ['57', 'Inteligência artificial', 20],
  ['2', 'Dados e tecnologia', 20],
  ['12', 'Inovação e empreendedorismo', 20],
  ['43', 'Direitos e cidadania', 20],
  ['23', 'Educação', 20],
  ['51', 'Diversidade e inclusão', 15],
  ['67', 'Sustentabilidade e meio ambiente', 15],
];

function seedSources() {
  if (get('SELECT id FROM course_sources LIMIT 1')) return;
  DEFAULT_THEMES.forEach(([id, label, max]) => {
    run('INSERT INTO course_sources (theme_id, theme_label, max_items, active, auto_publish) VALUES (?, ?, ?, 1, 1)', id, label, max);
  });
}

module.exports = { syncOnce, startScheduler, seedSources, mapCourse };
