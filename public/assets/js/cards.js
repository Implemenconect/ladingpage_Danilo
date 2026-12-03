import {
  html, ic, safeHref, fmtDate, relDays, demoTag, waLink, initials, ytId, extAttrs,
  MANDATE_LABELS, PROGRESS_STEP, progressLabel, JOB_KIND, CONTRACT, MODALITY,
} from './lib.js';

const thumb = (src, alt, fallbackIcon = 'newspaper', tag = '') => (src
  ? html`<div class="thumb"><img src="${safeHref(src)}" alt="${alt}" loading="lazy" decoding="async" width="640" height="360">${tag}</div>`
  : html`<div class="thumb ph">${ic(fallbackIcon)}${tag}</div>`);

export function newsCard(n) {
  return html`<a class="card" href="/noticias/${n.slug}">
    ${thumb(n.cover, n.title, 'newspaper', n.category ? html`<span class="tag yellow">${n.category}</span>` : '')}
    <div class="card-body">
      <div class="meta"><span>${ic('calendar')} ${fmtDate(n.publish_at)}</span>${demoTag(n)}</div>
      <h3>${n.title}</h3>
      ${n.summary ? html`<p>${n.summary}</p>` : ''}
    </div>
  </a>`;
}

export function newsRow(n) {
  return html`<a class="news-row" href="/noticias/${n.slug}">
    ${n.cover ? html`<div class="thumb"><img src="${safeHref(n.cover)}" alt="" loading="lazy" width="96" height="96"></div>` : html`<div class="thumb ph">${ic('newspaper')}</div>`}
    <div>
      <div class="meta">${n.category ? html`<span class="tag">${n.category}</span>` : ''}<span>${fmtDate(n.publish_at)}</span>${demoTag(n)}</div>
      <h3>${n.title}</h3>
    </div>
  </a>`;
}

export function newsFeature(n) {
  return html`<a class="news-feature" href="/noticias/${n.slug}">
    <div class="bg">${n.cover ? html`<img src="${safeHref(n.cover)}" alt="" fetchpriority="low" width="1200" height="675">` : ''}</div>
    <div class="in">
      <div class="meta">${n.featured ? html`<span class="tag yellow">Destaque</span>` : ''}${n.category ? html`<span class="tag navy">${n.category}</span>` : ''}${demoTag(n)}</div>
      <h3>${n.title}</h3>
      ${n.summary ? html`<p>${n.summary}</p>` : ''}
      <div class="meta"><span>${ic('calendar')} ${fmtDate(n.publish_at, { long: true })}</span>${n.author ? html`<span>${ic('user')} ${n.author}</span>` : ''}</div>
    </div>
  </a>`;
}

export function progressBar(progress) {
  const step = PROGRESS_STEP[progress] || 0;
  return html`<div class="progress-steps" title="${progressLabel(progress)}">${[1, 2, 3, 4].map((i) => html`<i class="${i <= step ? 'on' : ''}"></i>`)}</div>`;
}

export function mandateItem(m) {
  return html`<li class="tl-item">
    <span class="tl-dot"></span>
    <a href="/mandato/${m.slug}">
      <div class="meta"><span class="tag yellow">${(MANDATE_LABELS[m.type] || [])[1] || m.type}</span><span>${fmtDate(m.date)}</span>${m.number ? html`<span>nº ${m.number}</span>` : ''}${demoTag(m)}</div>
      <h3>${m.title}</h3>
      ${m.description ? html`<p>${m.description}</p>` : ''}
      ${m.progress ? html`${progressBar(m.progress)}<div class="meta" style="margin-top:4px"><span>${progressLabel(m.progress)}</span></div>` : ''}
    </a>
  </li>`;
}

export function jobCard(j) {
  const apply = j.apply_url ? safeHref(j.apply_url) : '';
  return html`<article class="job${j.featured ? ' featured' : ''}">
    <div class="meta">${j.featured ? html`<span class="tag yellow">Destaque</span>` : ''}${j.source === 'sine' ? html`<span class="tag navy">SINE</span>` : ''}${j.pcd ? html`<span class="tag green">PcD</span>` : ''}${j.kind && j.source !== 'sine' ? html`<span class="tag blue">${JOB_KIND[j.kind] || j.kind}</span>` : ''}${j.contract ? html`<span class="tag">${CONTRACT[j.contract] || j.contract}</span>` : ''}${j.vacancies > 1 ? html`<span class="tag yellow">${j.vacancies} vagas</span>` : ''}${demoTag(j)}</div>
    <h3>${j.title}</h3>
    <div class="company">${j.company}</div>
    <div class="meta">
      ${j.location ? html`<span>${ic('pin')} ${j.location}</span>` : ''}
      ${j.workload ? html`<span>${ic('clock')} ${j.workload}</span>` : ''}
      ${j.salary ? html`<span>R$ ${j.salary.replace(/^R\$\s*/, '')}</span>` : ''}
      ${j.deadline ? html`<span>${ic('calendar')} Inscrições até ${fmtDate(j.deadline)}</span>` : ''}
    </div>
    ${j.description || j.requirements ? html`<details><summary>Ver detalhes</summary>
      ${j.description ? html`<p style="white-space:pre-line">${j.description}</p>` : ''}
      ${j.requirements ? html`<p><strong>Requisitos:</strong><br><span style="white-space:pre-line">${j.requirements}</span></p>` : ''}
      ${j.contact ? html`<p><strong>Contato:</strong> ${j.contact}</p>` : ''}
    </details>` : ''}
    ${j.source === 'sine' ? html`<p class="hint" style="margin:0">${ic('pin')} Para se candidatar, compareça ao posto SINE / Vapt Vupt de ${j.location} com documento e carteira de trabalho.</p>` : ''}
    ${apply ? html`<div class="actions"><a class="btn ${j.source === 'sine' ? 'btn-line' : 'btn-navy'} btn-sm" href="${apply}"${extAttrs(apply)}>${j.source === 'sine' ? 'Ver lista oficial do SINE' : 'Candidatar-se'} ${ic('external')}</a></div>` : ''}
  </article>`;
}

export function courseCard(c) {
  const url = c.url ? safeHref(c.url) : '';
  return html`<article class="card">
    ${thumb(c.image, c.name, 'graduation', html`<span class="tag ${c.is_free ? 'green' : 'navy'}">${c.is_free ? 'Gratuito' : (c.price || 'Pago')}</span>`)}
    <div class="card-body">
      <div class="meta">${c.modality ? html`<span class="tag blue">${MODALITY[c.modality]}</span>` : ''}${c.category ? html`<span class="tag">${c.category}</span>` : ''}${c.hours ? html`<span>${ic('clock')} ${c.hours}</span>` : ''}${demoTag(c)}</div>
      <h3>${c.name}</h3>
      ${c.institution ? html`<div class="meta"><span>${ic('building')} ${c.institution}</span></div>` : ''}
      ${c.description ? html`<p class="clamp">${c.description}</p>` : ''}
      <div class="meta" style="margin-top:auto;padding-top:8px">
        ${c.start_date ? html`<span>${ic('calendar')} Início ${relDays(c.start_date)}</span>` : (c.source === 'evg' ? html`<span>${ic('check')} Comece quando quiser · com certificado</span>` : '')}
        ${c.deadline ? html`<span>Inscrições até ${fmtDate(c.deadline)}</span>` : ''}
      </div>
      ${url ? html`<a class="btn btn-yellow btn-sm" href="${url}"${extAttrs(url)} style="margin-top:8px">Inscrever-se ${ic('arrow')}</a>` : ''}
    </div>
  </article>`;
}

export function bizCard(b, waText = '') {
  const wa = waLink(b.whatsapp, waText);
  return html`<article class="card biz">
    <div class="card-body">
      <div class="row">
        ${b.logo ? html`<img class="logo" src="${safeHref(b.logo)}" alt="Logotipo de ${b.name}" loading="lazy" width="60" height="60">` : html`<span class="logo">${initials(b.name)}</span>`}
        <div><span class="tag">${b.category}</span>${demoTag(b)}<h3 style="margin-top:6px">${b.name}</h3></div>
      </div>
      ${b.description ? html`<p>${b.description}</p>` : ''}
      <div class="meta">
        ${b.address ? html`<span>${ic('pin')} ${b.address}</span>` : ''}
        ${b.hours ? html`<span>${ic('clock')} ${b.hours}</span>` : ''}
      </div>
      <div class="contacts">
        ${wa ? html`<a class="btn btn-wa btn-sm" href="${wa}" target="_blank" rel="noopener">${ic('whatsapp')} WhatsApp</a>` : ''}
        ${b.phone ? html`<a class="btn btn-line btn-sm" href="tel:${b.phone.replace(/[^\d+]/g, '')}" aria-label="Ligar">${ic('phone')}</a>` : ''}
        ${b.instagram ? html`<a class="btn btn-line btn-sm" href="${safeHref(b.instagram)}" target="_blank" rel="noopener" aria-label="Instagram">${ic('instagram')}</a>` : ''}
        ${b.facebook ? html`<a class="btn btn-line btn-sm" href="${safeHref(b.facebook)}" target="_blank" rel="noopener" aria-label="Facebook">${ic('facebook')}</a>` : ''}
        ${b.website ? html`<a class="btn btn-line btn-sm" href="${safeHref(b.website)}" target="_blank" rel="noopener" aria-label="Site">${ic('external')}</a>` : ''}
        ${b.lat && b.lng ? html`<a class="btn btn-line btn-sm" href="https://www.google.com/maps?q=${b.lat},${b.lng}" target="_blank" rel="noopener" aria-label="Ver no mapa">${ic('map')}</a>` : ''}
      </div>
    </div>
  </article>`;
}

export function postCard(p) {
  const yt = p.platform === 'youtube' ? ytId(p.url) : '';
  const img = p.thumbnail || (yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : '');
  return html`<a class="post" href="${safeHref(p.url)}" target="_blank" rel="noopener noreferrer">
    <span class="plat">${ic(p.platform)}</span>
    ${img ? html`<img src="${safeHref(img)}" alt="" loading="lazy" width="400" height="400">` : html`<div class="thumb ph" style="height:100%;aspect-ratio:auto">${ic(p.platform)}</div>`}
    ${p.kind === 'video' || yt ? html`<span class="play">${ic('play')}</span>` : ''}
    <span class="over">${p.title}</span>
  </a>`;
}

export const empty = (msg, cta = '') => html`<div class="empty">${ic('sparkle')}<p style="margin:8px 0 0">${msg}</p>${cta}</div>`;
