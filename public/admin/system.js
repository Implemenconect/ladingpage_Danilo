import {
  A, html, ic, render, toast, qs, aapi, can, fmtDT, setTitle, confirmBox, modal, pill, pagerTpl, humanSize,
} from './core.js';

// ---------------- Biblioteca de mídia ----------------
export async function mediaView(main, params) {
  setTitle('Biblioteca de mídia');
  const { data, meta } = await aapi(`/media${qs(params)}`);
  const go = (p) => { location.hash = `#/midia${qs(p)}`; };
  render(main, html`
    <div class="card-h"><div><h1>Biblioteca de mídia</h1><p class="muted" style="margin:0">${meta.total} arquivo(s) · imagens convertidas para WEBP com versão para celular e sem metadados de localização.</p></div></div>
    ${can('media', 'create') ? html`<label class="drop" data-drop>${ic('upload')} <strong>Enviar imagens, PDFs ou vídeos</strong><br><small>Arraste aqui ou clique · até 60 MB por arquivo</small>
      <input type="file" class="sr-only" multiple accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.odt,video/mp4,video/webm"></label>` : ''}
    <div class="toolbar">
      <form class="search" data-s>${ic('search')}<input class="input" name="q" value="${params.q || ''}" placeholder="Buscar pelo nome"></form>
      <select data-f="kind"><option value="">Todos os tipos</option>${[['image', 'Imagens'], ['doc', 'Documentos'], ['video', 'Vídeos']].map(([v, l]) => html`<option value="${v}" ${params.kind === v ? 'selected' : ''}>${l}</option>`)}</select>
      <select data-f="folder"><option value="">Todas as pastas</option>${meta.folders.map((f) => html`<option value="${f.folder}" ${params.folder === f.folder ? 'selected' : ''}>${f.folder} (${f.n})</option>`)}</select>
    </div>
    ${data.length ? html`<div class="lib-grid">${data.map((x) => html`<button type="button" class="lib-item" data-id="${x.id}">
      <div class="pv">${x.mime.startsWith('image/') ? html`<img src="${x.variants.mobile || x.url}" alt="${x.alt || ''}" loading="lazy">` : ic(x.mime.startsWith('video/') ? 'play' : 'file')}</div>
      <div class="meta"><b>${x.original_name || x.filename}</b>${x.folder} · ${humanSize(x.size || 0)}</div></button>`)}</div>${pagerTpl(meta, (p) => go({ ...params, page: p }))}`
    : html`<div class="card empty">${ic('image')}<p>Nenhum arquivo encontrado.</p></div>`}`);
  main.querySelector('[data-s]').addEventListener('submit', (e) => { e.preventDefault(); go({ ...params, q: e.target.q.value, page: '' }); });
  main.querySelectorAll('[data-f]').forEach((s) => s.addEventListener('change', () => go({ ...params, [s.dataset.f]: s.value, page: '' })));
  const drop = main.querySelector('[data-drop]');
  if (drop) {
    const upload = async (files) => {
      if (!files.length) return;
      const fd = new FormData();
      [...files].forEach((f) => fd.append('files', f));
      fd.set('folder', params.folder || 'Geral');
      try { toast('Enviando…'); await aapi('/media', { method: 'POST', form: fd }); toast('Arquivos enviados.'); mediaView(main, params); } catch (err) { toast(err.message, true); }
    };
    drop.querySelector('input').addEventListener('change', (e) => upload(e.target.files));
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); upload(e.dataTransfer.files); });
  }
  main.querySelectorAll('[data-id]').forEach((b) => b.addEventListener('click', () => mediaDetail(data.find((x) => x.id === Number(b.dataset.id)), () => mediaView(main, params))));
}

function mediaDetail(x, refresh) {
  const isImg = x.mime.startsWith('image/');
  const abs = location.origin + x.url;
  const m = modal(html`<header><h2>${x.original_name || x.filename}</h2><button class="icon-btn" data-close aria-label="Fechar">${ic('close')}</button></header>
    <div class="grid2">
      <div style="background:repeating-conic-gradient(#eef1f6 0 25%,#fff 0 50%) 50%/14px 14px;border-radius:6px;display:grid;place-items:center;min-height:220px">
        ${isImg ? html`<img src="${x.url}?v=${Date.now()}" alt="" style="max-height:340px;max-width:100%">` : html`<div style="font-size:3rem">${ic('file')}</div>`}</div>
      <div class="fields">
        <div class="field"><label>Endereço do arquivo</label><div class="row"><input class="input" readonly value="${abs}"><button type="button" class="btn btn-sm" data-copy>${ic('copy')}</button></div></div>
        <p class="muted" style="margin:0">${x.mime} · ${humanSize(x.size || 0)}${x.width ? ` · ${x.width}×${x.height}px` : ''} · enviado em ${fmtDT(x.created_at)}</p>
        <div class="field"><label for="m-folder">Pasta</label><input id="m-folder" class="input" value="${x.folder}"></div>
        <div class="field"><label for="m-alt">Texto alternativo (acessibilidade)</label><input id="m-alt" class="input" value="${x.alt || ''}"></div>
        <div data-usage class="muted">Verificando uso…</div>
        <div class="row">
          ${can('media', 'edit') ? html`<button type="button" class="btn btn-primary" data-save>${ic('check')} Salvar</button>` : ''}
          ${can('media', 'edit') && isImg ? html`<label class="btn">${ic('upload')} Substituir imagem<input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" data-replace></label>` : ''}
          <a class="btn" href="${x.url}" target="_blank" rel="noopener">${ic('external')} Abrir</a>
          ${can('media', 'delete') ? html`<button type="button" class="btn btn-danger" data-del>${ic('trash')} Excluir</button>` : ''}
        </div>
      </div>
    </div>`);
  const el = m.el;
  aapi(`/media/${x.id}/usage`).then(({ data }) => render(el.querySelector('[data-usage]'), data.length
    ? html`<strong>Em uso em:</strong><ul style="margin:4px 0 0;padding-left:18px">${data.map((u) => html`<li>${u.module}: ${u.label || ''}</li>`)}</ul>`
    : html`${pill('Não utilizado', 'gray')} pode ser excluído com segurança.`));
  el.querySelector('[data-copy]').addEventListener('click', () => navigator.clipboard.writeText(abs).then(() => toast('Endereço copiado.')));
  el.querySelector('[data-save]')?.addEventListener('click', async () => {
    try { await aapi(`/media/${x.id}`, { method: 'PUT', body: { folder: el.querySelector('#m-folder').value, alt: el.querySelector('#m-alt').value } }); toast('Salvo.'); m.close(); refresh(); } catch (err) { toast(err.message, true); }
  });
  el.querySelector('[data-replace]')?.addEventListener('change', async (e) => {
    const fd = new FormData();
    fd.set('file', e.target.files[0]);
    try { await aapi(`/media/${x.id}/replace`, { method: 'POST', form: fd }); toast('Imagem substituída em todo o site.'); m.close(); refresh(); } catch (err) { toast(err.message, true); }
  });
  el.querySelector('[data-del]')?.addEventListener('click', async () => {
    try {
      await aapi(`/media/${x.id}`, { method: 'DELETE' });
    } catch (err) {
      if (err.status !== 409) { toast(err.message, true); return; }
      if (!await confirmBox('Este arquivo está em uso. Excluir mesmo assim?', { danger: true, ok: 'Excluir', detail: 'As páginas que o usam ficarão sem a imagem/arquivo.' })) return;
      await aapi(`/media/${x.id}?force=1`, { method: 'DELETE' });
    }
    toast('Arquivo excluído.');
    m.close();
    refresh();
  });
}

// ---------------- Usuários e permissões ----------------
export async function usersView(main) {
  setTitle('Usuários e permissões');
  const { data } = await aapi('/users');
  render(main, html`<div class="card-h"><div><h1>Usuários e permissões</h1><p class="muted" style="margin:0">Defina perfis e ajuste permissões por módulo.</p></div>
    ${can('users', 'create') ? html`<button class="btn btn-yellow" data-new>${ic('users')} Novo usuário</button>` : ''}</div>
    <div class="table-wrap"><table class="list"><thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Situação</th><th>Último acesso</th></tr></thead>
    <tbody>${data.map((u) => html`<tr data-href="${u.id}"><td class="title">${u.name}${u.id === A.user.id ? ' (você)' : ''}</td><td data-l="E-mail">${u.email}</td>
      <td data-l="Perfil">${pill(A.meta.roles[u.role].label, u.role === 'admin' ? 'navy' : 'blue')}${u.permissions && Object.keys(u.permissions).length ? html` ${pill('personalizado', 'yellow')}` : ''}</td>
      <td data-l="Situação">${u.active ? pill('Ativo', 'green') : pill('Inativo', 'gray')}</td><td data-l="Último acesso" class="muted">${u.last_login ? fmtDT(u.last_login) : 'nunca'}</td></tr>`)}</tbody></table></div>
    <div class="card mt"><h2>O que cada perfil pode fazer</h2><ul class="muted" style="margin:0;padding-left:18px">
      <li><b>Administrador geral</b> — acesso total: configurações, usuários, publicação e personalização.</li>
      <li><b>Editor</b> — cria, edita e publica conteúdos e páginas; não altera configurações críticas nem usuários.</li>
      <li><b>Atendente</b> — visualiza denúncias e solicitações, atualiza status e registra observações.</li>
      <li><b>Colaborador</b> — cadastra conteúdos conforme as permissões concedidas (por padrão, rascunhos de notícias).</li></ul></div>`);
  main.querySelector('[data-new]')?.addEventListener('click', () => userForm(null, () => usersView(main)));
  main.querySelectorAll('tr[data-href]').forEach((tr) => tr.addEventListener('click', () => {
    if (can('users', 'edit')) userForm(data.find((u) => u.id === Number(tr.dataset.href)), () => usersView(main));
  }));
}

const ACTION_LABELS = { view: 'Ver', create: 'Criar', edit: 'Editar', delete: 'Excluir', publish: 'Publicar' };
const SYS_LABELS = { customize: 'Personalização', media: 'Biblioteca de mídia', users: 'Usuários', settings: 'Configurações', audit: 'Auditoria' };

function userForm(u, done) {
  const isNew = !u;
  const user = u || { name: '', email: '', role: 'editor', active: true, permissions: null };
  const rows = [...A.meta.allModules.map((m) => [m.key, m.label]), ...Object.entries(SYS_LABELS)];
  const perms = user.permissions || {};
  const m = modal(html`<header><h2>${isNew ? 'Novo usuário' : user.name}</h2><button class="icon-btn" data-close aria-label="Fechar">${ic('close')}</button></header>
    <form data-uf class="fields two">
      <div class="field"><label for="u-name">Nome</label><input id="u-name" name="name" value="${user.name}" required></div>
      <div class="field"><label for="u-email">E-mail</label><input id="u-email" name="email" type="email" value="${user.email}" required autocomplete="off"></div>
      <div class="field"><label for="u-role">Perfil</label><select id="u-role" name="role">${Object.entries(A.meta.roles).map(([k, r]) => html`<option value="${k}" ${user.role === k ? 'selected' : ''}>${r.label}</option>`)}</select></div>
      <div class="field"><label for="u-pw">${isNew ? 'Senha inicial' : 'Nova senha (opcional)'}</label><input id="u-pw" name="password" type="password" autocomplete="new-password" placeholder="mín. 8 caracteres, letras e números"></div>
      <div class="field"><label class="switch"><input type="checkbox" name="active" ${user.active ? 'checked' : ''}> Usuário ativo</label></div>
      <div class="field full" data-perm-box>
        <label class="switch"><input type="checkbox" data-custom ${Object.keys(perms).length ? 'checked' : ''}> Personalizar permissões por módulo</label>
        <small>Sem personalização, valem as permissões padrão do perfil. Administradores sempre têm acesso total.</small>
        <div data-matrix style="overflow-x:auto;margin-top:8px" ${Object.keys(perms).length ? '' : 'hidden'}>
          <table class="list perm-table"><thead><tr><th>Módulo</th>${Object.values(ACTION_LABELS).map((l) => html`<th>${l}</th>`)}</tr></thead>
          <tbody>${rows.map(([k, l]) => html`<tr><td>${l}</td>${Object.keys(ACTION_LABELS).map((a) => html`<td><input type="checkbox" data-pk="${k}" data-pa="${a}" ${(perms[k] || []).includes(a) ? 'checked' : ''} aria-label="${l}: ${ACTION_LABELS[a]}"></td>`)}</tr>`)}</tbody></table></div>
      </div>
    </form>
    <div class="row" style="justify-content:space-between;margin-top:16px">
      ${!isNew && can('users', 'delete') && user.id !== A.user.id ? html`<button class="btn btn-danger" data-del>${ic('trash')} Excluir</button>` : html`<span></span>`}
      <div class="row"><button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-save>${ic('check')} Salvar</button></div></div>`);
  const el = m.el;
  el.querySelector('[data-custom]').addEventListener('change', (e) => { el.querySelector('[data-matrix]').hidden = !e.target.checked; });
  el.querySelector('[data-save]').addEventListener('click', async () => {
    const f = el.querySelector('[data-uf]');
    const body = { name: f.name.value, email: f.email.value, role: f.role.value, active: f.active.checked, password: f.password.value || undefined };
    if (el.querySelector('[data-custom]').checked) {
      body.permissions = {};
      el.querySelectorAll('[data-pk]:checked').forEach((c) => { (body.permissions[c.dataset.pk] ||= []).push(c.dataset.pa); });
    } else body.permissions = null;
    try {
      await aapi(isNew ? '/users' : `/users/${user.id}`, { method: isNew ? 'POST' : 'PUT', body });
      toast('Usuário salvo.');
      m.close();
      done();
    } catch (err) { toast(err.message, true); }
  });
  el.querySelector('[data-del]')?.addEventListener('click', async () => {
    if (!await confirmBox(`Excluir ${user.name}?`, { danger: true, ok: 'Excluir' })) return;
    try { await aapi(`/users/${user.id}`, { method: 'DELETE' }); toast('Usuário excluído.'); m.close(); done(); } catch (err) { toast(err.message, true); }
  });
}

// ---------------- Auditoria ----------------
const ACT = { create: 'Criou', update: 'Editou', delete: 'Excluiu', publish: 'Publicou', login: 'Entrou', logout: 'Saiu', upload: 'Enviou', export: 'Exportou', backup: 'Backup', restore: 'Restaurou', reorder: 'Reordenou', note: 'Observação', download: 'Baixou', password_change: 'Senha', password_reset: 'Senha' };

export async function auditView(main, params) {
  setTitle('Registro de auditoria');
  const { data, meta } = await aapi(`/audit${qs(params)}`);
  render(main, html`<div class="card-h"><div><h1>Registro de auditoria</h1><p class="muted" style="margin:0">Quem fez o quê e quando. Este registro não pode ser editado pelo painel.</p></div></div>
    <div class="table-wrap"><table class="list"><thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Detalhe</th></tr></thead>
    <tbody>${data.map((a) => html`<tr><td class="muted">${fmtDT(a.at)}</td><td data-l="Quem">${a.user_name}</td><td data-l="Ação">${pill(ACT[a.action] || a.action, a.action === 'delete' ? 'red' : a.action === 'publish' ? 'green' : 'gray')}</td><td data-l="Detalhe">${a.summary}</td></tr>`)}</tbody></table></div>
    ${pagerTpl(meta, (p) => { location.hash = `#/auditoria${qs({ ...params, page: p })}`; })}`);
}

// ---------------- Configurações gerais / backup ----------------
export async function settingsView(main) {
  setTitle('Configurações e segurança');
  const [{ data: backups }, { data: dash }] = await Promise.all([aapi('/backups'), aapi('/dashboard')]);
  render(main, html`<h1>Configurações e segurança</h1>
    <div class="grid2">
      <div>
        <div class="card"><div class="card-h"><h2>Backups do banco de dados</h2>${can('settings', 'edit') ? html`<button class="btn btn-primary btn-sm" data-backup>${ic('download')} Gerar backup agora</button>` : ''}</div>
          <p class="muted">Um backup automático é gerado diariamente; os 14 mais recentes são mantidos na pasta <code>backups/</code> do servidor. Arquivos enviados ficam em <code>public/uploads</code> e <code>data/ticket-files</code> — inclua-os na rotina de cópia do servidor.</p>
          ${backups.length ? html`<ul class="feed">${backups.map((b) => html`<li><span style="flex:1">${b.name}<small>${humanSize(b.size)}</small></span>${can('settings', 'edit') ? html`<a class="btn btn-sm" href="/api/admin/backups/${encodeURIComponent(b.name)}">${ic('download')} Baixar</a>` : ''}</li>`)}</ul>` : html`<p class="muted">Nenhum backup ainda.</p>`}
        </div>
        <div class="card"><h2>Conteúdo de exemplo</h2>
          <p class="muted">${dash.kpis.demo ? `Há ${dash.kpis.demo} itens de demonstração marcados com o selo “Exemplo” no site.` : 'Não há conteúdo de exemplo no portal.'}</p>
          ${dash.kpis.demo && can('settings', 'edit') ? html`<button class="btn btn-danger" data-clear-demo>${ic('trash')} Remover todo o conteúdo de exemplo</button>` : ''}</div>
      </div>
      <div>
        <div class="card"><h2>Atalhos de configuração</h2><div class="fields">
          <a class="btn" href="#/personalizar">${ic('layout')} Identidade, contatos, redes, SEO e rodapé</a>
          <a class="btn" href="#/m/links">${ic('link')} Links da Câmara e Prefeitura</a>
          <a class="btn" href="#/personalizar">${ic('shield')} Política de privacidade (LGPD)</a></div></div>
        <div class="card"><h2>Segurança</h2><ul class="muted" style="margin:0;padding-left:18px">
          <li>Senhas com hash <b>scrypt</b>; sessões em cookie <b>httpOnly</b> com expiração de 7 dias.</li>
          <li>Proteção contra CSRF, limite de tentativas de login e de envios públicos.</li>
          <li>Denúncias anônimas não armazenam nome, contato nem IP; fotos têm metadados removidos.</li>
          <li>Anexos de denúncias ficam fora da pasta pública, acessíveis só à equipe autorizada.</li>
          <li>E-mail de recuperação: ${A.meta.mail ? pill('SMTP configurado', 'green') : pill('SMTP não configurado — link vai para o log do servidor', 'yellow')}</li></ul></div>
      </div>
    </div>`);
  main.querySelector('[data-backup]')?.addEventListener('click', async () => {
    try { const { data } = await aapi('/backups', { method: 'POST' }); toast(`Backup ${data.name} gerado.`); settingsView(main); } catch (err) { toast(err.message, true); }
  });
  main.querySelector('[data-clear-demo]')?.addEventListener('click', async () => {
    if (!await confirmBox('Remover todo o conteúdo de exemplo?', { danger: true, ok: 'Remover', detail: 'Notícias, vagas, cursos, comércios, locais e páginas marcados como “Exemplo” serão excluídos.' })) return;
    try { const { data } = await aapi('/demo/clear', { method: 'POST' }); toast(`${data.removed} itens removidos.`); settingsView(main); } catch (err) { toast(err.message, true); }
  });
}

// ---------------- Minha conta ----------------
export function accountView(main) {
  setTitle('Minha conta');
  render(main, html`<h1>Minha conta</h1>
    <div class="card" style="max-width:520px"><p><b>${A.user.name}</b><br><span class="muted">${A.user.email} · ${A.meta.roles[A.user.role].label}</span></p>
      <form class="fields" data-pw>
        <h2>Alterar senha</h2>
        <div class="field"><label for="pw-c">Senha atual</label><input id="pw-c" type="password" name="current" autocomplete="current-password" required></div>
        <div class="field"><label for="pw-n">Nova senha</label><input id="pw-n" type="password" name="password" autocomplete="new-password" required><small>Mínimo de 8 caracteres, com letras e números.</small></div>
        <button class="btn btn-primary">${ic('lock')} Alterar senha</button>
      </form></div>`);
  main.querySelector('[data-pw]').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await aapi('/auth/password', { method: 'POST', body: { current: e.target.current.value, password: e.target.password.value } }); toast('Senha alterada.'); e.target.reset(); } catch (err) { toast(err.message, true); }
  });
}
