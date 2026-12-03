import { A, html, ic, render, toast, aapi, can, fmtDT, setTitle, pill, modal } from './core.js';
import { listView, formView, modPerm } from './crud.js';
import { customizeView } from './custom.js';
import { mediaView, usersView, auditView, settingsView, accountView } from './system.js';

const root = document.getElementById('app');
const LOGO = '/uploads/logo.svg';

// ---------------- Auth screens ----------------
function authShell(title, sub, body) {
  render(root, html`<div class="auth"><div class="box"><img src="${LOGO}" alt="" width="160" height="64"><h1>${title}</h1><p class="sub">${sub}</p>${body}</div></div>`);
  setTitle(title);
}

function loginView() {
  authShell('Painel do mandato', 'Acesso restrito à equipe do gabinete', html`
    <form class="fields" data-login>
      <div class="field"><label for="l-email">E-mail</label><input id="l-email" name="email" type="email" autocomplete="username" required></div>
      <div class="field"><label for="l-pw">Senha</label><input id="l-pw" name="password" type="password" autocomplete="current-password" required></div>
      <button class="btn btn-primary" style="min-height:46px">${ic('lock')} Entrar</button>
      <a href="#/esqueci" style="text-align:center;font-size:.88rem">Esqueci minha senha</a>
      <a href="/" style="text-align:center;font-size:.82rem;color:var(--ink-3)">← Voltar ao site</a>
    </form>`);
  root.querySelector('[data-login]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    try {
      await aapi('/auth/login', { method: 'POST', body: { email: e.target.email.value, password: e.target.password.value } });
      await loadMeta();
      location.hash = '#/painel';
    } catch (err) { toast(err.message, true); btn.disabled = false; }
  });
}

function forgotView() {
  authShell('Recuperar senha', 'Enviaremos um link de redefinição para o seu e-mail', html`
    <form class="fields" data-forgot><div class="field"><label for="f-email">E-mail cadastrado</label><input id="f-email" name="email" type="email" required></div>
      <button class="btn btn-primary">Enviar link</button><a href="#/login" style="text-align:center">Voltar</a></form>`);
  root.querySelector('[data-forgot]').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { const { data } = await aapi('/auth/forgot', { method: 'POST', body: { email: e.target.email.value } }); render(e.target, html`<p>${data.message}</p><a class="btn" href="#/login">Voltar ao login</a>`); } catch (err) { toast(err.message, true); }
  });
}

function resetView(token) {
  authShell('Nova senha', 'Crie uma senha com pelo menos 8 caracteres, letras e números', html`
    <form class="fields" data-reset><div class="field"><label for="r-pw">Nova senha</label><input id="r-pw" name="password" type="password" autocomplete="new-password" required></div>
      <button class="btn btn-primary">Salvar nova senha</button></form>`);
  root.querySelector('[data-reset]').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await aapi('/auth/reset', { method: 'POST', body: { token, password: e.target.password.value } }); toast('Senha redefinida. Faça login.'); location.hash = '#/login'; } catch (err) { toast(err.message, true); }
  });
}

// ---------------- Layout ----------------
async function loadMeta() {
  const { data } = await aapi('/meta');
  A.meta = data;
  A.user = data.user;
}

function sideTpl(counts) {
  const groups = {};
  A.meta.modules.filter((m) => !['menu', 'shortcuts', 'links'].includes(m.key) || modPerm(m, 'view')).forEach((m) => { (groups[m.group] ||= []).push(m); });
  const badge = { tickets: counts.ticketsPending, businesses: counts.businessesPending };
  return html`<aside class="side" data-side>
    <a class="side-brand" href="#/painel"><img src="${LOGO}" alt="" width="100" height="40"><span><b>Painel</b><small>${A.user.name}</small></span></a>
    <nav aria-label="Menu do painel">
      <a href="#/painel" data-nav="painel">${ic('grid')} Painel</a>
      ${can('customize', 'view') ? html`<a href="#/personalizar" data-nav="personalizar">${ic('sparkle')} Personalização</a>` : ''}
      ${Object.entries(groups).map(([g, mods]) => html`<div class="grp">${g}</div>${mods.map((m) => html`<a href="#/m/${m.key}" data-nav="m/${m.key}">${ic(m.icon)} ${m.label}${badge[m.key] ? html`<span class="badge">${badge[m.key]}</span>` : ''}</a>`)}`)}
      <div class="grp">Sistema</div>
      ${can('media', 'view') ? html`<a href="#/midia" data-nav="midia">${ic('image')} Biblioteca de mídia</a>` : ''}
      ${can('users', 'view') ? html`<a href="#/usuarios" data-nav="usuarios">${ic('users')} Usuários e permissões</a>` : ''}
      ${can('audit', 'view') ? html`<a href="#/auditoria" data-nav="auditoria">${ic('shield')} Auditoria</a>` : ''}
      ${can('settings', 'view') ? html`<a href="#/config" data-nav="config">${ic('lock')} Configurações e backup</a>` : ''}
      <a href="#/conta" data-nav="conta">${ic('user')} Minha conta</a>
      <a href="/" target="_blank" rel="noopener">${ic('external')} Ver o site</a>
      <a href="#" data-logout>${ic('back')} Sair</a>
    </nav></aside>`;
}

async function ensureLayout() {
  if (root.querySelector('[data-content]')) return root.querySelector('[data-content]');
  let counts = {};
  try { counts = (await aapi('/dashboard')).data.kpis; } catch { /* non-blocking */ }
  render(root, html`<div class="layout">${sideTpl(counts)}
    <div class="main">
      <header class="topbar"><button class="icon-btn menu-btn" data-menu aria-label="Abrir menu">${ic('menu')}</button>
        <span class="title" data-page-title></span><span class="sp"></span>
        <button class="icon-btn" data-notif aria-label="Notificações">${ic('alert')}<span class="dot" data-notif-n hidden></span></button>
        <a class="btn btn-sm" href="/" target="_blank" rel="noopener">${ic('eye')} <span class="hide-sm">Site</span></a></header>
      <div class="content" data-content></div>
    </div></div>`);
  const side = root.querySelector('[data-side]');
  root.querySelector('[data-menu]').addEventListener('click', (e) => { e.stopPropagation(); side.classList.toggle('open'); });
  document.addEventListener('click', (e) => { if (side.classList.contains('open') && !side.contains(e.target)) side.classList.remove('open'); });
  side.addEventListener('click', (e) => { if (e.target.closest('a[href^="#/"]')) side.classList.remove('open'); });
  root.querySelector('[data-logout]').addEventListener('click', async (e) => {
    e.preventDefault();
    await aapi('/auth/logout', { method: 'POST' }).catch(() => {});
    A.user = null;
    location.hash = '#/login';
  });
  root.querySelector('[data-notif]').addEventListener('click', showNotifications);
  pollNotifications();
  return root.querySelector('[data-content]');
}

async function pollNotifications() {
  try {
    const { data } = await aapi('/notifications');
    const dot = root.querySelector('[data-notif-n]');
    if (dot) { dot.hidden = !data.unread; dot.textContent = data.unread > 9 ? '9+' : data.unread; }
  } catch { /* offline */ }
}
setInterval(() => { if (A.user) pollNotifications(); }, 60000);

async function showNotifications() {
  const { data } = await aapi('/notifications');
  modal(html`<header><h2>Notificações</h2><button class="icon-btn" data-close aria-label="Fechar">${ic('close')}</button></header>
    ${data.items.length ? html`<ul class="feed">${data.items.map((n) => html`<li><a href="${n.link || '#/painel'}" data-close style="text-decoration:none;color:inherit;flex:1">${n.read ? '' : html`${pill('nova', 'yellow')} `}<b>${n.title}</b><small>${fmtDT(n.at)}</small></a></li>`)}</ul>` : html`<p class="muted">Nenhuma notificação.</p>`}`, { size: 'sm' });
  await aapi('/notifications/read', { method: 'POST' });
  pollNotifications();
}

// ---------------- Dashboard ----------------
const TYPE_LABELS = { denuncia: 'Denúncia', melhoria: 'Melhoria', infraestrutura: 'Infraestrutura', iluminacao: 'Iluminação', saude: 'Saúde', educacao: 'Educação', limpeza: 'Limpeza', outros: 'Outros' };

async function dashboardView(main) {
  setTitle('Painel');
  const { data } = await aapi('/dashboard');
  const k = data.kpis;
  const kpi = (label, value, iconName, href, cls = '') => html`<a class="kpi ${cls}" href="${href}"><span class="ic">${ic(iconName)}</span><small>${label}</small><b>${value}</b></a>`;
  const maxType = Math.max(1, ...data.ticketsByType.map((t) => t.n));
  const maxWeek = Math.max(1, ...data.ticketsByWeek.map((w) => w.n));
  const hour = new Date().getHours();
  render(main, html`
    <h1>${hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite'}, ${A.user.name.split(' ')[0]}.</h1>
    <p class="muted" style="margin-top:0">Resumo do portal em tempo real.</p>
    ${k.demo ? html`<div class="banner">${ic('sparkle')}<p>O portal tem <strong>${k.demo} itens de exemplo</strong> para você visualizar o layout. Substitua pelo conteúdo real ou remova todos de uma vez.</p>${can('settings', 'edit') ? html`<a class="btn btn-sm" href="#/config">Gerenciar</a>` : ''}</div>` : ''}
    ${k.businessesPending ? html`<div class="banner info">${ic('store')}<p><strong>${k.businessesPending} comércio(s)</strong> aguardando aprovação.</p><a class="btn btn-sm" href="#/m/businesses?status=pending">Revisar</a></div>` : ''}
    <div class="kpis">
      ${kpi('Solicitações pendentes', k.ticketsPending, 'megaphone', '#/m/tickets?status=recebida', k.ticketsPending ? 'hot' : '')}
      ${kpi('Denúncias recebidas', k.complaints, 'alert', '#/m/tickets?type=denuncia')}
      ${kpi('Notícias publicadas', k.newsPublished, 'newspaper', '#/m/news?status=published')}
      ${kpi('Notícias em rascunho', k.newsDraft, 'file', '#/m/news?status=draft', k.newsDraft ? 'alert' : '')}
      ${kpi('Vagas disponíveis', k.jobsOpen, 'briefcase', '#/m/jobs')}
      ${kpi('Cursos publicados', k.coursesPublished, 'graduation', '#/m/courses')}
      ${kpi('Comércios cadastrados', k.businesses, 'store', '#/m/businesses?status=approved')}
      ${kpi('Aguardando aprovação', k.businessesPending, 'clock', '#/m/businesses?status=pending', k.businessesPending ? 'alert' : '')}
    </div>
    <div class="grid2">
      <div class="card"><div class="card-h"><h2>Solicitações nas últimas 8 semanas</h2><span class="muted">${k.tickets} no total · ${k.newsScheduled} notícia(s) agendada(s)</span></div>
        ${data.ticketsByWeek.length ? html`<div class="cols" role="img" aria-label="Solicitações por semana">${data.ticketsByWeek.map((w) => html`<div><b>${w.n}</b><i style="height:${(w.n / maxWeek) * 100}%"></i>${w.day.slice(8, 10)}/${w.day.slice(5, 7)}</div>`)}</div>`
    : html`<p class="empty">As solicitações enviadas pelo site aparecerão aqui.</p>`}</div>
      <div class="card"><h2>Por categoria</h2>
        ${data.ticketsByType.length ? html`<div class="bars">${data.ticketsByType.map((t) => html`<div class="bar"><span>${TYPE_LABELS[t.k] || t.k}</span><span class="track"><span class="fill" style="width:${(t.n / maxType) * 100}%;display:block"></span></span><b>${t.n}</b></div>`)}</div>` : html`<p class="muted">Sem dados ainda.</p>`}
        ${data.ticketsByStatus.length ? html`<div class="row mt">${data.ticketsByStatus.map((s) => pill(`${(data.ticketStatus.find((x) => x.value === s.k) || {}).label || s.k}: ${s.n}`, 'gray'))}</div>` : ''}</div>
    </div>
    <div class="grid2 mt">
      <div class="card"><div class="card-h"><h2>Atividades recentes</h2>${can('audit', 'view') ? html`<a href="#/auditoria">Ver tudo</a>` : ''}</div>
        ${data.activity.length ? html`<ul class="feed">${data.activity.map((a) => html`<li><span>${ic(a.action === 'delete' ? 'trash' : a.action === 'login' ? 'user' : 'check')}</span><div>${a.summary}<small>${a.user_name} · ${fmtDT(a.at)}</small></div></li>`)}</ul>` : html`<p class="muted">Sem atividades para exibir.</p>`}</div>
      <div class="card"><h2>Notícias mais lidas</h2>
        ${data.topNews.length ? html`<ul class="feed">${data.topNews.map((n) => html`<li><a href="/noticias/${n.slug}" target="_blank" rel="noopener" style="flex:1">${n.title}</a><b>${n.views}</b></li>`)}</ul>` : html`<p class="muted">Nenhuma notícia publicada.</p>`}
        <div class="row mt">${can('news', 'create') ? html`<a class="btn btn-yellow" href="#/m/news/novo">${ic('newspaper')} Escrever notícia</a>` : ''}${can('customize', 'edit') ? html`<a class="btn" href="#/personalizar">${ic('sparkle')} Personalizar site</a>` : ''}</div></div>
    </div>`);
}

// ---------------- Router ----------------
async function route() {
  const hash = location.hash.slice(1) || '/painel';
  const [path, query = ''] = hash.split('?');
  const params = Object.fromEntries(new URLSearchParams(query));
  const parts = path.split('/').filter(Boolean);

  if (parts[0] === 'redefinir') return resetView(parts[1]);
  if (parts[0] === 'esqueci') return forgotView();
  if (!A.user) {
    try { await loadMeta(); } catch { return loginView(); }
  }
  if (parts[0] === 'login') { location.hash = '#/painel'; return null; }

  const main = await ensureLayout();
  root.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', path.slice(1) === a.dataset.nav || path.slice(1).startsWith(`${a.dataset.nav}/`)));
  render(main, html`<div class="boot"><div class="spinner" role="status" aria-label="Carregando"></div></div>`);
  window.scrollTo(0, 0);
  try {
    if (parts[0] === 'painel') return await dashboardView(main);
    if (parts[0] === 'personalizar') return await customizeView(main);
    if (parts[0] === 'midia') return await mediaView(main, params);
    if (parts[0] === 'usuarios') return await usersView(main);
    if (parts[0] === 'auditoria') return await auditView(main, params);
    if (parts[0] === 'config') return await settingsView(main);
    if (parts[0] === 'conta') return accountView(main);
    if (parts[0] === 'm') {
      const mod = A.meta.modules.find((m) => m.key === parts[1]);
      if (!mod) throw new Error('Módulo indisponível para o seu perfil.');
      return parts[2] ? await formView(main, mod, parts[2]) : await listView(main, mod, params);
    }
    throw new Error('Página não encontrada.');
  } catch (err) {
    if (err.status === 401) return null;
    render(main, html`<div class="card empty">${ic('alert')}<h2>${err.message}</h2><a class="btn" href="#/painel">Voltar ao painel</a></div>`);
    return null;
  }
}

window.addEventListener('hashchange', route);
route();
