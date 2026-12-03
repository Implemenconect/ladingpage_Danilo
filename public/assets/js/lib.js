import { icon } from './icons.js';

// ---- Safe templating: every interpolation is escaped unless wrapped in raw() ----
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(String(s ?? ''));
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
function str(v) {
  if (v === null || v === undefined || v === false) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(str).join('');
  return esc(v);
}
export function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => { out += s; if (i < vals.length) out += str(vals[i]); });
  return new Raw(out);
}
export const ic = (name, cls) => raw(icon(name, cls));
export const render = (el, tpl) => { el.innerHTML = str(tpl); return el; };

/** Only allow navigable, non-script URLs in href/src attributes. */
export function safeHref(u) {
  const s = String(u || '').trim();
  if (/^(\/(?!\/)|#|https?:\/\/|mailto:|tel:)/i.test(s)) return s;
  return '#';
}
export const isExternal = (u) => /^https?:\/\//i.test(u || '') && !String(u).startsWith(location.origin);
export const extAttrs = (u) => (isExternal(u) ? raw(' target="_blank" rel="noopener noreferrer"') : '');

// ---- API ----
const PREVIEW = new URLSearchParams(location.search).get('preview') === '1';
export const isPreview = PREVIEW;

export async function api(path, { method = 'GET', body, form } = {}) {
  const headers = { 'X-Requested-With': 'portal' };
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: payload, credentials: 'same-origin' });
  } catch {
    throw new Error('Sem conexão. Verifique sua internet e tente novamente.');
  }
  const data = await res.json().catch(() => ({ success: false, error: 'Resposta inválida do servidor.' }));
  if (!res.ok || !data.success) {
    const err = new Error(data.error || 'Não foi possível concluir.');
    err.status = res.status;
    throw err;
  }
  return data;
}

export const qs = (obj) => {
  const p = new URLSearchParams();
  Object.entries(obj).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p.set(k, v); });
  const s = p.toString();
  return s ? `?${s}` : '';
};

// ---- Formatting ----
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export function fmtDate(v, { long = false } = {}) {
  if (!v) return '';
  const [y, m, d] = String(v).slice(0, 10).split('-').map(Number);
  if (!y) return '';
  return long ? new Date(y, m - 1, d).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })
    : `${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y}`;
}
export function relDays(v) {
  if (!v) return '';
  const diff = Math.round((new Date(String(v).slice(0, 10)) - new Date(new Date().toISOString().slice(0, 10))) / 864e5);
  if (diff === 0) return 'hoje';
  if (diff === 1) return 'amanhã';
  if (diff > 1) return `em ${diff} dias`;
  return fmtDate(v);
}
export const digits = (s) => String(s || '').replace(/\D/g, '');
export const waLink = (num, text = '') => {
  const d = digits(num);
  if (!d) return '';
  return `https://wa.me/${d.length <= 11 ? `55${d}` : d}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
};
export const initials = (name) => String(name || '?').replace(/^Exemplo:\s*/i, '').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
export function ytId(url) {
  const m = String(url || '').match(/(?:youtu\.be\/|v=|shorts\/|embed\/)([\w-]{11})/);
  return m ? m[1] : '';
}

/** Shared app state: `site` holds the /api/site payload (settings, menu, shortcuts…). */
export const state = { site: null };

/** Client-side navigation helper (set by app.js). */
export const nav = { go: (url) => { location.href = url; } };

// ---- Labels ----
export const MANDATE_LABELS = {
  projeto: ['Projetos de lei', 'Projeto de lei'], requerimento: ['Requerimentos', 'Requerimento'], indicacao: ['Indicações', 'Indicação'],
  oficio: ['Ofícios', 'Ofício'], fiscalizacao: ['Fiscalizações', 'Fiscalização'], demanda: ['Demandas atendidas', 'Demanda da população'],
  resultado: ['Resultados', 'Resultado alcançado'],
};
export const PROGRESS = [
  ['protocolado', 'Protocolado'], ['em_tramitacao', 'Em tramitação'], ['aprovado', 'Aprovado'], ['atendido', 'Atendido'], ['concluido', 'Concluído'], ['arquivado', 'Arquivado'],
];
export const PROGRESS_STEP = { protocolado: 1, em_tramitacao: 2, aprovado: 3, atendido: 4, concluido: 4, arquivado: 0 };
export const progressLabel = (v) => (PROGRESS.find((p) => p[0] === v) || [, ''])[1];
export const TICKET_STATUS = [
  ['recebida', 'Recebida'], ['em_analise', 'Em análise'], ['encaminhada', 'Encaminhada ao órgão'], ['em_andamento', 'Em andamento'], ['resolvida', 'Resolvida'],
];
export const TICKET_ICONS = {
  denuncia: 'alert', melhoria: 'wrench', infraestrutura: 'road', iluminacao: 'bulb', saude: 'heart', educacao: 'book', limpeza: 'trash', outros: 'dots',
};
export const PLACE_META = {
  escola: ['Escolas', 'school', '#5AAEFF'], saude: ['Saúde', 'heart', '#FF7A7A'], praca: ['Praças', 'tree', '#52D17E'],
  obra: ['Obras', 'hammer', '#FFD60A'], servico: ['Serviços públicos', 'building', '#C39BFF'], interesse: ['Pontos de interesse', 'star', '#FFA552'],
};
export const JOB_KIND = { emprego: 'Emprego', estagio: 'Estágio', aprendiz: 'Jovem aprendiz', temporario: 'Temporário', concurso: 'Concurso / seleção' };
export const CONTRACT = { clt: 'CLT', pj: 'PJ', estagio: 'Estágio', temporario: 'Temporário', outro: 'Outro' };
export const MODALITY = { presencial: 'Presencial', online: 'On-line', hibrido: 'Híbrido' };

export const demoTag = (item) => (item && item.is_demo ? html`<span class="tag demo" title="Conteúdo de demonstração">Exemplo</span>` : '');

// ---- UI feedback ----
let toastTimer;
export function toast(msg, isErr = false) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = `toast${isErr ? ' err' : ''}`;
  el.setAttribute('role', isErr ? 'alert' : 'status');
  el.textContent = msg;
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 4200);
}

export function debounce(fn, ms = 300) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

/** Animates numbers with [data-count] from 0 when they enter the viewport. */
export function countUp(root) {
  const els = root.querySelectorAll('[data-count]');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const run = (el) => {
    const target = Number(el.dataset.count) || 0;
    if (reduce || target === 0) { el.textContent = target.toLocaleString('pt-BR'); return; }
    const start = performance.now();
    const step = (t) => {
      const p = Math.min((t - start) / 1100, 1);
      el.textContent = Math.round(target * (1 - (1 - p) ** 3)).toLocaleString('pt-BR');
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  if (!('IntersectionObserver' in window)) { els.forEach(run); return; }
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (e.isIntersecting) { run(e.target); io.unobserve(e.target); }
  }), { threshold: 0.4 });
  els.forEach((el) => io.observe(el));
}

export function reveal(root) {
  const els = root.querySelectorAll('.reveal');
  if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }), { rootMargin: '0px 0px -8% 0px' });
  els.forEach((el) => io.observe(el));
}

export function pager(meta, onGo) {
  if (!meta || meta.pages <= 1) return '';
  const pages = [];
  for (let i = 1; i <= meta.pages; i += 1) {
    if (i === 1 || i === meta.pages || Math.abs(i - meta.page) <= 1) pages.push(i);
    else if (pages[pages.length - 1] !== '…') pages.push('…');
  }
  const id = `pg${Math.random().toString(36).slice(2, 7)}`;
  setTimeout(() => {
    document.getElementById(id)?.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-p]');
      if (b) onGo(Number(b.dataset.p));
    });
  });
  return html`<nav class="pager" id="${id}" aria-label="Paginação">
    ${meta.page > 1 ? html`<button data-p="${meta.page - 1}" aria-label="Anterior">${ic('back')}</button>` : ''}
    ${pages.map((p) => (p === '…' ? html`<span>…</span>` : html`<button data-p="${p}" aria-current="${p === meta.page}">${p}</button>`))}
    ${meta.page < meta.pages ? html`<button data-p="${meta.page + 1}" aria-label="Próxima">${ic('arrow')}</button>` : ''}
  </nav>`;
}

/** Lazy-loads the self-hosted Leaflet library. */
let leafletPromise;
export function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (!leafletPromise) {
    leafletPromise = new Promise((resolve, reject) => {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = '/vendor/leaflet/leaflet.css';
      document.head.appendChild(css);
      const s = document.createElement('script');
      s.src = '/vendor/leaflet/leaflet.js';
      s.onload = () => resolve(window.L);
      s.onerror = () => reject(new Error('Mapa indisponível'));
      document.head.appendChild(s);
    });
  }
  return leafletPromise;
}

const SOCIAL = [['instagram', 'Instagram'], ['facebook', 'Facebook'], ['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['x', 'X']];
const SOCIAL_ICON = { x: 'xsocial' };

export function socialRow(social) {
  return html`<div class="social-row">${SOCIAL.filter(([k]) => social[k]).map(([k, label]) => html`
    <a class="social-btn" href="${safeHref(social[k])}" target="_blank" rel="noopener noreferrer" aria-label="${label}">${ic(SOCIAL_ICON[k] || k)}</a>`)}</div>`;
}


/**
 * Latest posts of an Instagram profile, via Instagram's official public profile embed
 * (no token needed). `profileUrl` is already normalized by the server to
 * https://www.instagram.com/<user>/ — the username is re-validated here before use.
 */
export function instagramFeed(profileUrl) {
  const m = String(profileUrl || '').match(/^https:\/\/www\.instagram\.com\/([A-Za-z0-9._]{1,30})\/$/);
  if (!m) return '';
  const user = m[1];
  const profile = `https://www.instagram.com/${user}/`;
  return html`<div class="ig-feed">
    <div class="ig-bar">
      <a class="ig-id" href="${profile}" target="_blank" rel="noopener noreferrer">${ic('instagram')}<span>@${user}</span></a>
      <a class="btn btn-yellow btn-sm" href="${profile}" target="_blank" rel="noopener noreferrer">Seguir</a>
    </div>
    <div class="ig-frame"><iframe src="https://www.instagram.com/${user}/embed/" title="Últimos posts de @${user} no Instagram" loading="lazy" scrolling="no" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
  </div>`;
}
