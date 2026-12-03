// Rich-text editor, media fields and page-block editor used by the generic forms.
import { html, ic, render, esc, pickMedia, safeHref } from './core.js';

// ---------- Rich text (contenteditable + toolbar; HTML is sanitized again on the server) ----------
const RTE_TOOLS = [
  ['bold', 'B', 'Negrito'], ['italic', 'I', 'Itálico'], ['h2', 'H2', 'Título'], ['h3', 'H3', 'Subtítulo'],
  ['insertUnorderedList', '•', 'Lista'], ['insertOrderedList', '1.', 'Lista numerada'], ['blockquote', '❝', 'Citação'],
  ['link', 'link', 'Link'], ['image', 'image', 'Imagem'], ['removeFormat', '⌫', 'Limpar formatação'],
];

export function richText(name, value) {
  return html`<div class="rte" data-rte="${name}">
    <div class="rte-bar" role="toolbar" aria-label="Formatação">${RTE_TOOLS.map(([cmd, label, title]) => html`<button type="button" data-cmd="${cmd}" title="${title}" aria-label="${title}">${label === 'link' || label === 'image' ? ic(label) : label}</button>`)}</div>
    <div class="rte-area" contenteditable="true" role="textbox" aria-multiline="true"></div>
  </div>`;
}

export function wireRichText(root, values) {
  root.querySelectorAll('[data-rte]').forEach((box) => {
    if (box.dataset.wired) return; // block editors wire their own instances first
    box.dataset.wired = '1';
    const area = box.querySelector('.rte-area');
    area.innerHTML = values[box.dataset.rte] || '';
    box.querySelector('.rte-bar').addEventListener('mousedown', (e) => e.preventDefault());
    box.querySelector('.rte-bar').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-cmd]');
      if (!b) return;
      const cmd = b.dataset.cmd;
      area.focus();
      if (cmd === 'h2' || cmd === 'h3' || cmd === 'blockquote') document.execCommand('formatBlock', false, cmd);
      else if (cmd === 'link') {
        const url = prompt('Endereço do link (https://…)');
        if (url && /^(https?:\/\/|\/|mailto:|tel:)/i.test(url)) document.execCommand('createLink', false, url);
      } else if (cmd === 'image') {
        const sel = window.getSelection();
        const range = sel.rangeCount ? sel.getRangeAt(0) : null;
        const [img] = await pickMedia({ kind: 'image' });
        if (!img) return;
        area.focus();
        if (range) { sel.removeAllRanges(); sel.addRange(range); }
        document.execCommand('insertHTML', false, `<img src="${esc(img.url)}" alt="${esc(img.name || '')}">`);
      } else document.execCommand(cmd, false, null);
    });
    // Paste as plain text to avoid bringing foreign styles from Word/sites.
    area.addEventListener('paste', (e) => {
      e.preventDefault();
      const text = (e.clipboardData || window.clipboardData).getData('text/plain');
      document.execCommand('insertText', false, text);
    });
  });
}

export const readRichText = (root, name) => {
  const el = root.querySelector(`[data-rte="${name}"] .rte-area`);
  if (!el) return undefined;
  const v = el.innerHTML.trim();
  return v === '<br>' ? '' : v;
};

// ---------- Single image / file ----------
export function mediaField(name, value, kind = 'image') {
  return html`<div class="media-field" data-media="${name}" data-kind="${kind}" data-value="${value || ''}">
    <div class="prev">${value ? (kind === 'image' ? html`<img src="${safeHref(value)}" alt="">` : ic('file')) : ic(kind === 'image' ? 'image' : 'file')}</div>
    <div class="row">
      <button type="button" class="btn btn-sm" data-pick>${ic('upload')} ${value ? 'Trocar' : 'Escolher'}</button>
      ${value ? html`<button type="button" class="btn btn-sm btn-danger" data-clear>${ic('trash')} Remover</button><a class="btn btn-sm btn-ghost" href="${safeHref(value)}" target="_blank" rel="noopener">${ic('external')}</a>` : ''}
    </div>
  </div>`;
}

function wireMediaBox(box, onChange) {
  if (box.dataset.wired) return;
  box.dataset.wired = '1';
  const set = (v) => {
    const tmp = document.createElement('div');
    render(tmp, mediaField(box.dataset.media, v, box.dataset.kind));
    const fresh = tmp.firstElementChild;
    box.replaceWith(fresh);
    wireMediaBox(fresh, onChange);
    onChange?.();
  };
  box.querySelector('[data-pick]')?.addEventListener('click', async () => {
    const [f] = await pickMedia({ kind: box.dataset.kind === 'image' ? 'image' : '' });
    if (f) set(f.url);
  });
  box.querySelector('[data-clear]')?.addEventListener('click', () => set(''));
}

export function wireMediaFields(root, onChange) {
  root.querySelectorAll('[data-media]').forEach((box) => wireMediaBox(box, onChange));
}

// ---------- Multiple images / files ----------
export function mediaList(name, items, kind = 'image') {
  return html`<div data-mlist="${name}" data-kind="${kind}">
    <div class="media-list">${(items || []).map((it, i) => html`<div class="it" draggable="true" data-i="${i}" data-url="${it.url}" data-name="${it.name || ''}">
      ${kind === 'image' ? html`<img src="${safeHref(it.url)}" alt="">` : html`<div class="ph">${ic('file')}</div>`}
      <span title="${it.name}">${it.name || 'arquivo'}</span><button type="button" data-rm="${i}" aria-label="Remover">${ic('close')}</button></div>`)}</div>
    <button type="button" class="btn btn-sm" data-add style="margin-top:8px">${ic('upload')} Adicionar ${kind === 'image' ? 'imagens' : 'arquivos'}</button>
  </div>`;
}

export function readMediaList(root, name) {
  const box = root.querySelector(`[data-mlist="${name}"]`);
  if (!box) return undefined;
  return [...box.querySelectorAll('.it')].map((el) => ({ url: el.dataset.url, name: el.dataset.name }));
}

export function wireMediaLists(root) {
  root.querySelectorAll('[data-mlist]').forEach((box) => {
    if (box.dataset.wired) return;
    box.dataset.wired = '1';
    const redraw = (items) => {
      const tmp = document.createElement('div');
      render(tmp, mediaList(box.dataset.mlist, items, box.dataset.kind));
      const fresh = tmp.firstElementChild;
      box.replaceWith(fresh);
      wireMediaLists(fresh.parentElement);
    };
    const current = () => readMediaList(box.parentElement, box.dataset.mlist);
    box.querySelector('[data-add]').addEventListener('click', async () => {
      const picked = await pickMedia({ multiple: true, kind: box.dataset.kind === 'image' ? 'image' : '' });
      if (picked.length) redraw([...current(), ...picked]);
    });
    box.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => redraw(current().filter((_, i) => i !== Number(b.dataset.rm)))));
    // Drag to reorder
    let from = null;
    box.querySelectorAll('.it').forEach((it) => {
      it.addEventListener('dragstart', () => { from = Number(it.dataset.i); });
      it.addEventListener('dragover', (e) => e.preventDefault());
      it.addEventListener('drop', (e) => {
        e.preventDefault();
        const to = Number(it.dataset.i);
        if (from === null || from === to) return;
        const arr = current();
        const [moved] = arr.splice(from, 1);
        arr.splice(to, 0, moved);
        redraw(arr);
      });
    });
  });
}

// ---------- Page builder (blocks) ----------
const BLOCKS = {
  text: 'Texto', image: 'Imagem', video: 'Vídeo (YouTube)', cta: 'Chamada com botão', cards: 'Cartões', quote: 'Citação',
};

function blockBody(b, i) {
  const f = (k, label, tpl) => html`<div class="field"><label>${label}</label>${tpl || html`<input data-b="${i}" data-k="${k}" value="${b[k] || ''}">`}</div>`;
  switch (b.type) {
    case 'text': return html`${f('title', 'Título (opcional)')}<div class="field"><span class="lbl">Texto</span>${richText(`block-${i}`, b.body)}</div>`;
    case 'image': return html`<div class="field"><span class="lbl">Imagem</span>${mediaField(`block-img-${i}`, b.image)}</div>${f('title', 'Legenda')}`;
    case 'video': return html`${f('title', 'Título')}${f('url', 'Link do YouTube')}`;
    case 'cta': return html`${f('title', 'Título')}${f('body', 'Texto')}${f('button', 'Texto do botão')}${f('url', 'Destino do botão')}`;
    case 'quote': return f('body', 'Citação', html`<textarea data-b="${i}" data-k="body">${b.body || ''}</textarea>`);
    case 'cards': return html`${f('title', 'Título da seção')}
      ${(b.items || []).map((it, j) => html`<div class="card" style="padding:10px"><div class="fields two">
        <div class="field"><label>Título do cartão ${j + 1}</label><input data-b="${i}" data-item="${j}" data-k="title" value="${it.title}"></div>
        <div class="field"><label>Link (opcional)</label><input data-b="${i}" data-item="${j}" data-k="url" value="${it.url}"></div>
        <div class="field full"><label>Texto</label><input data-b="${i}" data-item="${j}" data-k="text" value="${it.text}"></div></div>
        <button type="button" class="btn btn-sm btn-danger" data-rm-item="${i}:${j}">${ic('trash')} Remover cartão</button></div>`)}
      <button type="button" class="btn btn-sm" data-add-item="${i}">${ic('grid')} Adicionar cartão</button>`;
    default: return '';
  }
}

export function blocksEditor(name, blocks) {
  return html`<div data-blocks="${name}">
    ${(blocks || []).map((b, i) => html`<div class="block-item" data-i="${i}">
      <header><span class="pill navy">${BLOCKS[b.type]}</span><b>${b.title || ''}</b>
        <button type="button" class="icon-btn" data-move="${i}:-1" aria-label="Subir">${ic('up')}</button>
        <button type="button" class="icon-btn" data-move="${i}:1" aria-label="Descer">${ic('down')}</button>
        <button type="button" class="icon-btn" data-del="${i}" aria-label="Excluir seção">${ic('trash')}</button></header>
      <div class="body">${blockBody(b, i)}</div></div>`)}
    <div class="row">${Object.entries(BLOCKS).map(([k, l]) => html`<button type="button" class="btn btn-sm" data-new="${k}">+ ${l}</button>`)}</div>
  </div>`;
}

export function readBlocks(root, name) {
  const box = root.querySelector(`[data-blocks="${name}"]`);
  if (!box) return undefined;
  const blocks = JSON.parse(box.dataset.state || '[]');
  box.querySelectorAll('[data-b][data-k]').forEach((el) => {
    const b = blocks[Number(el.dataset.b)];
    if (!b) return;
    if (el.dataset.item !== undefined) b.items[Number(el.dataset.item)][el.dataset.k] = el.value;
    else b[el.dataset.k] = el.value;
  });
  blocks.forEach((b, i) => {
    if (b.type === 'text') b.body = readRichText(box, `block-${i}`) ?? b.body;
    if (b.type === 'image') { const m = box.querySelector(`[data-media="block-img-${i}"]`); if (m) b.image = m.dataset.value; }
  });
  return blocks;
}

export function wireBlocks(root, initial) {
  root.querySelectorAll('[data-blocks]').forEach((box) => {
    if (box.dataset.wired) return;
    box.dataset.wired = '1';
    box.dataset.state = JSON.stringify(initial[box.dataset.blocks] || []);
    const redraw = (blocks) => {
      const tmp = document.createElement('div');
      render(tmp, blocksEditor(box.dataset.blocks, blocks));
      const fresh = tmp.firstElementChild;
      box.replaceWith(fresh);
      wireBlocks(fresh.parentElement, { [box.dataset.blocks]: blocks });
    };
    const values = Object.fromEntries((initial[box.dataset.blocks] || []).map((b, i) => [`block-${i}`, b.body]));
    wireRichText(box, values);
    wireMediaFields(box);
    box.addEventListener('click', (e) => {
      const t = e.target.closest('button');
      if (!t || !box.contains(t)) return;
      const cur = readBlocks(box.parentElement, box.dataset.blocks);
      if (t.dataset.new) redraw([...cur, { type: t.dataset.new, title: '', body: '', image: '', url: '', button: '', items: t.dataset.new === 'cards' ? [{ title: '', text: '', url: '' }] : [] }]);
      else if (t.dataset.del) redraw(cur.filter((_, i) => i !== Number(t.dataset.del)));
      else if (t.dataset.move) {
        const [i, d] = t.dataset.move.split(':').map(Number);
        const j = i + d;
        if (j < 0 || j >= cur.length) return;
        [cur[i], cur[j]] = [cur[j], cur[i]];
        redraw(cur);
      } else if (t.dataset.addItem) { cur[Number(t.dataset.addItem)].items.push({ title: '', text: '', url: '' }); redraw(cur); }
      else if (t.dataset.rmItem) { const [i, j] = t.dataset.rmItem.split(':').map(Number); cur[i].items.splice(j, 1); redraw(cur); }
    });
  });
}
