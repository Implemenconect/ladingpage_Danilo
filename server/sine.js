'use strict';
/**
 * SINE job importer.
 *
 * The Government of Goiás publishes, per municipality, an HTML page with the
 * vacancies of the local SINE post (columns: Descrição · Quantidade de Vagas ·
 * Média salarial · Observações, plus a separate "EXCLUSIVAS PARA PcD" table).
 * Each configured source (module "job_sources") is fetched periodically:
 *  - new rows become jobs (source = 'sine');
 *  - rows that disappear from the page are marked as 'expired';
 *  - manually created jobs are never touched.
 */
const crypto = require('node:crypto');
const dns = require('node:dns').promises;
const net = require('node:net');
const { all, get, run, tx } = require('./db');
const { moduleByKey } = require('./schema');
const crud = require('./crud');
const { audit } = require('./auth');

const ALLOWED_HOSTS = (process.env.SINE_ALLOWED_HOSTS || 'goias.gov.br,www.goias.gov.br')
  .split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
const FETCH_TIMEOUT_MS = 20000;
const MAX_BYTES = 3 * 1024 * 1024;
const SYNC_INTERVAL_MS = 6 * 3600 * 1000;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
const cellText = (html) => decode(html.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** Title-case a cargo written in caps ("AJUDANTE DE OBRAS" → "Ajudante de Obras"). */
const SMALL = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'para', 'com', 'a', 'o']);
function titleCase(s) {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().split(' ').map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
}

/**
 * Parse every vacancy table of a page. Exported for tests.
 * @returns {{title:string, qty:number, salary:string, notes:string, pcd:boolean}[]}
 */
function parseVacancies(html) {
  const jobs = [];
  const tables = html.match(/<table[\s\S]*?<\/table>/gi) || [];
  for (const table of tables) {
    const rows = (table.match(/<tr[\s\S]*?<\/tr>/gi) || [])
      .map((tr) => (tr.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) || []).map(cellText));
    const tableText = rows.flat().join(' ');
    const pcd = /pcd|defici/i.test(tableText);
    let started = false;
    for (const cells of rows) {
      const first = (cells[0] || '').toLowerCase();
      if (!started) { if (first.startsWith('descri') || first.startsWith('cargo') || first.startsWith('ocupa')) started = true; continue; }
      const title = cells[0];
      // Skip headers and footer lines such as 'ATUALIZADO EM: 14/10/2026' or 'TOTAL VAGAS PCD'.
      // Letter-spaced variants ("T o T a L") and links to the scheduling site are footer noise too.
      const compact = title.toLowerCase().replace(/\s+/g, '');
      if (!title || /^(descri|cargo|vagasdeemprego|atualizad|total|fonte|obs)/.test(compact)) continue;
      if (/(https?:|www\.|\.gov\.br|\.com\b|agendamento|vagas de emprego)/i.test(title)) continue;
      const qty = Number.parseInt(String(cells[1] || '').replace(/\D/g, ''), 10) || 1;
      jobs.push({ title: titleCase(title).slice(0, 160), qty, salary: (cells[2] || '').slice(0, 120), notes: (cells[3] || '').slice(0, 300), pcd });
    }
  }
  return jobs;
}

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7));
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
}

/** SSRF guard: https only, allow-listed host, public address. */
async function assertSafeUrl(raw) {
  const u = new URL(raw);
  if (u.protocol !== 'https:') throw new Error('Use um endereço https.');
  if (!ALLOWED_HOSTS.includes(u.hostname.toLowerCase())) throw new Error(`Domínio não permitido: ${u.hostname}. Permitidos: ${ALLOWED_HOSTS.join(', ')}`);
  const addrs = await dns.lookup(u.hostname, { all: true });
  if (addrs.some((a) => isPrivateIp(a.address))) throw new Error('Endereço interno bloqueado.');
  return u;
}

async function fetchPage(url) {
  await assertSafeUrl(url);
  const res = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { 'User-Agent': 'PortalDoVereador/1.0 (sincronizacao de vagas SINE)', Accept: 'text/html' },
  });
  if (res.status === 404) throw new Error('Página não encontrada (404) — o município pode não ter página de vagas publicada.');
  if (!res.ok) throw new Error(`Falha ao acessar a página (HTTP ${res.status}).`);
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error('Página muito grande.');
  return text;
}

const keyFor = (city, j, i) => crypto.createHash('sha1').update(`${city}|${j.title}|${j.salary}|${j.notes}|${j.pcd}|${i}`).digest('hex').slice(0, 20);
const nowStamp = () => crud.localNow().replace('T', ' ');

function describe(j, city) {
  return [
    `Vaga divulgada pelo posto SINE de ${city}.`,
    j.notes ? `Observações: ${j.notes}.` : '',
    'A empresa contratante é informada no atendimento do SINE / Vapt Vupt.',
  ].filter(Boolean).join('\n');
}

/** Upsert vacancies of one source and expire the ones no longer listed. */
function applyVacancies(source, vacancies) {
  const mod = moduleByKey('jobs');
  const seen = new Set();
  // Same cargo/salary may legitimately appear twice: index duplicates to keep them distinct.
  const counter = new Map();
  let created = 0;
  tx(() => {
    vacancies.forEach((j) => {
      const base = `${j.title}|${j.salary}|${j.notes}|${j.pcd}`;
      const n = counter.get(base) || 0;
      counter.set(base, n + 1);
      const key = keyFor(source.city, j, n);
      seen.add(key);
      const existing = get("SELECT id, status FROM jobs WHERE external_key = ? AND source = 'sine'", key);
      const data = {
        title: j.title, company: `SINE ${source.city}`, category: j.pcd ? 'PcD' : 'SINE', kind: 'emprego',
        description: describe(j, source.city), requirements: j.notes, salary: j.salary, vacancies: j.qty, pcd: j.pcd ? 1 : 0,
        location: source.city, contact: `Posto SINE / Vapt Vupt de ${source.city}`, apply_url: source.url,
      };
      if (existing) {
        const status = existing.status === 'expired' ? (source.auto_publish ? 'published' : 'draft') : existing.status;
        const cols = Object.keys(data);
        run(`UPDATE jobs SET ${cols.map((c) => `"${c}" = ?`).join(', ')}, status = ?, updated_at = datetime('now') WHERE id = ?`, ...cols.map((c) => data[c]), status, existing.id);
      } else {
        crud.create(mod, { ...data, source: 'sine', external_key: key, status: source.auto_publish ? 'published' : 'draft' }, null, { system: true });
        created += 1;
      }
    });
    const stale = all("SELECT id, external_key FROM jobs WHERE source = 'sine' AND location = ? AND status != 'expired'", source.city)
      .filter((r) => !seen.has(r.external_key));
    stale.forEach((r) => run("UPDATE jobs SET status = 'expired', updated_at = datetime('now') WHERE id = ?", r.id));
    source.expired = stale.length;
  });
  return created;
}

async function syncSource(source) {
  try {
    const html = await fetchPage(source.url);
    const vacancies = parseVacancies(html);
    const created = applyVacancies(source, vacancies);
    const total = vacancies.reduce((s, v) => s + v.qty, 0);
    const status = vacancies.length
      ? `OK: ${vacancies.length} cargos (${total} vagas), ${created} novos, ${source.expired} encerrados`
      : `OK: página sem vagas no momento${source.expired ? ` · ${source.expired} encerradas` : ''}`;
    run('UPDATE job_sources SET last_sync = ?, last_status = ?, last_count = ? WHERE id = ?', nowStamp(), status, vacancies.length, source.id);
    return { city: source.city, ok: true, status, count: vacancies.length };
  } catch (err) {
    const status = `Erro: ${err.message}`;
    run('UPDATE job_sources SET last_sync = ?, last_status = ? WHERE id = ?', nowStamp(), status.slice(0, 300), source.id);
    return { city: source.city, ok: false, status };
  }
}

let running = null;
async function syncAll(user = null) {
  if (running) return running;
  running = (async () => {
    const sources = all('SELECT * FROM job_sources WHERE active = 1 ORDER BY city');
    const results = [];
    for (const s of sources) results.push(await syncSource(s));
    if (user) audit(user, 'sync', 'jobs', null, `Sincronizou vagas do SINE (${results.map((r) => r.city).join(', ')})`);
    return results;
  })();
  try { return await running; } finally { running = null; }
}

function startScheduler() {
  const tick = () => syncAll().catch((e) => process.stderr.write(`[sine] ${e.message}\n`));
  setTimeout(tick, 15 * 1000).unref();
  setInterval(tick, SYNC_INTERVAL_MS).unref();
}

const DEFAULT_SOURCES = [
  ['Rio Verde', 'https://goias.gov.br/retomada/rio-verde/'],
  ['Santo Antônio da Barra', 'https://goias.gov.br/retomada/santo-antonio-da-barra/'],
  ['Acreúna', 'https://goias.gov.br/retomada/acreuna/'],
];

/** Inserts the three default sources once (idempotent). */
function seedSources() {
  DEFAULT_SOURCES.forEach(([city, url]) => {
    if (!get('SELECT id FROM job_sources WHERE city = ?', city)) {
      run('INSERT INTO job_sources (city, url, active, auto_publish) VALUES (?, ?, 1, 1)', city, url);
    }
  });
}

module.exports = { parseVacancies, syncAll, startScheduler, seedSources, assertSafeUrl, isPrivateIp };
