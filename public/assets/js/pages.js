import {
  html, raw, ic, render, api, qs, safeHref, extAttrs, state, nav, fmtDate, demoTag, pager, debounce, toast, ytId,
  MANDATE_LABELS, PROGRESS, progressLabel, JOB_KIND, MODALITY, socialRow, instagramFeed,
} from './lib.js';
import { newsCard, newsRow, mandateItem, jobCard, courseCard, bizCard, postCard, progressBar, empty } from './cards.js';
import { mountMap } from './map.js';
import { bizRequestForm, wireBizForm } from './forms.js';

export const pageHero = (eyebrow, title, intro, crumbs = []) => html`<section class="page-hero">
  <div class="wrap">
    <nav class="crumbs" aria-label="Você está em"><a href="/">Início</a>${crumbs.map(([l, u]) => html`<span>/</span>${u ? html`<a href="${u}">${l}</a>` : html`<span>${l}</span>`}`)}</nav>
    <span class="eyebrow" style="margin-top:14px"><span class="tricolor"></span>${eyebrow}</span>
    <h1>${title}</h1>
    ${intro ? html`<p>${intro}</p>` : ''}
  </div>
</section>`;

const setTitle = (t) => { document.title = `${t} — ${state.site.settings.identity.councilorName}`; };
const setQuery = (params) => nav.go(`${location.pathname}${qs(params)}`, { replace: true });

/** Generic list page with search, chip filter and pagination kept in the URL. */
async function listPage(main, query, stale, cfg) {
  const params = Object.fromEntries(query.entries());
  const [list, chipsData] = await Promise.all([
    api(`${cfg.endpoint}${qs({ ...params, limit: cfg.limit || 12 })}`),
    cfg.chips ? cfg.chips() : Promise.resolve(null),
  ]);
  if (stale()) return;
  setTitle(cfg.title);
  const chipKey = cfg.chipKey;
  const chips = chipsData || [];
  render(main, html`${pageHero(cfg.eyebrow, cfg.title, cfg.intro, [[cfg.title]])}
    <div class="wrap page-body">
      ${cfg.before || ''}
      <div class="toolbar">
        <form class="search-input" data-search>${ic('search')}<input class="input" type="search" name="q" value="${params.q || ''}" placeholder="${cfg.placeholder || 'Buscar…'}" aria-label="Buscar"></form>
        ${cfg.extraFilters ? cfg.extraFilters(params) : ''}
      </div>
      ${chips.length ? html`<div class="chips" role="toolbar" aria-label="Filtrar">
        <button class="chip" type="button" data-chip="" aria-pressed="${!params[chipKey]}">Todos</button>
        ${chips.map((c) => html`<button class="chip" type="button" data-chip="${c.v}" aria-pressed="${params[chipKey] === String(c.v)}">${c.label || c.v}${c.n ? html` <span class="n">${c.n}</span>` : ''}</button>`)}
      </div>` : ''}
      <p class="hint" aria-live="polite">${list.meta.total} ${list.meta.total === 1 ? 'resultado' : 'resultados'}</p>
      ${list.data.length ? cfg.renderItems(list.data) : empty(cfg.empty || 'Nada por aqui ainda.')}
      ${pager(list.meta, (p) => setQuery({ ...params, page: p }))}
      ${cfg.after || ''}
    </div>`);
  const form = main.querySelector('[data-search]');
  const input = form.querySelector('input');
  form.addEventListener('submit', (e) => { e.preventDefault(); setQuery({ ...params, q: input.value.trim(), page: '' }); });
  input.addEventListener('input', debounce(() => { if (!input.value) setQuery({ ...params, q: '', page: '' }); }, 400));
  main.querySelectorAll('[data-chip]').forEach((b) => b.addEventListener('click', () => setQuery({ ...params, [chipKey]: b.dataset.chip, page: '' })));
  main.querySelectorAll('[data-filter]').forEach((sel) => sel.addEventListener('change', () => setQuery({ ...params, [sel.dataset.filter]: sel.value, page: '' })));
  cfg.after$?.(main);
}

// ---------------- Quem sou ----------------
export async function aboutView(main) {
  const s = state.site.settings;
  const a = s.about;
  const { data: photos } = await api('/gallery?album=Quem%20sou&limit=24');
  setTitle('Quem sou');
  const block = (title, body) => (body ? html`<div class="fact"><h3>${title}</h3><div class="prose">${raw(body)}</div></div>` : '');
  render(main, html`${pageHero(s.identity.role, a.fullName, a.headline, [['Quem sou']])}
    <div class="wrap page-body">
      <div class="about-teaser" style="align-items:start">
        ${a.photo ? html`<div class="portrait"><img src="${safeHref(a.photo)}" alt="${a.fullName}" width="600" height="750">
          <span class="badge">${s.identity.councilorName}<small>${s.identity.role} · ${s.identity.city} – ${s.identity.state}</small></span></div>` : ''}
        <div>
          <p class="quote">${s.identity.slogan}</p>
          ${a.bio ? html`<div class="prose">${raw(a.bio)}</div>` : empty('A biografia será publicada em breve.')}
        </div>
      </div>
      <div class="facts" style="margin-top:40px">
        ${block('História pessoal', a.story)}${block('Formação', a.education)}${block('Experiência profissional', a.experience)}${block('Trajetória política', a.trajectory)}
      </div>
      ${a.timeline.length ? html`<h2 style="margin-top:48px">Linha do tempo</h2><ol class="timeline light">${a.timeline.map((t) => html`<li class="tl-item"><span class="tl-dot"></span><div><span class="tag yellow">${t.year}</span><h3>${t.title}</h3>${t.text ? html`<p>${t.text}</p>` : ''}</div></li>`)}</ol>` : ''}
      ${a.values.length ? html`<h2 style="margin-top:48px">Valores e compromissos</h2><div class="values">${a.values.map((v) => html`<div class="value"><h3>${v.title}</h3><p>${v.text}</p></div>`)}</div>` : ''}
      ${photos.length ? html`<h2 style="margin-top:48px">Galeria</h2>${galleryGrid(photos)}` : ''}
    </div>`);
  wireGallery(main);
}

// ---------------- Mandato ----------------
export function mandateList(main, _p, query, stale) {
  return listPage(main, query, stale, {
    endpoint: '/mandate', title: 'Mandato e fiscalização', eyebrow: 'Trabalho legislativo',
    intro: 'Projetos de lei, requerimentos, indicações, ofícios e fiscalizações — com documentos e situação atualizada.',
    chipKey: 'type', chips: async () => Object.entries(MANDATE_LABELS).map(([v, [label]]) => ({ v, label })),
    placeholder: 'Buscar por título ou número…', empty: 'Nenhuma publicação encontrada com estes filtros.',
    extraFilters: (p) => html`<select class="input" data-filter="progress" aria-label="Situação"><option value="">Qualquer situação</option>${PROGRESS.map(([v, l]) => html`<option value="${v}" ${p.progress === v ? 'selected' : ''}>${l}</option>`)}</select>`,
    renderItems: (items) => html`<ol class="timeline light" style="max-width:820px">${items.map(mandateItem)}</ol>`,
    after: linksBox('camara'),
  });
}

function linksBox(group) {
  const links = state.site.links.filter((l) => !group || l.grp === group || l.grp === 'prefeitura');
  if (!links.length) return '';
  return html`<div class="aside-box" style="margin-top:32px"><h3>${ic('landmark')} Sistemas oficiais</h3><ul class="docs">${links.map((l) => html`<li><a href="${safeHref(l.url)}" target="_blank" rel="noopener noreferrer">${ic('external')} ${l.title}</a></li>`)}</ul></div>`;
}

export async function mandateDetail(main, [slug], _q, stale) {
  const { data } = await api(`/mandate/${encodeURIComponent(slug)}`);
  if (stale()) return;
  const m = data.item;
  setTitle(m.title);
  render(main, html`${pageHero((MANDATE_LABELS[m.type] || [])[1] || 'Mandato', m.title, m.description, [['Mandato', '/mandato'], [m.title]])}
    <div class="wrap page-body"><div class="two-col">
      <article>
        ${m.images.length ? html`<div class="article-cover"><img src="${safeHref(m.images[0].url)}" alt="${m.images[0].name || m.title}"></div>` : ''}
        ${m.content ? html`<div class="prose">${raw(m.content)}</div>` : ''}
        ${m.images.length > 1 ? html`<h2>Imagens</h2>${galleryGrid(m.images.slice(1).map((i) => ({ image: i.url, title: i.name })))}` : ''}
        ${shareBar(m.title)}
      </article>
      <aside>
        <div class="aside-box">
          <h3>Ficha</h3>
          <div class="meta" style="display:grid;gap:8px">
            <span>${ic('file')} ${(MANDATE_LABELS[m.type] || [])[1]}${m.number ? ` nº ${m.number}` : ''}</span>
            ${m.date ? html`<span>${ic('calendar')} ${fmtDate(m.date, { long: true })}</span>` : ''}
            ${m.category ? html`<span>${ic('grid')} ${m.category}</span>` : ''}
            ${demoTag(m)}
          </div>
          ${m.progress ? html`<div style="margin-top:14px" class="light"><strong>${progressLabel(m.progress)}</strong>${progressBar(m.progress)}</div>` : ''}
          ${m.external_url ? html`<a class="btn btn-navy btn-block" style="margin-top:16px" href="${safeHref(m.external_url)}" target="_blank" rel="noopener noreferrer">Ver no sistema oficial ${ic('external')}</a>` : ''}
        </div>
        ${m.documents.length ? html`<div class="aside-box"><h3>Documentos</h3><ul class="docs">${m.documents.map((d) => html`<li><a href="${safeHref(d.url)}" target="_blank" rel="noopener" download>${ic('download')} ${d.name || 'Documento'}</a></li>`)}</ul></div>` : ''}
      </aside>
    </div></div>`);
  wireGallery(main);
  wireShare(main);
}

// ---------------- Notícias ----------------
export function newsList(main, _p, query, stale) {
  return listPage(main, query, stale, {
    endpoint: '/news', title: 'Notícias da cidade', eyebrow: 'Notícias', intro: 'Acompanhe o que acontece em Santo Antônio da Barra e no mandato.',
    chipKey: 'category', chips: async () => (await api('/news-categories')).data,
    placeholder: 'Buscar notícias…', empty: 'Nenhuma notícia encontrada.',
    renderItems: (items) => html`<div class="grid grid-3">${items.map(newsCard)}</div>`,
  });
}

function shareBar(title) {
  const url = location.origin + location.pathname;
  const t = encodeURIComponent(title);
  const u = encodeURIComponent(url);
  return html`<div class="share"><strong>Compartilhar</strong>
    <a class="social-btn" href="https://wa.me/?text=${t}%20${u}" target="_blank" rel="noopener" aria-label="WhatsApp">${ic('whatsapp')}</a>
    <a class="social-btn" href="https://www.facebook.com/sharer/sharer.php?u=${u}" target="_blank" rel="noopener" aria-label="Facebook">${ic('facebook')}</a>
    <a class="social-btn" href="https://twitter.com/intent/tweet?text=${t}&url=${u}" target="_blank" rel="noopener" aria-label="X">${ic('xsocial')}</a>
    <button class="social-btn" type="button" data-copy="${url}" aria-label="Copiar link">${ic('copy')}</button>
    <button class="btn btn-navy btn-sm" type="button" data-native-share="${title}" hidden>${ic('share')} Enviar</button>
  </div>`;
}

function wireShare(main) {
  main.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); toast('Link copiado!'); } catch { toast('Não foi possível copiar.', true); }
  }));
  const ns = main.querySelector('[data-native-share]');
  if (ns && navigator.share) {
    ns.hidden = false;
    ns.addEventListener('click', () => navigator.share({ title: ns.dataset.nativeShare, url: location.href }).catch(() => {}));
  }
}

export async function newsDetail(main, [slug], _q, stale) {
  const { data } = await api(`/news/${encodeURIComponent(slug)}`);
  if (stale()) return;
  const n = data.item;
  setTitle(n.title);
  render(main, html`<section class="page-hero news-hero"><div class="wrap news-hero-grid${n.cover ? '' : ' no-cover'}">
      <div class="news-hero-text">
        <nav class="crumbs"><a href="/">Início</a><span>/</span><a href="/noticias">Notícias</a>${n.category ? html`<span>/</span><a href="/noticias?category=${encodeURIComponent(n.category)}">${n.category}</a>` : ''}</nav>
        ${n.category || n.featured ? html`<div class="meta">${n.featured ? html`<span class="tag yellow">Destaque</span>` : ''}${n.category ? html`<span class="tag">${n.category}</span>` : ''}</div>` : ''}
        <h1>${n.title}</h1>
        ${n.summary ? html`<p class="news-hero-summary">${n.summary}</p>` : ''}
        <div class="meta"><span>${ic('calendar')} ${fmtDate(n.publish_at, { long: true })}</span>${n.author ? html`<span>${ic('user')} ${n.author}</span>` : ''}${demoTag(n)}</div>
      </div>
      ${n.cover ? html`<figure class="news-hero-cover"><img src="${safeHref(n.cover)}" alt="${n.title}" width="1200" height="675" fetchpriority="high"></figure>` : ''}
    </div></section>
    <div class="wrap page-body news-body"><article class="news-article">
      <div class="prose">${raw(n.content || '')}</div>
      ${n.tags.length ? html`<div class="meta" style="margin-top:20px">${n.tags.map((t) => html`<span class="tag">#${t}</span>`)}</div>` : ''}
      ${shareBar(n.title)}
    </article>
    ${data.related.length ? html`<aside class="news-aside" aria-labelledby="related-title"><h2 id="related-title">Leia também</h2><div class="news-list">${data.related.map(newsRow)}</div><a class="link-arrow" href="/noticias">Todas as notícias ${ic('arrow')}</a></aside>` : ''}
    </div>`);
  wireShare(main);
}

// ---------------- Serviços ----------------
export async function servicesView(main) {
  const { site } = state;
  const { data: docs } = await api('/documents?limit=6');
  setTitle('Serviços');
  render(main, html`${pageHero('Serviços', 'Como posso te ajudar?', 'Canais diretos com o gabinete, oportunidades e informações úteis da cidade.', [['Serviços']])}
    <div class="wrap page-body">
      <div class="shortcuts">${site.shortcuts.map((x) => html`<a class="shortcut" href="${safeHref(x.url)}"${extAttrs(x.url)}><span class="ic">${ic(x.icon)}</span><span class="go">${ic('arrow')}</span><span><strong>${x.title}</strong>${x.subtitle ? html`<small>${x.subtitle}</small>` : ''}</span></a>`)}</div>
      <div class="grid grid-3" style="margin-top:28px">
        <a class="contact-card" href="/acompanhar"><span class="ic">${ic('search')}</span><span><strong>Acompanhar protocolo</strong><small>Veja a situação da sua solicitação</small></span></a>
        <a class="contact-card" href="/mapa"><span class="ic">${ic('map')}</span><span><strong>Mapa da cidade</strong><small>Escolas, saúde, praças e obras</small></span></a>
        <a class="contact-card" href="/documentos"><span class="ic">${ic('file')}</span><span><strong>Documentos</strong><small>Arquivos para download</small></span></a>
      </div>
      ${docs.length ? html`<h2 style="margin-top:40px">Documentos recentes</h2>${docList(docs)}` : ''}
      ${linksBox('')}
    </div>`);
}

const docList = (docs) => html`<ul class="docs">${docs.map((d) => html`<li><a href="${safeHref(d.file)}" target="_blank" rel="noopener">${ic('download')}<span>${d.title}${d.description ? html`<small>${d.description}</small>` : ''}</span>${demoTag(d)}</a></li>`)}</ul>`;

export function documentsView(main, _p, query, stale) {
  return listPage(main, query, stale, {
    endpoint: '/documents', title: 'Documentos', eyebrow: 'Transparência', intro: 'Relatórios, ofícios e arquivos públicos do mandato.',
    placeholder: 'Buscar documentos…', renderItems: docList, limit: 20,
  });
}

// ---------------- Empregos / Cursos ----------------
/** Transparency box: where SINE vacancies come from and when they were last read. */
function sineStatus(sources) {
  if (!sources || !sources.length) return '';
  return html`<details class="aside-box" style="margin-bottom:18px">
    <summary style="cursor:pointer;font-weight:700;display:flex;gap:8px;align-items:center">${ic('link')} Vagas do SINE importadas automaticamente</summary>
    <ul class="docs" style="margin-top:12px">${sources.map((s) => html`<li><a href="${safeHref(s.url)}" target="_blank" rel="noopener noreferrer">${ic('external')}
      <span>${s.city}<small>${s.last_sync ? `Atualizado em ${fmtDate(s.last_sync)} · ${String(s.last_status || '').replace(/^OK:\s*/, '')}` : 'Aguardando primeira sincronização'}</small></span></a></li>`)}</ul>
    <p class="hint" style="margin:10px 0 0">Fonte: postos SINE / Governo de Goiás. A candidatura é feita presencialmente no posto SINE ou Vapt Vupt.</p>
  </details>`;
}

export async function jobsView(main, _p, query, stale) {
  const { data: f } = await api('/jobs-filters');
  return listPage(main, query, stale, {
    endpoint: '/jobs', title: 'Vagas de emprego', eyebrow: 'Oportunidades',
    intro: 'Vagas do SINE de Rio Verde, Santo Antônio da Barra e Acreúna atualizadas automaticamente, mais as oportunidades divulgadas pelo gabinete.',
    chipKey: 'location', chips: async () => f.cities,
    placeholder: 'Cargo, empresa ou palavra-chave…', empty: 'Nenhuma vaga aberta com estes filtros.',
    before: sineStatus(f.sine),
    extraFilters: (p) => html`
      <select class="input" data-filter="pcd" aria-label="Vagas PcD"><option value="">Todas as vagas</option><option value="1" ${p.pcd === '1' ? 'selected' : ''}>Exclusivas PcD</option></select>
      <select class="input" data-filter="kind" aria-label="Tipo"><option value="">Todos os tipos</option>${Object.entries(JOB_KIND).map(([v, l]) => html`<option value="${v}" ${p.kind === v ? 'selected' : ''}>${l}</option>`)}</select>`,
    renderItems: (items) => html`<div class="grid grid-2">${items.map(jobCard)}</div>`,
  });
}

export async function coursesView(main, _p, query, stale) {
  const { data: f } = await api('/course-filters');
  const synced = f.evg && f.evg.last_sync
    ? html`<div class="notice safe" style="margin-bottom:18px">${ic('graduation')}<p><strong>Cursos on-line, gratuitos e com certificado</strong> da Escola Virtual.Gov (Governo Federal), atualizados automaticamente — última atualização em ${fmtDate(f.evg.last_sync)}. Estude pelo celular, no seu ritmo.</p></div>`
    : '';
  return listPage(main, query, stale, {
    endpoint: '/courses', title: 'Cursos e profissionalização', eyebrow: 'Capacitação',
    intro: 'Cursos gratuitos para você se qualificar: catálogo atualizado automaticamente e oportunidades divulgadas pelo gabinete.',
    chipKey: 'category', chips: async () => f.categories,
    before: synced,
    extraFilters: (p) => html`
      <select class="input" data-filter="modality" aria-label="Modalidade"><option value="">Todas as modalidades</option>${Object.entries(MODALITY).map(([v, l]) => html`<option value="${v}" ${p.modality === v ? 'selected' : ''}>${l}</option>`)}</select>
      <select class="input" data-filter="is_free" aria-label="Valor"><option value="">Gratuitos e pagos</option><option value="1" ${p.is_free === '1' ? 'selected' : ''}>Somente gratuitos</option><option value="0" ${p.is_free === '0' ? 'selected' : ''}>Somente pagos</option></select>`,
    placeholder: 'Buscar cursos…', empty: 'Nenhum curso encontrado.',
    renderItems: (items) => html`<div class="grid grid-3">${items.map(courseCard)}</div>`,
  });
}

// ---------------- Comércio ----------------
export function businessView(main, _p, query, stale) {
  return listPage(main, query, stale, {
    endpoint: '/businesses', title: 'Comércio local', eyebrow: 'Guia da cidade', intro: 'Encontre e valorize quem gera emprego em Santo Antônio da Barra.',
    chipKey: 'category', chips: async () => (await api('/business-categories')).data,
    placeholder: 'Buscar pelo nome…', empty: 'Nenhum estabelecimento encontrado.', limit: 16,
    renderItems: (items) => html`<div class="grid grid-4">${items.map((b) => bizCard(b, 'Olá! Encontrei vocês no portal do vereador.'))}</div>`,
    after: html`<section id="cadastrar" style="margin-top:56px">${bizRequestForm()}</section>`,
    after$: wireBizForm,
  });
}

// ---------------- Mapa / Redes / Galeria ----------------
export async function mapView(main) {
  const { data } = await api('/places');
  setTitle('Mapa da cidade');
  render(main, html`${pageHero('Mapa', 'Mapa da cidade', 'Escolas, unidades de saúde, praças, obras e serviços públicos de Santo Antônio da Barra.', [['Mapa da cidade']])}
    <div class="wrap page-body">${data.length ? html`<div data-map></div>` : empty('Os locais da cidade serão cadastrados em breve.')}</div>`);
  const host = main.querySelector('[data-map]');
  if (host) mountMap(host, data);
}

export async function socialView(main) {
  const { data } = await api('/social');
  const s = state.site.settings;
  setTitle('Redes sociais');
  const videos = data.filter((p) => p.platform === 'youtube' && ytId(p.url));
  const feed = instagramFeed(s.social.instagramFeed);
  render(main, html`${pageHero('Redes sociais', 'Acompanhe nas redes', 'Publicações, vídeos e bastidores do mandato.', [['Redes sociais']])}
    <div class="wrap page-body">
      ${socialRow(s.social)}
      ${feed ? html`<h2 style="margin-top:32px">Últimos posts do Instagram</h2>${feed}` : ""}
      ${videos.length ? html`<h2 style="margin-top:32px">Vídeo em destaque</h2><div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${ytId(videos[0].url)}" title="${videos[0].title}" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>` : ''}
      ${data.length ? html`<h2 style="margin-top:32px">Publicações</h2><div class="social-grid">${data.map(postCard)}</div>` : (feed ? "" : empty('Nenhuma publicação cadastrada ainda.'))}
    </div>`);
}

function galleryGrid(items) {
  return html`<div class="gallery">${items.map((g) => html`<button type="button" data-lightbox="${safeHref(g.image)}" data-caption="${g.caption || g.title || ''}"><img src="${safeHref(g.image)}" alt="${g.title || ''}" loading="lazy" width="300" height="300"></button>`)}</div>`;
}

function wireGallery(main) {
  main.querySelectorAll('[data-lightbox]').forEach((b) => b.addEventListener('click', () => {
    const box = document.createElement('div');
    box.className = 'lightbox';
    box.setAttribute('role', 'dialog');
    render(box, html`<button class="icon-btn" aria-label="Fechar">${ic('close')}</button><figure><img src="${b.dataset.lightbox}" alt=""><figcaption>${b.dataset.caption}</figcaption></figure>`);
    box.addEventListener('click', () => box.remove());
    document.body.appendChild(box);
    box.querySelector('button').focus();
  }));
}

export async function galleryView(main, _p, query, stale) {
  return listPage(main, query, stale, {
    endpoint: '/gallery', title: 'Galeria de fotos', eyebrow: 'Galeria', limit: 24, placeholder: 'Buscar fotos…',
    renderItems: galleryGrid, after$: wireGallery,
  });
}

// ---------------- Institutional ----------------
export function privacyView(main) {
  setTitle('Política de privacidade');
  render(main, html`${pageHero('LGPD', 'Privacidade e proteção de dados', '', [['Privacidade']])}
    <div class="wrap page-body"><article class="article prose">${raw(state.site.settings.privacy.policy)}</article></div>`);
}

export async function searchView(main, _p, query, stale) {
  const q = query.get('q') || '';
  const { data } = q.length >= 2 ? await api(`/search${qs({ q })}`) : { data: [] };
  if (stale()) return;
  setTitle('Busca');
  render(main, html`${pageHero('Busca', q ? `Resultados para “${q}”` : 'Buscar no portal', '', [['Busca']])}
    <div class="wrap page-body"><div class="article">
      <form class="search-input" data-s style="margin-bottom:20px">${ic('search')}<input class="input" name="q" type="search" value="${q}" placeholder="Digite sua busca" aria-label="Buscar"></form>
      ${data.length ? html`<ul class="docs">${data.map((r) => html`<li><a href="${safeHref(r.url)}"><span class="tag">${r.type}</span><span>${r.title}${r.sub ? html`<small>${r.sub}</small>` : ''}</span></a></li>`)}</ul>`
        : (q ? empty('Nenhum resultado. Tente outras palavras.') : '')}
    </div></div>`);
  main.querySelector('[data-s]').addEventListener('submit', (e) => { e.preventDefault(); nav.go(`/busca?q=${encodeURIComponent(e.target.q.value)}`); });
}

function blockTpl(b) {
  switch (b.type) {
    case 'text': return html`<section class="block prose">${b.title ? html`<h2>${b.title}</h2>` : ''}${raw(b.body)}</section>`;
    case 'image': return html`<figure class="block">${b.image ? html`<img src="${safeHref(b.image)}" alt="${b.title}" style="border-radius:var(--radius);width:100%">` : ''}${b.title ? html`<figcaption class="hint">${b.title}</figcaption>` : ''}</figure>`;
    case 'video': {
      const id = ytId(b.url);
      return html`<section class="block">${b.title ? html`<h2>${b.title}</h2>` : ''}${id ? html`<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${id}" title="${b.title || 'Vídeo'}" loading="lazy" allowfullscreen></iframe></div>` : html`<a href="${safeHref(b.url)}" target="_blank" rel="noopener">Assistir vídeo</a>`}</section>`;
    }
    case 'cta': return html`<section class="block block-cta"><h2>${b.title}</h2>${b.body ? html`<p>${b.body}</p>` : ''}${b.url ? html`<a class="btn btn-yellow" href="${safeHref(b.url)}"${extAttrs(b.url)}>${b.button || 'Saiba mais'} ${ic('arrow')}</a>` : ''}</section>`;
    case 'quote': return html`<blockquote class="block block-quote">${b.body || b.title}</blockquote>`;
    case 'cards': return html`<section class="block">${b.title ? html`<h2>${b.title}</h2>` : ''}<div class="grid grid-3">${b.items.map((it) => {
      const inner = html`${it.image ? html`<div class="thumb"><img src="${safeHref(it.image)}" alt="" loading="lazy"></div>` : ''}<div class="card-body"><h3>${it.title}</h3><p>${it.text}</p></div>`;
      return it.url ? html`<a class="card" href="${safeHref(it.url)}"${extAttrs(it.url)}>${inner}</a>` : html`<div class="card">${inner}</div>`;
    })}</div></section>`;
    default: return '';
  }
}

export async function customPage(main, [slug], _q, stale) {
  const { data: p } = await api(`/pages/${encodeURIComponent(slug)}`);
  if (stale()) return;
  setTitle(p.title);
  render(main, html`${pageHero(p.visibility === 'private' ? 'Página privada' : 'Página', p.title, p.intro, [[p.title]])}
    <div class="wrap page-body"><div class="article">
      ${p.status !== 'published' ? html`<div class="notice warn" style="margin-bottom:20px">${ic('eye')}<p>Rascunho visível apenas para a equipe logada.</p></div>` : ''}
      ${p.cover ? html`<figure class="article-cover"><img src="${safeHref(p.cover)}" alt=""></figure>` : ''}
      ${p.sections.map(blockTpl)}
    </div></div>`);
}
