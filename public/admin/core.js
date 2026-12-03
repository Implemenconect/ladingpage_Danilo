import { html, ic, render, api, toast, qs, safeHref } from '/assets/js/lib.js';

export { html, ic, render, toast, qs, safeHref };
export { raw, esc, fmtDate, debounce } from '/assets/js/lib.js';

/** Admin session state: meta (modules, roles, users) and current user. */
export const A = { meta: null, user: null, settingsDirty: false };

export async function aapi(path, opts) {
  try {
    return await api(`/admin${path}`, opts);
  } catch (err) {
    if (err.status === 401 && !path.startsWith('/auth')) {
      A.user = null;
      location.hash = '#/login';
    }
    throw err;
  }
}

export const can = (mod, action) => !!A.user && (A.user.role === 'admin' || (A.user.perms[mod] || []).includes(action));

export function fmtDT(v) {
  if (!v) return '';
  const d = new Date(String(v).includes('T') ? v : `${String(v).replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function setTitle(t) {
  const el = document.querySelector('[data-page-title]');
  if (el) el.textContent = t;
  document.title = `${t} · Painel`;
}

/** Opens a modal dialog; returns { el, close }. Escape / backdrop click closes it. */
export function modal(tpl, { size = '', onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'modal';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  render(wrap, html`<div class="box ${size}">${tpl}</div>`);
  const prev = document.activeElement;
  const close = () => {
    wrap.remove();
    document.removeEventListener('keydown', onKey);
    prev?.focus?.();
    onClose?.();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
  wrap.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(wrap);
  wrap.querySelector('input, button, textarea, select')?.focus();
  return { el: wrap, close };
}

export function confirmBox(message, { ok = 'Confirmar', danger = false, detail = '' } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const m = modal(html`<header><h2>${message}</h2></header>${detail ? html`<p class="muted">${detail}</p>` : ''}
      <div class="row" style="justify-content:flex-end;margin-top:18px"><button class="btn" data-close>Cancelar</button>
      <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${ok}</button></div>`,
    { size: 'sm', onClose: () => { if (!done) resolve(false); } });
    m.el.querySelector('[data-ok]').addEventListener('click', () => { done = true; m.close(); resolve(true); });
  });
}

export const pill = (label, color = 'gray') => html`<span class="pill ${color}">${label}</span>`;

const STATUS_COLORS = {
  published: 'green', draft: 'gray', expired: 'red', pending: 'yellow', approved: 'green', rejected: 'red',
  recebida: 'blue', em_analise: 'yellow', encaminhada: 'navy', em_andamento: 'yellow', resolvida: 'green', arquivada: 'gray',
  public: 'green', private: 'gray', alta: 'red', media: 'yellow', baixa: 'gray',
};
export const statusPill = (value, label) => pill(label || value, STATUS_COLORS[value] || 'gray');

export function pagerTpl(meta, onGo) {
  if (!meta || meta.pages <= 1) return '';
  setTimeout(() => document.querySelectorAll('[data-pg]').forEach((b) => b.addEventListener('click', () => onGo(Number(b.dataset.pg)))));
  return html`<div class="pager"><span class="muted">Página ${meta.page} de ${meta.pages} · ${meta.total} itens</span>
    ${meta.page > 1 ? html`<button class="btn btn-sm" data-pg="${meta.page - 1}">${ic('back')} Anterior</button>` : ''}
    ${meta.page < meta.pages ? html`<button class="btn btn-sm" data-pg="${meta.page + 1}">Próxima ${ic('arrow')}</button>` : ''}</div>`;
}

export const humanSize = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * Media library picker. Resolves with an array of { url, name } (empty when cancelled).
 * @param {{multiple?: boolean, kind?: 'image'|'doc'|''}} opts
 */
export function pickMedia({ multiple = false, kind = 'image' } = {}) {
  return new Promise((resolve) => {
    const selected = new Map();
    let page = 1;
    let resolved = false;
    const m = modal(html`<header><h2>${kind === 'image' ? 'Escolher imagem' : 'Escolher arquivo'}</h2><button class="icon-btn" data-close aria-label="Fechar">${ic('close')}</button></header>
      <label class="drop" data-drop>${ic('upload')} <strong>Enviar do computador ou celular</strong><br><small>Arraste aqui ou toque para escolher · imagens são otimizadas automaticamente</small>
        <input type="file" class="sr-only" multiple accept="${kind === 'image' ? 'image/*' : kind === 'doc' ? '.pdf,.doc,.docx,.xls,.xlsx,.odt' : ''}"></label>
      <div class="toolbar"><div class="search">${ic('search')}<input class="input" placeholder="Buscar pelo nome" data-q></div></div>
      <div data-grid><div class="boot"><div class="spinner"></div></div></div>
      <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-use>Usar selecionado</button></div>`,
    { onClose: () => { if (!resolved) resolve([]); } });
    const grid = m.el.querySelector('[data-grid]');
    const q = m.el.querySelector('[data-q]');
    const load = async () => {
      const { data, meta } = await aapi(`/media${qs({ kind, q: q.value, page })}`);
      render(grid, data.length ? html`<div class="lib-grid">${data.map((x) => html`<button type="button" class="lib-item ${selected.has(x.url) ? 'sel' : ''}" data-url="${x.url}" data-name="${x.original_name || x.filename}">
          <div class="pv">${x.mime.startsWith('image/') ? html`<img src="${x.variants.mobile || x.url}" alt="" loading="lazy">` : ic('file')}</div>
          <div class="meta"><b>${x.original_name || x.filename}</b>${x.folder}</div></button>`)}</div>${pagerTpl(meta, (p) => { page = p; load(); })}`
        : html`<div class="empty">Nenhum arquivo ainda. Envie o primeiro acima.</div>`);
    };
    grid.addEventListener('click', (e) => {
      const b = e.target.closest('[data-url]');
      if (!b) return;
      if (!multiple) { selected.clear(); grid.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel')); }
      if (selected.has(b.dataset.url)) { selected.delete(b.dataset.url); b.classList.remove('sel'); } else { selected.set(b.dataset.url, b.dataset.name); b.classList.add('sel'); }
    });
    grid.addEventListener('dblclick', (e) => { if (!multiple && e.target.closest('[data-url]')) m.el.querySelector('[data-use]').click(); });
    q.addEventListener('input', () => { page = 1; load(); });
    const upload = async (files) => {
      if (!files.length) return;
      const fd = new FormData();
      [...files].forEach((f) => fd.append('files', f));
      fd.set('folder', kind === 'image' ? 'Imagens' : 'Documentos');
      try {
        toast('Enviando…');
        const { data } = await aapi('/media', { method: 'POST', form: fd });
        if (!multiple) selected.clear();
        data.forEach((x) => selected.set(x.url, x.original_name));
        page = 1;
        await load();
        toast(`${data.length} arquivo(s) enviado(s).`);
      } catch (err) { toast(err.message, true); }
    };
    const drop = m.el.querySelector('[data-drop]');
    drop.querySelector('input').addEventListener('change', (e) => upload(e.target.files));
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); upload(e.dataTransfer.files); });
    m.el.querySelector('[data-use]').addEventListener('click', () => {
      resolved = true;
      resolve([...selected].map(([url, name]) => ({ url, name })));
      m.close();
    });
    load().catch((err) => render(grid, html`<div class="empty">${err.message}</div>`));
  });
}
