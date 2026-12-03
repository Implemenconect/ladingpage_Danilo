import {
  A, html, ic, render, toast, qs, safeHref, aapi, can, fmtDT, fmtDate, setTitle, confirmBox, statusPill, pill, pagerTpl,
} from './core.js';
import {
  richText, wireRichText, readRichText, mediaField, wireMediaFields, mediaList, wireMediaLists, readMediaList, blocksEditor, wireBlocks, readBlocks,
} from './editors.js';
import { ICON_NAMES, icon } from '/assets/js/icons.js';

const PUBLIC_URL = { news: (r) => `/noticias/${r.slug}`, mandate: (r) => `/mandato/${r.slug}`, pages: (r) => `/pagina/${r.slug}` };
const optLabel = (f, v) => (f.options.find((o) => o.value === v) || {}).label || v || '';
const userName = (id) => (A.meta.users.find((u) => u.id === id) || {}).name || '—';
export const modPerm = (mod, action) => can(mod.key, action) || (mod.perm && can(mod.perm, action === 'view' ? 'view' : 'edit'));
const localNow = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

function cell(f, r) {
  const v = r[f.name];
  switch (f.type) {
    case 'select': return ['status', 'priority', 'visibility'].includes(f.name) ? statusPill(v, optLabel(f, v)) : optLabel(f, v);
    case 'bool': return v ? (f.name === 'anonymous' ? pill('Anônima', 'navy') : pill('Sim', 'green')) : html`<span class="muted">—</span>`;
    case 'date': return fmtDate(v);
    case 'datetime': return v ? html`${fmtDT(v)}${r.status === 'published' && v > localNow() ? html` ${pill('Agendada', 'blue')}` : ''}` : '';
    case 'image': return v ? html`<img class="thumb" src="${safeHref(v)}" alt="" loading="lazy">` : '';
    case 'icon': return html`<span style="display:inline-flex;gap:6px;align-items:center">${ic(v)} ${v}</span>`;
    case 'user': return v ? userName(v) : html`<span class="muted">—</span>`;
    default: return v;
  }
}

// ---------------- List ----------------
export async function listView(main, mod, params) {
  setTitle(mod.label);
  const cols = mod.fields.filter((f) => f.list).slice(0, 6);
  const filters = mod.fields.filter((f) => f.type === 'select' && f.list);
  const { data, meta } = await aapi(`/m/${mod.key}${qs(params)}`);
  const go = (p) => { location.hash = `#/m/${mod.key}${qs(p)}`; };
  const canCreate = !mod.noCreate && modPerm(mod, 'create');
  render(main, html`
    <div class="card-h"><div><h1>${mod.label}</h1><p class="muted" style="margin:0">${meta.total} registro(s)${mod.sortable ? ' · arraste ⋮⋮ para reordenar' : ''}</p></div>
      <div class="row">
        ${['jobs', 'job_sources'].includes(mod.key) && can('jobs', 'edit') ? html`<button type="button" class="btn" data-sine>${ic('download')} Sincronizar SINE agora</button>` : ''}
        ${['courses', 'course_sources'].includes(mod.key) && can('courses', 'edit') ? html`<button type="button" class="btn" data-evg>${ic('download')} Atualizar cursos agora</button>` : ''}
        ${mod.key === 'tickets' ? html`<a class="btn" href="/api/admin/tickets/export.csv${qs({ status: params.status, type: params.type })}">${ic('download')} Exportar relatório (CSV)</a>` : ''}
        ${canCreate ? html`<a class="btn btn-yellow" href="#/m/${mod.key}/novo">${ic('sparkle')} ${mod.fem ? 'Nova' : 'Novo'} ${mod.singular.toLowerCase()}</a>` : ''}
      </div></div>
    <div class="toolbar">
      ${mod.search ? html`<form class="search" data-s>${ic('search')}<input class="input" name="q" value="${params.q || ''}" placeholder="Buscar em ${mod.label.toLowerCase()}…"></form>` : ''}
      ${filters.map((f) => html`<select data-filter="${f.name}" aria-label="${f.label}"><option value="">${f.label}: todos</option>${f.options.map((o) => html`<option value="${o.value}" ${params[f.name] === o.value ? 'selected' : ''}>${o.label}</option>`)}</select>`)}
    </div>
    ${data.length ? html`<div class="table-wrap"><table class="list">
      <thead><tr>${mod.sortable ? html`<th></th>` : ''}${cols.map((f) => html`<th>${f.label}</th>`)}<th>Atualizado</th></tr></thead>
      <tbody data-tbody>${data.map((r) => html`<tr data-href="#/m/${mod.key}/${r.id}" data-id="${r.id}" ${mod.sortable ? 'draggable="true"' : ''}>
        ${mod.sortable ? html`<td class="drag" title="Arrastar">⋮⋮</td>` : ''}
        ${cols.map((f, i) => html`<td class="${i === 0 ? 'title' : ''}" data-l="${i === 0 ? '' : f.label}">${cell(f, r)}${i === 0 && r.is_demo ? html` ${pill('Exemplo', 'gray')}` : ''}</td>`)}
        <td data-l="Atualizado" class="muted">${fmtDT(r.updated_at)}</td></tr>`)}</tbody></table></div>
      ${pagerTpl(meta, (p) => go({ ...params, page: p }))}`
    : html`<div class="card empty">${ic('sparkle')}<p>Nenhum registro encontrado.</p>${canCreate ? html`<a class="btn btn-primary" href="#/m/${mod.key}/novo">Criar o primeiro</a>` : ''}</div>`}`);

  main.querySelector('[data-s]')?.addEventListener('submit', (e) => { e.preventDefault(); go({ ...params, q: e.target.q.value, page: '' }); });
  main.querySelectorAll('[data-filter]').forEach((s) => s.addEventListener('change', () => go({ ...params, [s.dataset.filter]: s.value, page: '' })));
  main.querySelectorAll('tr[data-href]').forEach((tr) => tr.addEventListener('click', () => { location.hash = tr.dataset.href; }));
  if (mod.sortable && modPerm(mod, 'edit')) wireReorder(main, mod);
  main.querySelector('[data-evg]')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    toast('Buscando cursos na Escola Virtual.Gov…');
    try {
      const { data: results } = await aapi('/courses/sync', { method: 'POST' });
      const failed = results.filter((r) => !r.ok);
      toast(failed.length ? failed.map((r) => `${r.theme}: ${r.status}`).join(' · ') : `Cursos atualizados (${results.length} temas).`, failed.length > 0);
      listView(main, mod, params);
    } catch (err) { toast(err.message, true); e.target.disabled = false; }
  });
  main.querySelector('[data-sine]')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    toast('Lendo as páginas do SINE…');
    try {
      const { data: results } = await aapi('/sine/sync', { method: 'POST' });
      toast(results.map((r) => `${r.city}: ${r.status}`).join(' · '), results.some((r) => !r.ok));
      listView(main, mod, params);
    } catch (err) { toast(err.message, true); e.target.disabled = false; }
  });
}

function wireReorder(main, mod) {
  const tbody = main.querySelector('[data-tbody]');
  if (!tbody) return;
  let dragged = null;
  tbody.addEventListener('dragstart', (e) => { dragged = e.target.closest('tr'); dragged.classList.add('dragging'); });
  tbody.addEventListener('dragend', async () => {
    dragged?.classList.remove('dragging');
    dragged = null;
    try {
      await aapi(`/m/${mod.key}/reorder`, { method: 'POST', body: { ids: [...tbody.querySelectorAll('tr')].map((t) => Number(t.dataset.id)) } });
      toast('Ordem salva — já vale no site.');
    } catch (err) { toast(err.message, true); }
  });
  tbody.addEventListener('dragover', (e) => {
    e.preventDefault();
    const over = e.target.closest('tr');
    if (!dragged || !over || over === dragged) return;
    const after = e.clientY > over.getBoundingClientRect().top + over.offsetHeight / 2;
    over.parentNode.insertBefore(dragged, after ? over.nextSibling : over);
  });
}

// ---------------- Form ----------------
function readonlyTpl(f, v, wrap) {
  if (f.type === 'files') {
    return wrap(v && v.length ? html`<div class="media-list">${v.map((x) => html`<a class="it" href="${safeHref(x.url)}" target="_blank" rel="noopener">${/\.(webp|jpe?g|png|img)$/i.test(x.url) ? html`<img src="${safeHref(x.url)}" alt="">` : html`<div class="ph">${ic('file')}</div>`}<span>${x.name}</span></a>`)}</div>`
      : html`<p class="muted" style="margin:0">Nenhum anexo</p>`);
  }
  const shown = f.type === 'bool' ? (v ? 'Sim' : 'Não') : v;
  return wrap(html`<div class="input" style="background:#F8F9FC;white-space:pre-line;min-height:auto">${shown || html`<span class="muted">—</span>`}</div>`);
}

function fieldTpl(f, r) {
  if (f.hidden) return '';
  const v = r[f.name];
  const id = `f-${f.name}`;
  const label = html`<label for="${id}">${f.label}${f.required ? html` <span class="req">*</span>` : ''}</label>`;
  const span = html`<span class="lbl">${f.label}${f.required ? html` <span class="req">*</span>` : ''}</span>`;
  const help = f.help ? html`<small>${f.help}</small>` : '';
  const wide = ['richtext', 'textarea', 'images', 'files', 'blocks'].includes(f.type) || ['title', 'name', 'summary'].includes(f.name);
  const wrap = (inner, lbl = label) => html`<div class="field ${wide ? 'full' : ''}" data-field="${f.name}">${lbl}${inner}${help}</div>`;
  if (f.readonly) return readonlyTpl(f, v, (inner) => wrap(inner, span));
  switch (f.type) {
    case 'textarea': return wrap(html`<textarea id="${id}" name="${f.name}" ${f.max ? html`maxlength="${f.max}"` : ''}>${v || ''}</textarea>`);
    case 'richtext': return wrap(richText(f.name, v), span);
    case 'bool': return html`<div class="field" data-field="${f.name}"><label class="switch"><input type="checkbox" name="${f.name}" ${v ? 'checked' : ''}> ${f.label}</label>${help}</div>`;
    case 'select': return wrap(html`<select id="${id}" name="${f.name}">${f.required ? '' : html`<option value="">—</option>`}${f.options.map((o) => html`<option value="${o.value}" ${v === o.value ? 'selected' : ''}>${o.label}</option>`)}</select>`);
    case 'user': return wrap(html`<select id="${id}" name="${f.name}"><option value="">Ninguém</option>${A.meta.users.map((u) => html`<option value="${u.id}" ${v === u.id ? 'selected' : ''}>${u.name}</option>`)}</select>`);
    case 'date': return wrap(html`<input id="${id}" type="date" name="${f.name}" value="${v || ''}">`);
    case 'datetime': return wrap(html`<input id="${id}" type="datetime-local" name="${f.name}" value="${v || ''}">`);
    case 'number': return wrap(html`<input id="${id}" type="number" step="any" name="${f.name}" value="${v ?? ''}">`);
    case 'tags': return wrap(html`<input id="${id}" name="${f.name}" value="${(v || []).join(', ')}" placeholder="separe por vírgulas">`);
    case 'image': return wrap(mediaField(f.name, v, 'image'), span);
    case 'file': return wrap(mediaField(f.name, v, 'file'), span);
    case 'images': return wrap(mediaList(f.name, v, 'image'), span);
    case 'files': return wrap(mediaList(f.name, v, 'file'), span);
    case 'blocks': return wrap(blocksEditor(f.name, v), span);
    case 'icon': return wrap(html`<div class="row"><select id="${id}" name="${f.name}" style="max-width:240px">${ICON_NAMES.map((n) => html`<option ${v === n ? 'selected' : ''}>${n}</option>`)}</select><span data-icon-prev>${ic(v || 'dots')}</span></div>`);
    case 'slug': return wrap(html`<input id="${id}" name="slug" value="${v || ''}" placeholder="gerada automaticamente">`);
    default: return wrap(html`<input id="${id}" name="${f.name}" value="${v ?? ''}" ${f.type === 'url' ? 'inputmode="url"' : ''} ${f.type === 'phone' ? 'inputmode="tel"' : ''} ${f.max ? html`maxlength="${f.max}"` : ''} ${f.suggest ? html`list="dl-${f.name}"` : ''}>${f.suggest ? html`<datalist id="dl-${f.name}"></datalist>` : ''}`);
  }
}

function collect(form, mod) {
  const out = {};
  for (const f of mod.fields) {
    if (f.readonly) continue;
    if (f.type === 'richtext') out[f.name] = readRichText(form, f.name);
    else if (f.type === 'image' || f.type === 'file') out[f.name] = form.querySelector(`[data-media="${f.name}"]`)?.dataset.value || '';
    else if (f.type === 'images' || f.type === 'files') out[f.name] = readMediaList(form, f.name);
    else if (f.type === 'blocks') out[f.name] = readBlocks(form, f.name);
    else if (f.type === 'bool') out[f.name] = form.elements[f.name]?.checked ? 1 : 0;
    else if (f.type === 'tags') out[f.name] = (form.elements[f.name]?.value || '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (f.type === 'slug') out.slug = form.elements.slug?.value || '';
    else if (form.elements[f.name]) out[f.name] = form.elements[f.name].value;
  }
  return out;
}

const blankRecord = (mod) => Object.fromEntries(mod.fields.map((f) => [f.name, f.default !== undefined ? f.default : (['images', 'files', 'blocks', 'tags'].includes(f.type) ? [] : '')]));
const ASIDE = ['status', 'featured', 'publish_at', 'priority', 'assigned_to', 'visibility'];

export async function formView(main, mod, id) {
  const isNew = id === 'novo';
  const r = isNew ? blankRecord(mod) : (await aapi(`/m/${mod.key}/${id}`)).data;
  const editable = isNew ? modPerm(mod, 'create') : modPerm(mod, 'edit');
  const statusField = mod.fields.find((f) => f.name === 'status');
  const hasDraft = statusField && statusField.options.some((o) => o.value === 'draft');
  const mainFields = mod.fields.filter((f) => !ASIDE.includes(f.name));
  const asideFields = mod.fields.filter((f) => ASIDE.includes(f.name));
  const title = isNew ? `${mod.fem ? 'Nova' : 'Novo'} ${mod.singular.toLowerCase()}` : (r[mod.fields[0].name] || mod.singular);
  setTitle(title);
  const publicUrl = !isNew && PUBLIC_URL[mod.key] && r.status === 'published' ? PUBLIC_URL[mod.key](r) : '';

  render(main, html`
    <div class="card-h"><div><a href="#/m/${mod.key}" class="muted" style="text-decoration:none;display:inline-flex;gap:6px;align-items:center">${ic('back')} ${mod.label}</a><h1 style="margin-top:6px">${title}</h1></div>
      <div class="row">${publicUrl ? html`<a class="btn" href="${publicUrl}" target="_blank" rel="noopener">${ic('eye')} Ver no site</a>` : ''}</div></div>
    ${r.is_demo ? html`<div class="banner">${ic('alert')}<p>Este é um <strong>conteúdo de exemplo</strong>. Edite com informações reais ou exclua.</p></div>` : ''}
    ${statusField && !can(mod.key, 'publish') ? html`<div class="banner info">${ic('lock')}<p>Seu perfil cria e edita, mas a publicação depende de um editor ou administrador.</p></div>` : ''}
    <form data-form novalidate>
      <div class="form-grid ${asideFields.length || !isNew ? 'with-aside' : ''}">
        <div class="card"><div class="fields two">${mainFields.map((f) => fieldTpl(f, r))}</div></div>
        ${asideFields.length || !isNew ? html`<div class="form-aside">
          ${asideFields.length ? html`<div class="card"><h2>${mod.key === 'tickets' ? 'Atendimento' : 'Publicação'}</h2><div class="fields">${asideFields.map((f) => fieldTpl(f, r))}</div></div>` : ''}
          ${mod.key === 'tickets' && !isNew ? html`<div class="card" data-ticket-extra><div class="boot"><div class="spinner"></div></div></div>` : ''}
          ${!isNew ? html`<div class="card"><h2>Histórico de alterações</h2><div data-revs class="muted">Carregando…</div>
            <p class="muted" style="font-size:.8rem;margin:10px 0 0">Criado em ${fmtDT(r.created_at)} · atualizado em ${fmtDT(r.updated_at)}</p></div>` : ''}
        </div>` : ''}
      </div>
      <div class="actions-bar">
        ${!isNew && modPerm(mod, 'delete') ? html`<button type="button" class="btn btn-danger" data-del>${ic('trash')} Excluir</button>` : ''}
        <span class="sp"></span>
        <a class="btn" href="#/m/${mod.key}">Cancelar</a>
        ${editable && hasDraft ? html`<button type="submit" class="btn" data-status="draft">Salvar rascunho</button>` : ''}
        ${editable ? html`<button type="submit" class="btn btn-primary" data-status="">${ic('check')} Salvar</button>` : ''}
      </div>
    </form>`);

  const form = main.querySelector('[data-form]');
  wireBlocks(form, r);
  wireRichText(form, r);
  wireMediaFields(form);
  wireMediaLists(form);
  form.querySelectorAll('[name="icon"]').forEach((s) => s.addEventListener('change', () => { s.parentElement.querySelector('[data-icon-prev]').innerHTML = icon(s.value); }));
  mod.fields.filter((f) => f.suggest).forEach(async (f) => {
    const { data } = await aapi(`/m/${mod.key}/suggest/${f.name}`);
    const dl = form.querySelector(`#dl-${f.name}`);
    if (dl) render(dl, html`${data.map((v) => html`<option value="${v}">`)}`);
  });

  let submitStatus = '';
  form.querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', () => { submitStatus = b.dataset.status; }));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = collect(form, mod);
    if (submitStatus === 'draft') body.status = 'draft';
    form.querySelectorAll('.field.err').forEach((x) => x.classList.remove('err'));
    const btns = form.querySelectorAll('.actions-bar button');
    btns.forEach((b) => { b.disabled = true; });
    try {
      const res = isNew ? await aapi(`/m/${mod.key}`, { method: 'POST', body }) : await aapi(`/m/${mod.key}/${id}`, { method: 'PUT', body });
      const saved = res.data;
      if (body.status && saved.status !== body.status) toast('Salvo, mas aguardando aprovação de um editor para publicar.', true);
      else if (saved.status === 'published' && saved.publish_at && saved.publish_at > localNow()) toast(`Agendado: entra no site em ${fmtDT(saved.publish_at)}.`);
      else toast(['published', 'approved'].includes(saved.status) ? 'Salvo e publicado — já está no site.' : 'Salvo com sucesso.');
      if (isNew) location.hash = `#/m/${mod.key}/${saved.id}`; else formView(main, mod, id);
    } catch (err) {
      toast(err.message, true);
      if (err.field) { const fe = form.querySelector(`[data-field="${err.field}"]`); fe?.classList.add('err'); fe?.scrollIntoView({ block: 'center' }); }
      btns.forEach((b) => { b.disabled = false; });
    }
  });
  form.querySelector('[data-del]')?.addEventListener('click', async () => {
    if (!await confirmBox(`Excluir “${title}”?`, { ok: 'Excluir', danger: true, detail: 'O registro sai do site imediatamente. Uma cópia fica no histórico para auditoria.' })) return;
    try { await aapi(`/m/${mod.key}/${id}`, { method: 'DELETE' }); toast('Excluído.'); location.hash = `#/m/${mod.key}`; } catch (err) { toast(err.message, true); }
  });
  if (!isNew) {
    loadRevisions(main, mod, id).catch(() => {});
    if (mod.key === 'tickets') loadTicketExtra(main, id);
  }
}

async function loadRevisions(main, mod, id) {
  const box = main.querySelector('[data-revs]');
  const { data } = await aapi(`/m/${mod.key}/${id}/revisions`);
  render(box, data.length ? html`<ul class="timeline">${data.slice(0, 8).map((rv) => html`<li>${rv.user_name}<small>${fmtDT(rv.at)}</small>
      ${modPerm(mod, 'edit') ? html`<button type="button" class="btn btn-sm btn-ghost" data-restore="${rv.id}">Restaurar esta versão</button>` : ''}</li>`)}</ul>`
    : html`<span>Nenhuma alteração anterior.</span>`);
  box.querySelectorAll('[data-restore]').forEach((b) => b.addEventListener('click', async () => {
    if (!await confirmBox('Restaurar esta versão?', { detail: 'O conteúdo atual também fica salvo no histórico.' })) return;
    try {
      await aapi(`/m/${mod.key}/${id}/restore/${b.dataset.restore}`, { method: 'POST' });
      toast('Versão restaurada.');
      formView(main, mod, id);
    } catch (err) { toast(err.message, true); }
  }));
}

async function loadTicketExtra(main, id) {
  const box = main.querySelector('[data-ticket-extra]');
  const draw = async () => {
    const { data } = await aapi(`/tickets/${id}/timeline`);
    render(box, html`<h2>Observações internas</h2>
      ${can('tickets', 'edit') ? html`<div class="field"><textarea data-note placeholder="Visível apenas para a equipe" style="min-height:80px"></textarea><button type="button" class="btn btn-sm btn-primary" data-add-note>${ic('chat')} Registrar observação</button></div>` : ''}
      <ul class="feed">${data.notes.map((n) => html`<li><div><b>${n.user_name}</b> <small>${fmtDT(n.at)}</small><div style="white-space:pre-line">${n.note}</div></div></li>`)}</ul>
      <h2 class="mt">Linha do tempo</h2>
      <ul class="timeline">${data.history.map((h) => html`<li>${h.change}<small>${h.user_name} · ${fmtDT(h.at)}</small></li>`)}</ul>`);
    box.querySelector('[data-add-note]')?.addEventListener('click', async () => {
      const note = box.querySelector('[data-note]').value.trim();
      if (!note) return;
      try { await aapi(`/tickets/${id}/notes`, { method: 'POST', body: { note } }); toast('Observação registrada.'); draw(); } catch (err) { toast(err.message, true); }
    });
  };
  draw().catch((err) => render(box, html`<p>${err.message}</p>`));
}
