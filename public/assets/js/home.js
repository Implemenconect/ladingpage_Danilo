import {
  html, ic, render, api, safeHref, extAttrs, state, fmtDate, countUp, reveal, socialRow, instagramFeed, MANDATE_LABELS,
} from './lib.js';
import { newsRow, jobCard, courseCard, bizCard, postCard, empty } from './cards.js';
import { mountMap, radarCard } from './map.js';
import { newsCarousel, mountCarousels } from './carousel.js';

const CAROUSEL_SIZE = 5;

const head = (sec, link, linkLabel) => html`<div class="sec-head reveal">
  <div><span class="eyebrow"><span class="tricolor"></span>${sec.eyebrow || ''}</span><h2>${sec.title}</h2>${sec.subtitle ? html`<p>${sec.subtitle}</p>` : ''}</div>
  ${link ? html`<a class="link-arrow" href="${link}">${linkLabel} ${ic('arrow')}</a>` : ''}
</div>`;

function hero(s, d) {
  const h = s.hero;
  const btn = (b, cls) => (b && b.label && b.url ? html`<a class="btn ${cls}" href="${safeHref(b.url)}"${extAttrs(b.url)}>${b.label}${cls === 'btn-yellow' ? ic('arrow') : ''}</a>` : '');
  return html`<section class="hero" aria-labelledby="hero-title">
    ${h.showBackground && h.background ? html`<div class="hero-media">
      <picture>
        ${h.backgroundMobile ? html`<source media="(max-width: 999px)" srcset="${safeHref(h.backgroundMobile)}">` : ''}
        <img src="${safeHref(h.background)}" alt="Vista aérea de ${s.identity.city} e o ${s.identity.role.toLowerCase()} ${s.identity.councilorName}" fetchpriority="high" width="1672" height="941">
      </picture>
      ${h.showPhoto && h.photo ? html`<img class="hero-photo" src="${safeHref(h.photo)}" alt="" width="600" height="800">` : ''}
    </div>` : html`<div style="height:96px"></div>`}
    <div class="wrap hero-body">
      <div class="hero-main">
        <h1 id="hero-title">${h.title} ${h.highlight ? html`<em>${h.highlight}</em>` : ''}</h1>
        ${h.subtitle ? html`<p class="lead">${h.subtitle}</p>` : ''}
        <div class="hero-actions">${btn(h.primaryButton, 'btn-yellow')}${btn(h.secondaryButton, 'btn-ghost')}</div>
      </div>
      ${h.showMap && d.places.length ? html`<div class="hero-side">${radarCard(d.places)}</div>` : ''}
    </div>
  </section>`;
}

function shortcutsSec(sec, shortcuts) {
  if (!shortcuts.length) return '';
  return html`<section class="section paper shortcuts-band" id="atalhos">
    <div class="wrap">${head({ ...sec, eyebrow: 'Serviços' })}
      <div class="shortcuts">${shortcuts.map((x) => html`<a class="shortcut reveal" href="${safeHref(x.url)}"${extAttrs(x.url)}>
        <span class="ic">${ic(x.icon)}</span><span class="go">${ic('arrow')}</span>
        <span><strong>${x.title}</strong>${x.subtitle ? html`<small>${x.subtitle}</small>` : ''}</span>
      </a>`)}</div>
    </div>
  </section>`;
}

/** "Ação em destaque": the most recent mandate item flagged as featured in the panel. */
function spotlightSec(sec, d) {
  const m = d.spotlight;
  if (!m) return '';
  const photo = (m.images || [])[0];
  const typeLabel = (MANDATE_LABELS[m.type] || [])[1] || '';
  return html`<section class="section dark" id="mandato">
    <div class="wrap">${head({ ...sec, eyebrow: 'Trabalho legislativo' }, '/mandato', 'Ver todas as ações')}
      <article class="spotlight reveal">
        ${photo ? html`<a class="spotlight-photo" href="/mandato/${m.slug}" tabindex="-1" aria-hidden="true"><img src="${safeHref(photo.url)}" alt="" loading="lazy" decoding="async" width="1200" height="800"></a>` : ''}
        <div class="spotlight-body">
          <div class="meta">${typeLabel ? html`<span class="tag yellow">${typeLabel}</span>` : ''}${m.date ? html`<span>${ic('calendar')} ${fmtDate(m.date, { long: true })}</span>` : ''}${m.category ? html`<span>${m.category}</span>` : ''}</div>
          <h3><a href="/mandato/${m.slug}">${m.title}</a></h3>
          ${m.description ? html`<p>${m.description}</p>` : ''}
          <a class="btn btn-yellow" href="/mandato/${m.slug}">Saiba mais ${ic('arrow')}</a>
        </div>
      </article>
    </div>
  </section>`;
}

function newsSec(sec, d) {
  const [first] = d.news;
  const slides = d.news.slice(0, CAROUSEL_SIZE);
  // Side list = the other carousel news. The carousel hides the row on screen and puts the next ones first.
  const rows = slides.length > 1
    ? slides.map((n, i) => html`<div class="news-list-item" data-row="${i}"${i === 0 ? ' hidden' : ''}>${newsRow(n)}</div>`)
    : [];
  return html`<section class="section white" id="noticias">
    <div class="wrap">${head({ ...sec, eyebrow: 'Notícias' }, first ? '/noticias' : '', 'Todas as notícias')}
      ${first
        ? html`<div class="news-layout">${newsCarousel(slides)}${rows.length ? html`<div class="news-list" data-carousel-rows>${rows}</div>` : ''}</div>`
        : empty('Em breve as primeiras notícias do mandato aparecerão aqui.')}
    </div>
  </section>`;
}

function mapSec(sec, d) {
  if (!d.places.length) return '';
  return html`<section class="section dark-2" id="mapa">
    <div class="wrap">${head({ ...sec, eyebrow: 'Mapa' }, '/mapa', 'Tela cheia')}<div data-map></div></div>
  </section>`;
}

function jobsSec(sec, d) {
  if (!d.jobs.items.length) return '';
  return html`<section class="section paper" id="vagas">
    <div class="wrap">${head({ ...sec, eyebrow: 'Trabalho e renda' }, '/empregos', `Ver todas as ${d.jobs.total} vagas`)}
      <div class="grid home-jobs">${d.jobs.items.map(jobCard)}</div>
    </div>
  </section>`;
}

function coursesSec(sec, d) {
  if (!d.courses.items.length) return '';
  return html`<section class="section white" id="cursos">
    <div class="wrap">${head({ ...sec, eyebrow: 'Capacitação' }, '/cursos', 'Ver todos os cursos')}
      <div class="grid home-courses">${d.courses.items.map(courseCard)}</div>
    </div>
  </section>`;
}

function bizSec(sec, d) {
  return html`<section class="section white" id="comercio">
    <div class="wrap">${head({ ...sec, eyebrow: 'Comércio local' }, '/comercio', 'Guia completo')}
      ${d.businesses.length ? html`<div class="h-scroll">${d.businesses.slice(0, 8).map((b) => bizCard(b, 'Olá! Encontrei vocês no portal do vereador.'))}</div>` : ''}
      <div class="notice warn" style="margin-top:18px;align-items:center;flex-wrap:wrap">${ic('store')}<p style="flex:1;min-width:200px"><strong>Tem um negócio na cidade?</strong> Cadastre gratuitamente e apareça para toda a população.</p><a class="btn btn-navy btn-sm" href="/comercio#cadastrar">Cadastrar meu comércio</a></div>
    </div>
  </section>`;
}

function socialSec(sec, d, s) {
  const feed = instagramFeed(s.social.instagramFeed);
  return html`<section class="section dark" id="redes">
    <div class="wrap">${head({ ...sec, eyebrow: 'Redes sociais' }, d.social.length ? '/redes' : '', 'Ver mais')}
      ${feed}
      ${!feed && !d.social.length ? empty('Em breve as publicações do Instagram do vereador aparecerão aqui.') : ''}
      ${d.social.length ? html`<div class="social-grid"${feed ? ' style="margin-top:24px"' : ''}>${d.social.map(postCard)}</div>` : ''}
      <div style="margin-top:20px">${socialRow(s.social)}</div>
    </div>
  </section>`;
}

const stripHtml = (h) => { const t = document.createElement('div'); t.innerHTML = h || ''; return t.textContent || ''; };

function aboutSec(sec, s) {
  const a = s.about;
  const bio = stripHtml(a.bio).trim();
  return html`<section class="section paper" id="quem-sou">
    <div class="wrap about-teaser">
      ${a.photo ? html`<div class="portrait reveal"><img src="${safeHref(a.photo)}" alt="${a.fullName}" loading="lazy" width="600" height="750">
        <span class="badge">${a.fullName}<small>${s.identity.role} · ${s.identity.city}</small></span></div>` : ''}
      <div class="reveal">
        <span class="eyebrow"><span class="tricolor"></span>${sec.title}</span>
        <p class="quote">${s.identity.slogan}</p>
        ${bio ? html`<p style="color:var(--ink-3);font-size:1.05rem">${bio.length > 320 ? `${bio.slice(0, 320)}…` : bio}</p>` : ''}
        ${sec.subtitle ? html`<p>${sec.subtitle}</p>` : ''}
        <a class="btn btn-navy" href="/quem-sou">Conheça a trajetória ${ic('arrow')}</a>
      </div>
    </div>
  </section>`;
}

const ctaSec = (sec) => html`<section class="cta-band">
  <div class="wrap">
    <h2>${sec.title}</h2>
    ${sec.subtitle ? html`<p>${sec.subtitle}</p>` : ''}
    <div class="actions"><a class="btn btn-navy" href="/denuncias">${ic('megaphone')} Registrar agora</a></div>
  </div>
</section>`;

export async function homeView(main, _params, _query, stale) {
  const { data } = await api('/home');
  if (stale()) return;
  const site = state.site;
  const s = site.settings;
  const R = {
    shortcuts: (sec) => shortcutsSec(sec, site.shortcuts),
    mandate: (sec) => spotlightSec(sec, data),
    news: (sec) => newsSec(sec, data),
    map: (sec) => mapSec(sec, data),
    jobs: (sec) => jobsSec(sec, data),
    courses: (sec) => coursesSec(sec, data),
    businesses: (sec) => bizSec(sec, data),
    social: (sec) => socialSec(sec, data, s),
    about: (sec) => aboutSec(sec, s),
    cta: (sec) => ctaSec(sec),
  };
  render(main, html`${hero(s, data)}${s.home.sections.filter((x) => x.enabled && R[x.key]).map((x) => R[x.key](x))}`);
  countUp(main);
  mountCarousels(main);
  reveal(main);
  document.title = s.seo.title;

  const mapHost = main.querySelector('[data-map]');
  if (mapHost) {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); mountMap(mapHost, data.places); }
    }, { rootMargin: '300px' });
    io.observe(mapHost);
  }
}
