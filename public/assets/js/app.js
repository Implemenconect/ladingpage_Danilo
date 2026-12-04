import {
  html, ic, render, api, safeHref, extAttrs, isPreview, state, nav, debounce, waLink, qs, socialRow,
} from './lib.js';
import { homeView } from './home.js';
import * as P from './pages.js';
import * as F from './forms.js';

const ROUTES = [
  [/^\/$/, homeView],
  [/^\/quem-sou$/, P.aboutView],
  [/^\/mandato$/, P.mandateList],
  [/^\/mandato\/([\w-]+)$/, P.mandateDetail],
  [/^\/noticias$/, P.newsList],
  [/^\/noticias\/([\w-]+)$/, P.newsDetail],
  [/^\/servicos$/, P.servicesView],
  [/^\/denuncias$/, F.ticketView],
  [/^\/acompanhar$/, F.trackView],
  [/^\/empregos$/, P.jobsView],
  [/^\/cursos$/, P.coursesView],
  [/^\/comercio$/, P.businessView],
  [/^\/mapa$/, P.mapView],
  [/^\/redes$/, P.socialView],
  [/^\/galeria$/, P.galleryView],
  [/^\/documentos$/, P.documentsView],
  [/^\/fale-comigo$/, F.contactView],
  [/^\/privacidade$/, P.privacyView],
  [/^\/busca$/, P.searchView],
  [/^\/pagina\/([\w-]+)$/, P.customPage],
];

const main = document.getElementById('main');
function headerTpl(s, menu) {
  const id = s.identity;
  const brand = id.logo
    ? html`<img src="${safeHref(id.logo)}" alt="${id.role} ${id.councilorName}" width="190" height="73">`
    : html`<span class="brand-text"><small>${id.role}</small><strong>${id.councilorName}</strong></span>`;
  const cta = menu.find((m) => m.highlight);
  return html`
    ${isPreview ? html`<div class="ribbon preview">Pré-visualização — alterações ainda não publicadas</div>` : ''}
    ${s.announcement.enabled && s.announcement.text ? html`<div class="ribbon">${s.announcement.url ? html`<a href="${safeHref(s.announcement.url)}">${s.announcement.text}</a>` : s.announcement.text}</div>` : ''}
    <header class="site-header">
      <div class="wrap">
        <a class="brand" href="/" aria-label="Página inicial">${brand}</a>
        <nav class="nav" aria-label="Menu principal">
          ${menu.filter((m) => !m.highlight).map((m) => html`<a href="${safeHref(m.url)}"${extAttrs(m.url)} data-nav>${m.label}</a>`)}
        </nav>
        <div class="header-actions">
          <button class="icon-btn" type="button" data-open-search aria-label="Buscar no portal">${ic('search')}</button>
          ${cta ? html`<a class="btn btn-yellow header-cta" href="${safeHref(cta.url)}"${extAttrs(cta.url)}>${ic('chat')} ${cta.label}</a>` : ''}
          <button class="icon-btn menu-toggle" type="button" data-open-drawer aria-label="Abrir menu" aria-expanded="false" aria-controls="drawer">${ic('menu')}</button>
        </div>
      </div>
    </header>`;
}

function drawerTpl(s, menu, shortcuts) {
  return html`
    <div class="drawer" id="drawer" role="dialog" aria-modal="true" aria-label="Menu">
      <div class="drawer-bg" data-close-drawer></div>
      <div class="drawer-panel">
        <div class="drawer-grip"></div>
        <nav aria-label="Menu">
          ${menu.map((m) => html`<a href="${safeHref(m.url)}"${extAttrs(m.url)}>${m.label} ${ic('chevron')}</a>`)}
          <a href="/acompanhar">Acompanhar protocolo ${ic('chevron')}</a>
        </nav>
        <div class="grid-links">
          ${shortcuts.slice(0, 6).map((x) => html`<a href="${safeHref(x.url)}">${ic(x.icon)} ${x.title}</a>`)}
        </div>
        ${socialRow(s.social)}
        <button class="btn btn-ghost btn-block" type="button" data-install hidden style="margin-top:16px">${ic('install')} Instalar o app no celular</button>
      </div>
    </div>`;
}

function tabbarTpl() {
  return html`
    <nav class="tabbar" aria-label="Navegação rápida">
      <a href="/" data-tab="/">${ic('home')}<span>Início</span></a>
      <a href="/noticias" data-tab="/noticias">${ic('newspaper')}<span>Notícias</span></a>
      <a href="/denuncias" class="tab-main" data-tab="/denuncias"><span class="bubble">${ic('megaphone')}</span><span class="label">Denunciar</span></a>
      <a href="/empregos" data-tab="/empregos">${ic('briefcase')}<span>Vagas</span></a>
      <a href="/servicos" data-tab="/servicos">${ic('grid')}<span>Serviços</span></a>
    </nav>`;
}

function footerTpl(s, menu, links) {
  const c = s.contact;
  const id = s.identity;
  return html`
    <footer class="site-footer">
      <div class="wrap">
        <div class="cols">
          <div>
            ${id.logo ? html`<img class="logo" src="${safeHref(id.logo)}" alt="${id.councilorName}" width="190" height="73" loading="lazy">` : html`<h4>${id.councilorName}</h4>`}
            <p>${s.footer.text}</p>
            ${socialRow(s.social)}
          </div>
          <div><h4>Navegação</h4><ul>${menu.map((m) => html`<li><a href="${safeHref(m.url)}"${extAttrs(m.url)}>${m.label}</a></li>`)}
            <li><a href="/mapa">Mapa da cidade</a></li><li><a href="/documentos">Documentos</a></li><li><a href="/privacidade">Privacidade e LGPD</a></li></ul></div>
          <div><h4>Contato</h4><ul>
            ${c.phone ? html`<li><a href="tel:${c.phone.replace(/[^\d+]/g, '')}">${c.phone}</a></li>` : ''}
            ${c.whatsapp ? html`<li><a href="${waLink(c.whatsapp)}" target="_blank" rel="noopener">WhatsApp ${c.whatsapp}</a></li>` : ''}
            ${c.email ? html`<li><a href="mailto:${c.email}">${c.email}</a></li>` : ''}
            ${c.address ? html`<li>${c.address}</li>` : ''}
            ${c.hours ? html`<li>${c.hours}</li>` : ''}
            <li><a href="/fale-comigo">Fale comigo</a></li>
          </ul></div>
          ${s.footer.showLinks && links.length ? html`<div><h4>Links oficiais</h4><ul>${links.map((l) => html`<li><a href="${safeHref(l.url)}" target="_blank" rel="noopener noreferrer">${l.title}</a></li>`)}</ul></div>` : ''}
        </div>
        <div class="bottom">
          <span>© ${new Date().getFullYear()} ${s.identity.portalName} · ${id.city} – ${id.state}</span>
          <span><a href="/privacidade">Política de privacidade</a> · <a href="/admin" rel="nofollow">Área restrita</a></span>
        </div>
      </div>
    </footer>`;
}

function searchTpl() {
  return html`
    <div class="search-box" id="search" role="dialog" aria-modal="true" aria-label="Buscar">
      <form role="search">
        ${ic('search')}
        <input type="search" name="q" placeholder="Buscar notícias, projetos, vagas…" autocomplete="off" aria-label="Termo de busca">
        <button type="button" class="icon-btn" data-close-search aria-label="Fechar busca">${ic('close')}</button>
      </form>
      <div class="search-results" aria-live="polite"></div>
    </div>`;
}

// ---- Layout wiring ----
let deferredInstall = null;

function wireLayout() {
  const drawer = document.getElementById('drawer');
  const search = document.getElementById('search');
  const setDrawer = (open) => {
    drawer.classList.toggle('open', open);
    document.querySelectorAll('[data-open-drawer]').forEach((b) => b.setAttribute('aria-expanded', String(open)));
    document.body.style.overflow = open ? 'hidden' : '';
  };
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-open-drawer]')) setDrawer(true);
    else if (e.target.closest('[data-close-drawer]')) setDrawer(false);
    if (e.target.closest('[data-open-search]')) { search.classList.add('open'); search.querySelector('input').focus(); }
    if (e.target.closest('[data-close-search]')) search.classList.remove('open');
    if (e.target.closest('[data-install]') && deferredInstall) { deferredInstall.prompt(); deferredInstall = null; }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { setDrawer(false); search.classList.remove('open'); }
  });
  const input = search.querySelector('input');
  const out = search.querySelector('.search-results');
  const doSearch = debounce(async () => {
    const q = input.value.trim();
    if (q.length < 2) { render(out, ''); return; }
    try {
      const { data } = await api(`/search${qs({ q })}`);
      render(out, data.length ? data.map((r) => html`<a href="${safeHref(r.url)}"><small>${r.type}</small><strong>${r.title}</strong>${r.sub ? html`<p>${r.sub}</p>` : ''}</a>`)
        : html`<p style="color:var(--muted);padding:16px 0">Nada encontrado para “${q}”.</p>`);
    } catch (err) { render(out, html`<p>${err.message}</p>`); }
  }, 250);
  input.addEventListener('input', doSearch);
  search.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); search.classList.remove('open'); nav.go(`/busca?q=${encodeURIComponent(input.value)}`); });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstall = e;
    document.querySelectorAll('[data-install]').forEach((b) => { b.hidden = false; });
  });
  window.__closeOverlays = () => { setDrawer(false); search.classList.remove('open'); };
}

function cookieNotice(s) {
  try { if (localStorage.getItem('pv-cookie') === '1') return; } catch { return; }
  const el = document.createElement('div');
  el.className = 'cookie';
  render(el, html`<span>${s.privacy.cookieNotice} <a href="/privacidade">Saiba mais</a></span><button class="btn btn-navy btn-sm" type="button">Entendi</button>`);
  el.querySelector('button').addEventListener('click', () => { try { localStorage.setItem('pv-cookie', '1'); } catch { /* private mode */ } el.remove(); });
  document.body.appendChild(el);
}

// ---- Router ----
function setActive(path) {
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const href = a.getAttribute('href');
    a.classList.toggle('active', href !== '/' && path.startsWith(href));
  });
  document.querySelectorAll('[data-tab]').forEach((a) => {
    const t = a.dataset.tab;
    a.classList.toggle('active', t === '/' ? path === '/' : path.startsWith(t));
  });
}

let routeSeq = 0;
async function route() {
  const seq = ++routeSeq;
  const path = location.pathname.replace(/\/+$/, '') || '/';
  window.__closeOverlays?.();
  setActive(path);
  const match = ROUTES.map(([re, fn]) => [path.match(re), fn]).find(([m]) => m);
  render(main, html`<div class="boot"><div class="spinner" role="status" aria-label="Carregando"></div></div>`);
  try {
    if (!match) throw Object.assign(new Error('Página não encontrada.'), { status: 404 });
    const [m, fn] = match;
    await fn(main, m.slice(1), new URLSearchParams(location.search), () => seq !== routeSeq);
  } catch (err) {
    if (seq !== routeSeq) return;
    render(main, html`<section class="page-hero"><div class="wrap"><span class="eyebrow">${err.status === 404 ? 'Erro 404' : 'Ops'}</span>
      <h1>${err.status === 404 ? 'Não encontramos esta página' : 'Algo deu errado'}</h1><p>${err.message}</p></div></section>
      <div class="wrap page-body"><a class="btn btn-navy" href="/">${ic('home')} Voltar ao início</a></div>`);
  }
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

nav.go = (url, { replace = false } = {}) => {
  const u = new URL(url, location.origin);
  if (isPreview) u.searchParams.set('preview', '1');
  if (u.pathname === location.pathname && u.search === location.search && u.hash) {
    document.getElementById(u.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
    history.replaceState(null, '', u);
    return;
  }
  history[replace ? 'replaceState' : 'pushState'](null, '', u);
  window.scrollTo(0, 0);
  route();
};

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank' || a.hasAttribute('download')) return;
  const href = a.getAttribute('href');
  if (href.startsWith('#')) {
    const el = document.getElementById(href.slice(1));
    if (el) { e.preventDefault(); el.scrollIntoView({ behavior: 'smooth' }); }
    return;
  }
  const url = new URL(a.href, location.origin);
  if (url.origin !== location.origin || /^\/(admin|api|uploads|vendor|assets)\b/.test(url.pathname)) return;
  e.preventDefault();
  nav.go(url.pathname + url.search + url.hash);
});
window.addEventListener('popstate', route);

async function boot() {
  try {
    const { data } = await api(`/site${isPreview ? '?preview=1' : ''}`);
    state.site = data;
    const s = data.settings;
    if (isPreview) {
      const t = s.theme;
      const st = document.documentElement.style;
      st.setProperty('--navy', t.primary); st.setProperty('--navy-2', t.secondary); st.setProperty('--yellow', t.accent);
      st.setProperty('--white', t.text); st.setProperty('--muted', t.muted); st.setProperty('--radius', `${t.radius / 16}rem`);
      st.setProperty('--font', `'${t.font}', system-ui, sans-serif`);
    }
    document.getElementById('top').innerHTML = String(headerTpl(s, data.menu));
    document.getElementById('chrome').innerHTML = String(html`${drawerTpl(s, data.menu, data.shortcuts)}${tabbarTpl()}${searchTpl()}`);
    document.getElementById('foot').innerHTML = String(footerTpl(s, data.menu, data.links));
    wireLayout();
    cookieNotice(s);
    await route();
  } catch (err) {
    render(main, html`<div class="wrap page-body"><div class="empty"><h2>Portal temporariamente indisponível</h2><p>${err.message}</p>
      <a class="btn btn-navy" href="/">Tentar novamente</a></div></div>`);
  }
}

if ('serviceWorker' in navigator && !isPreview) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

boot();
