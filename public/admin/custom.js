import { A, html, ic, render, toast, aapi, can, fmtDT, setTitle, confirmBox, modal } from './core.js';
import { richText, wireRichText, readRichText, mediaField, wireMediaFields } from './editors.js';

const get = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const set = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };

// [path, label, type, help]
const TABS = [
  ['Identidade', [
    ['identity.councilorName', 'Nome do vereador', 'text'], ['identity.role', 'Cargo', 'text'],
    ['identity.portalName', 'Nome do portal', 'text'], ['identity.slogan', 'Slogan', 'text'],
    ['identity.city', 'Município', 'text'], ['identity.state', 'UF', 'text'], ['identity.party', 'Partido (opcional)', 'text'],
    ['identity.logo', 'Logotipo (fundo escuro)', 'image', 'SVG ou PNG transparente, com texto claro.'], ['identity.photo', 'Fotografia oficial', 'image'],
  ]],
  ['Cores e fonte', [
    ['theme.primary', 'Azul principal', 'color'], ['theme.secondary', 'Azul secundário', 'color'], ['theme.accent', 'Destaque (amarelo)', 'color'],
    ['theme.text', 'Texto sobre fundo escuro', 'color'], ['theme.muted', 'Texto de apoio', 'color'],
    ['theme.font', 'Tipografia', 'font'], ['theme.radius', 'Arredondamento dos cantos (px)', 'range'],
  ]],
  ['Banner principal', [
    ['hero.kicker', 'Selo acima do título', 'text'], ['hero.title', 'Título', 'text'], ['hero.highlight', 'Título em destaque (amarelo)', 'text'],
    ['hero.subtitle', 'Descrição', 'textarea'],
    ['hero.background', 'Imagem do banner (desktop)', 'image', 'Imagem aérea da cidade, idealmente 1920×1080.'],
    ['hero.backgroundMobile', 'Imagem do banner (celular)', 'image', 'Recorte vertical/centralizado para telas pequenas.'],
    ['hero.photo', 'Foto recortada do vereador (PNG transparente)', 'image', 'Use quando o banner não tiver a foto embutida.'],
    ['hero.primaryButton.label', 'Botão principal — texto', 'text'], ['hero.primaryButton.url', 'Botão principal — destino', 'text'],
    ['hero.secondaryButton.label', 'Botão secundário — texto', 'text'], ['hero.secondaryButton.url', 'Botão secundário — destino', 'text'],
    ['hero.showBackground', 'Mostrar imagem do banner', 'bool'], ['hero.showPhoto', 'Mostrar foto recortada', 'bool'],
    ['hero.showMap', 'Mostrar mapa ilustrativo (radar)', 'bool'],
    ['announcement.enabled', 'Mostrar faixa de aviso no topo', 'bool'], ['announcement.text', 'Texto do aviso', 'text'], ['announcement.url', 'Link do aviso', 'text'],
  ]],
  ['Página inicial', 'sections'],
  ['Quem sou', [
    ['about.photo', 'Fotografia', 'image'], ['about.fullName', 'Nome completo', 'text'], ['about.headline', 'Subtítulo', 'text'],
    ['about.bio', 'Biografia', 'rich'], ['about.story', 'História pessoal', 'rich'], ['about.education', 'Formação', 'rich'],
    ['about.experience', 'Experiência profissional', 'rich'], ['about.trajectory', 'Trajetória política', 'rich'],
    ['about.values', 'Valores e compromissos', 'list:title,text'], ['about.timeline', 'Linha do tempo', 'list:year,title,text'],
  ]],
  ['Contato e redes', [
    ['contact.whatsapp', 'WhatsApp', 'text'], ['contact.phone', 'Telefone', 'text'], ['contact.email', 'E-mail', 'text'],
    ['contact.address', 'Endereço do gabinete', 'text'], ['contact.hours', 'Horário de atendimento', 'text'], ['contact.mapsUrl', 'Link do Google Maps', 'text'],
    ['contact.whatsappMessage', 'Mensagem inicial do WhatsApp', 'text'],
    ['social.instagram', 'Instagram (URL)', 'text'], ['social.facebook', 'Facebook (URL)', 'text'], ['social.youtube', 'YouTube (URL)', 'text'],
    ['social.tiktok', 'TikTok (URL)', 'text'], ['social.x', 'X / Twitter (URL)', 'text'],
    ['social.instagramFeed', 'Últimos posts do Instagram — link do perfil (os posts aparecem sozinhos no site)', 'text'],
    ['map.centerLat', 'Centro do mapa — latitude', 'number'], ['map.centerLng', 'Centro do mapa — longitude', 'number'], ['map.zoom', 'Zoom do mapa (3–19)', 'number'],
  ]],
  ['Rodapé e SEO', [
    ['footer.text', 'Texto do rodapé', 'textarea'], ['footer.showLinks', 'Mostrar links oficiais no rodapé', 'bool'],
    ['seo.title', 'Título para buscadores', 'text', 'Até ~60 caracteres.'], ['seo.description', 'Descrição para buscadores', 'textarea', 'Até ~160 caracteres.'],
    ['seo.keywords', 'Palavras-chave', 'text'], ['seo.ogImage', 'Imagem de compartilhamento (1200×630)', 'image'],
  ]],
  ['Privacidade (LGPD)', [['privacy.policy', 'Política de privacidade', 'rich'], ['privacy.cookieNotice', 'Aviso de cookies', 'textarea']]],
];

const SECTION_NAMES = {
  shortcuts: 'Atalhos de serviços', mandate: 'Ação em destaque', news: 'Notícias', map: 'Mapa da cidade', jobs: 'Vagas de emprego', courses: 'Cursos gratuitos',
  businesses: 'Comércio local', social: 'Redes sociais', about: 'Quem sou', cta: 'Chamada para denúncia',
};

function fieldTpl([path, label, type, help], s) {
  const v = get(s, path);
  const id = `s-${path.replace(/\./g, '-')}`;
  const wrap = (inner, full = false) => html`<div class="field ${full ? 'full' : ''}"><label for="${id}">${label}</label>${inner}${help ? html`<small>${help}</small>` : ''}</div>`;
  switch (type) {
    case 'textarea': return wrap(html`<textarea id="${id}" data-p="${path}">${v || ''}</textarea>`, true);
    case 'rich': return html`<div class="field full"><span class="lbl">${label}</span>${richText(path, v)}</div>`;
    case 'image': return html`<div class="field"><span class="lbl">${label}</span>${mediaField(path, v)}${help ? html`<small>${help}</small>` : ''}</div>`;
    case 'bool': return html`<div class="field"><label class="switch"><input type="checkbox" data-p="${path}" data-t="bool" ${v ? 'checked' : ''}> ${label}</label></div>`;
    case 'color': return wrap(html`<div class="color-row"><input type="color" value="${v}" data-sync="${id}" aria-label="${label}"><input id="${id}" data-p="${path}" value="${v}" maxlength="7"></div>`);
    case 'font': return wrap(html`<select id="${id}" data-p="${path}">${A.meta.fonts.map((f) => html`<option ${v === f ? 'selected' : ''}>${f}</option>`)}</select>`);
    case 'range': return wrap(html`<input id="${id}" type="range" min="0" max="16" data-p="${path}" data-t="number" value="${v}">`);
    case 'number': return wrap(html`<input id="${id}" type="number" step="any" data-p="${path}" data-t="number" value="${v}">`);
    default:
      if (type.startsWith('list:')) {
        const keys = type.slice(5).split(',');
        return html`<div class="field full" data-list="${path}" data-keys="${keys.join(',')}"><span class="lbl">${label}</span>
          <div data-rows>${(v || []).map((row) => listRow(keys, row))}</div>
          <button type="button" class="btn btn-sm" data-add-row style="justify-self:start">+ Adicionar</button></div>`;
      }
      return wrap(html`<input id="${id}" data-p="${path}" value="${v ?? ''}">`);
  }
}

const KEY_LABEL = { title: 'Título', text: 'Texto', year: 'Ano' };
const listRow = (keys, row = {}) => html`<div class="sec-row" data-row>
  <div class="grow" style="grid-template-columns:${keys.length === 3 ? '90px 1fr 1.4fr' : '1fr 1.6fr'}">${keys.map((k) => html`<input class="input" data-k="${k}" placeholder="${KEY_LABEL[k]}" value="${row[k] || ''}">`)}</div>
  <button type="button" class="icon-btn" data-rm-row aria-label="Remover">${ic('trash')}</button></div>`;

const sectionsTpl = (s) => html`<p class="muted">Ative, desative e reorganize as seções da página inicial. Desativar não apaga o conteúdo.</p>
  <div data-sections>${s.home.sections.map((x, i) => html`<div class="sec-row" data-key="${x.key}">
    <div style="display:grid;gap:2px"><button type="button" class="icon-btn" data-mv="${i}:-1" aria-label="Subir">${ic('up')}</button><button type="button" class="icon-btn" data-mv="${i}:1" aria-label="Descer">${ic('down')}</button></div>
    <div class="grow"><div><b>${SECTION_NAMES[x.key]}</b><label class="switch" style="margin-top:6px"><input type="checkbox" data-en ${x.enabled ? 'checked' : ''}> Visível</label></div>
      <div style="display:grid;gap:6px"><input class="input" data-title value="${x.title}" placeholder="Título"><input class="input" data-sub value="${x.subtitle}" placeholder="Subtítulo"></div></div>
  </div>`)}</div>`;

function collect(root, base) {
  const s = structuredClone(base);
  root.querySelectorAll('[data-p]').forEach((el) => {
    const v = el.dataset.t === 'bool' ? el.checked : el.dataset.t === 'number' ? Number(el.value) : el.value;
    set(s, el.dataset.p, v);
  });
  root.querySelectorAll('[data-media]').forEach((el) => { if (get(s, el.dataset.media) !== undefined) set(s, el.dataset.media, el.dataset.value || ''); });
  root.querySelectorAll('[data-rte]').forEach((el) => set(s, el.dataset.rte, readRichText(root, el.dataset.rte)));
  root.querySelectorAll('[data-list]').forEach((el) => {
    set(s, el.dataset.list, [...el.querySelectorAll('[data-row]')].map((r) => Object.fromEntries([...r.querySelectorAll('[data-k]')].map((i) => [i.dataset.k, i.value]))));
  });
  const secs = root.querySelector('[data-sections]');
  if (secs) {
    s.home.sections = [...secs.querySelectorAll('[data-key]')].map((r) => ({
      key: r.dataset.key, enabled: r.querySelector('[data-en]').checked, title: r.querySelector('[data-title]').value, subtitle: r.querySelector('[data-sub]').value,
    }));
  }
  return s;
}

export async function customizeView(main) {
  setTitle('Personalização do portal');
  let { data: { draft, status } } = await aapi('/settings');
  let tab = 0;
  const editable = can('customize', 'edit');

  const draw = () => {
    const [name, fields] = TABS[tab];
    render(main, html`
      <div class="card-h"><div><h1>Personalização do portal</h1><p class="muted" style="margin:0">Edite, pré-visualize e publique quando estiver pronto.</p></div>
        <div class="row"><a class="btn" href="#/m/menu">${ic('menu')} Menu</a><a class="btn" href="#/m/shortcuts">${ic('grid')} Atalhos</a><a class="btn" href="#/m/links">${ic('link')} Links oficiais</a></div></div>
      ${status.hasDraft ? html`<div class="banner">${ic('eye')}<p><strong>Há alterações não publicadas</strong> (salvas em ${fmtDT(status.updatedAt)}). O site continua mostrando a última versão publicada.</p>
        <button class="btn btn-sm" data-preview>${ic('eye')} Pré-visualizar</button>${can('customize', 'publish') ? html`<button class="btn btn-sm btn-primary" data-publish>Publicar agora</button>` : ''}</div>` : ''}
      <div class="tabs" role="tablist">${TABS.map(([t], i) => html`<button type="button" role="tab" aria-selected="${i === tab}" data-tab="${i}">${t}</button>`)}</div>
      <form class="card" data-cform>
        <h2>${name}</h2>
        ${fields === 'sections' ? sectionsTpl(draft) : html`<div class="fields two">${fields.map((f) => fieldTpl(f, draft))}</div>`}
        ${name === 'Cores e fonte' ? html`<div class="mt row" data-swatch></div>` : ''}
      </form>
      <div class="actions-bar">
        ${status.hasDraft && editable ? html`<button class="btn btn-danger" data-discard>Descartar rascunho</button>` : ''}
        <span class="sp"></span>
        ${editable ? html`<button class="btn" data-save>${ic('check')} Salvar rascunho</button><button class="btn" data-save-preview>${ic('eye')} Salvar e pré-visualizar</button>` : ''}
        ${can('customize', 'publish') ? html`<button class="btn btn-yellow" data-save-publish>${ic('sparkle')} Salvar e publicar</button>` : ''}
      </div>`);
    const form = main.querySelector('[data-cform]');
    wireRichText(form, Object.fromEntries([...form.querySelectorAll('[data-rte]')].map((el) => [el.dataset.rte, get(draft, el.dataset.rte)])));
    wireMediaFields(form);
    form.querySelectorAll('[data-sync]').forEach((c) => {
      const txt = form.querySelector(`#${c.dataset.sync}`);
      c.addEventListener('input', () => { txt.value = c.value.toUpperCase(); swatch(); });
      txt.addEventListener('input', () => { if (/^#[0-9a-f]{6}$/i.test(txt.value)) { c.value = txt.value; swatch(); } });
    });
    const swatch = () => {
      const el = form.querySelector('[data-swatch]');
      if (!el) return;
      const s = collect(form, draft);
      render(el, html`<div style="background:${s.theme.primary};color:${s.theme.text};padding:18px;border-radius:${s.theme.radius}px;font-family:'${s.theme.font}';min-width:260px">
        <small style="color:${s.theme.muted}">Prévia</small><div style="font-weight:800;font-size:1.3rem">Firme na luta, <span style="color:${s.theme.accent}">forte nas ações.</span></div>
        <span style="display:inline-block;margin-top:10px;background:${s.theme.accent};color:${s.theme.primary};padding:8px 14px;border-radius:${s.theme.radius}px;font-weight:700">Botão</span></div>`);
    };
    swatch();
    form.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.addRow !== undefined) {
        const list = b.closest('[data-list]');
        const tmp = document.createElement('div');
        render(tmp, listRow(list.dataset.keys.split(',')));
        list.querySelector('[data-rows]').appendChild(tmp.firstElementChild);
      }
      if (b.dataset.rmRow !== undefined) b.closest('[data-row]').remove();
      if (b.dataset.mv) {
        const row = b.closest('[data-key]');
        const d = Number(b.dataset.mv.split(':')[1]);
        const sib = d < 0 ? row.previousElementSibling : row.nextElementSibling;
        if (sib) { if (d < 0) sib.before(row); else sib.after(row); }
      }
    });
    main.querySelectorAll('[data-tab]').forEach((t) => t.addEventListener('click', () => { draft = collect(form, draft); tab = Number(t.dataset.tab); draw(); }));
    const save = async () => {
      const res = await aapi('/settings', { method: 'PUT', body: collect(form, draft) });
      ({ draft, status } = res.data);
      return true;
    };
    const run = (fn) => async () => { try { await fn(); } catch (err) { toast(err.message, true); } };
    main.querySelector('[data-save]')?.addEventListener('click', run(async () => { await save(); toast('Rascunho salvo. O site ainda não mudou.'); draw(); }));
    main.querySelector('[data-save-preview]')?.addEventListener('click', run(async () => { await save(); draw(); openPreview(); }));
    main.querySelector('[data-preview]')?.addEventListener('click', openPreview);
    const publish = run(async () => {
      if (!await confirmBox('Publicar as alterações no site?', { ok: 'Publicar', detail: 'Todos os visitantes passarão a ver a nova versão imediatamente.' })) return;
      status = (await aapi('/settings/publish', { method: 'POST' })).data;
      toast('Publicado! O site já está atualizado.');
      draw();
    });
    main.querySelector('[data-save-publish]')?.addEventListener('click', run(async () => { await save(); await publish(); }));
    main.querySelector('[data-publish]')?.addEventListener('click', publish);
    main.querySelector('[data-discard]')?.addEventListener('click', run(async () => {
      if (!await confirmBox('Descartar o rascunho?', { danger: true, ok: 'Descartar', detail: 'Volta para a versão publicada.' })) return;
      ({ draft, status } = (await aapi('/settings/discard', { method: 'POST' })).data);
      toast('Rascunho descartado.');
      draw();
    }));
  };
  draw();
}

function openPreview() {
  const m = modal(html`<header><h2>Pré-visualização (rascunho)</h2>
    <div class="row"><div class="device-toggle" role="group" aria-label="Dispositivo"><button type="button" data-w="100%" aria-pressed="true">${ic('layout')}</button><button type="button" data-w="390px" aria-pressed="false">${ic('install')}</button></div>
    <a class="btn btn-sm" href="/?preview=1" target="_blank" rel="noopener">${ic('external')} Nova aba</a><button class="icon-btn" data-close aria-label="Fechar">${ic('close')}</button></div></header>
    <div style="display:grid;place-items:center"><iframe class="preview-frame" src="/?preview=1" title="Pré-visualização do portal"></iframe></div>`);
  m.el.querySelector('.box').style.maxWidth = '1200px';
  m.el.querySelectorAll('[data-w]').forEach((b) => b.addEventListener('click', () => {
    m.el.querySelectorAll('[data-w]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    m.el.querySelector('iframe').style.width = b.dataset.w;
  }));
}
