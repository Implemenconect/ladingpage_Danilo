import {
  html, ic, render, api, state, nav, toast, fmtDate, waLink, safeHref, TICKET_ICONS, TICKET_STATUS,
} from './lib.js';

const pageHeroLite = (eyebrow, title, intro) => html`<section class="page-hero"><div class="wrap">
  <nav class="crumbs"><a href="/">Início</a><span>/</span><span>${title}</span></nav>
  <span class="eyebrow" style="margin-top:14px"><span class="tricolor"></span>${eyebrow}</span><h1>${title}</h1>${intro ? html`<p>${intro}</p>` : ''}
</div></section>`;

const MAX_FILES = 5;
const MAX_SIZE = 8 * 1024 * 1024;

function filesPicker(files, onChange) {
  const id = `f${Math.random().toString(36).slice(2, 7)}`;
  setTimeout(() => {
    const input = document.getElementById(id);
    if (!input) return;
    input.addEventListener('change', () => {
      const add = [...input.files].filter((f) => {
        if (f.size > MAX_SIZE) { toast(`"${f.name}" passa de 8 MB.`, true); return false; }
        if (!/^image\/(jpeg|png|webp)$|^application\/pdf$/.test(f.type)) { toast(`"${f.name}": envie JPG, PNG, WEBP ou PDF.`, true); return false; }
        return true;
      });
      onChange([...files, ...add].slice(0, MAX_FILES));
    });
    input.parentElement.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => onChange(files.filter((_, i) => i !== Number(b.dataset.rm)))));
  });
  return html`<label class="dropzone" for="${id}">${ic('upload')}<span>Adicionar fotos ou PDF</span><small class="hint">Até ${MAX_FILES} arquivos de 8 MB · os dados de localização (GPS) das fotos são removidos</small></label>
    <input id="${id}" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple class="sr-only">
    ${files.length ? html`<div class="files-preview">${files.map((f, i) => html`<div>${f.type.startsWith('image/') ? html`<img src="${URL.createObjectURL(f)}" alt="">` : f.name}<button type="button" data-rm="${i}" aria-label="Remover ${f.name}">${ic('close')}</button></div>`)}</div>` : ''}`;
}

// ---------------- Denúncias / solicitações (wizard) ----------------
export function ticketView(main, _p, query) {
  const types = state.site.ticketTypes;
  const st = {
    step: 1, anonymous: null, type: types.some((t) => t.value === query.get('tipo')) ? query.get('tipo') : '',
    name: '', contact: '', consent: false, description: '', neighborhood: '', location: '', files: [], sending: false,
  };
  document.title = `Denúncias e solicitações — ${state.site.settings.identity.councilorName}`;
  const STEPS = ['Como você quer enviar', 'Sobre o que é', 'Conte os detalhes', 'Revise e envie'];

  const stepView = () => {
    if (st.step === 1) {
      return html`<h2>Como você quer enviar?</h2>
        <div class="mode-pick" role="group" aria-label="Modalidade">
          <button type="button" class="mode" data-mode="1" aria-pressed="${st.anonymous === true}"><span class="ic">${ic('eyeoff')}</span><span><strong>Anônima</strong><span>Sem nome, telefone ou e-mail. Ideal para denúncias.</span></span></button>
          <button type="button" class="mode" data-mode="0" aria-pressed="${st.anonymous === false}"><span class="ic">${ic('user')}</span><span><strong>Identificada</strong><span>Receba retorno do gabinete pelo seu contato.</span></span></button>
        </div>
        ${st.anonymous === true ? html`<div class="notice safe" style="margin-top:16px">${ic('shieldcheck')}<p><strong>Sua identidade fica protegida.</strong> Não pedimos dados pessoais, não registramos o endereço IP do envio e removemos metadados (inclusive GPS) das fotos. Guarde o protocolo e o código para acompanhar. Evite escrever na descrição informações que revelem quem você é.</p></div>` : ''}
        ${st.anonymous === false ? html`<div class="form" style="margin-top:16px">
          <div class="form-row">
            <div class="field"><label for="t-name">Seu nome</label><input id="t-name" name="name" value="${st.name}" autocomplete="name" maxlength="120"></div>
            <div class="field"><label for="t-contact">Telefone ou e-mail *</label><input id="t-contact" name="contact" value="${st.contact}" autocomplete="tel" maxlength="120" required></div>
          </div>
          <label class="check"><input type="checkbox" name="consent" ${st.consent ? 'checked' : ''}> <span>Autorizo o uso destes dados exclusivamente para o retorno sobre esta solicitação, conforme a <a href="/privacidade" target="_blank">política de privacidade</a>.</span></label>
        </div>` : ''}`;
    }
    if (st.step === 2) {
      return html`<h2>Sobre o que é?</h2>
        <div class="cat-grid" role="group" aria-label="Categoria">${types.map((t) => html`<button type="button" class="cat" data-type="${t.value}" aria-pressed="${st.type === t.value}">${ic(TICKET_ICONS[t.value])}${t.label}</button>`)}</div>`;
    }
    if (st.step === 3) {
      return html`<h2>Conte os detalhes</h2><div class="form">
        <div class="field"><label for="t-desc">O que está acontecendo? *</label><textarea id="t-desc" name="description" maxlength="4000" required placeholder="Descreva a situação, desde quando acontece e quem é afetado.">${st.description}</textarea><small data-count>${st.description.length}/4000</small></div>
        <div class="form-row">
          <div class="field"><label for="t-nb">Bairro</label><input id="t-nb" name="neighborhood" value="${st.neighborhood}" maxlength="120" placeholder="Ex.: Centro"></div>
          <div class="field"><label for="t-loc">Rua / ponto de referência</label><input id="t-loc" name="location" value="${st.location}" maxlength="300" placeholder="Ex.: Em frente à praça"></div>
        </div>
        <div class="field"><span class="label">Fotos e anexos (opcional)</span><div data-files>${filesPicker(st.files, (f) => { capture(); st.files = f; draw(); })}</div></div>
        ${st.anonymous ? html`<div class="notice warn">${ic('alert')}<p>Fotos podem mostrar rostos, placas ou a fachada da sua casa. Confira antes de enviar se quiser manter o anonimato.</p></div>` : ''}
      </div>`;
    }
    const type = types.find((t) => t.value === st.type);
    return html`<h2>Revise e envie</h2>
      <dl class="fact" style="display:grid;gap:10px;margin:0">
        <div><dt class="hint">Modalidade</dt><dd style="margin:0;font-weight:700">${st.anonymous ? 'Anônima' : `Identificada — ${st.name || 'sem nome'} · ${st.contact}`}</dd></div>
        <div><dt class="hint">Categoria</dt><dd style="margin:0;font-weight:700">${type ? type.label : ''}</dd></div>
        <div><dt class="hint">Descrição</dt><dd style="margin:0;white-space:pre-line">${st.description}</dd></div>
        ${st.neighborhood || st.location ? html`<div><dt class="hint">Local</dt><dd style="margin:0">${[st.neighborhood, st.location].filter(Boolean).join(' · ')}</dd></div>` : ''}
        <div><dt class="hint">Anexos</dt><dd style="margin:0">${st.files.length ? `${st.files.length} arquivo(s)` : 'Nenhum'}</dd></div>
      </dl>
      <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">`;
  };

  const validate = () => {
    if (st.step === 1) {
      if (st.anonymous === null) return 'Escolha se o envio será anônimo ou identificado.';
      if (st.anonymous === false && !st.contact.trim()) return 'Informe um telefone ou e-mail para retorno.';
      if (st.anonymous === false && !st.consent) return 'Marque a autorização de uso dos dados para retorno.';
    }
    if (st.step === 2 && !st.type) return 'Escolha uma categoria.';
    if (st.step === 3 && st.description.trim().length < 15) return 'Descreva com pelo menos 15 caracteres.';
    return '';
  };

  const capture = () => {
    main.querySelectorAll('input[name], textarea[name]').forEach((el) => {
      if (el.name === 'consent') st.consent = el.checked;
      else if (el.name in st) st[el.name] = el.value;
    });
  };

  async function submit() {
    st.sending = true; draw();
    const fd = new FormData();
    fd.set('anonymous', st.anonymous ? '1' : '0');
    fd.set('type', st.type);
    fd.set('description', st.description);
    fd.set('neighborhood', st.neighborhood);
    fd.set('location', st.location);
    fd.set('website', main.querySelector('.hp')?.value || '');
    if (!st.anonymous) { fd.set('name', st.name); fd.set('contact', st.contact); fd.set('consent', st.consent ? '1' : '0'); }
    st.files.forEach((f) => fd.append('attachments', f));
    try {
      const { data } = await api('/tickets', { method: 'POST', form: fd });
      success(data);
    } catch (err) {
      st.sending = false; draw(); toast(err.message, true);
    }
  }

  function success({ protocol, code }) {
    const receipt = `Protocolo: ${protocol}\nCódigo de acompanhamento: ${code}\nAcompanhe em: ${location.origin}/acompanhar`;
    render(main, html`${pageHeroLite('Enviado', 'Recebemos sua solicitação')}
      <div class="wrap page-body"><div class="article">
        <div class="protocol-box">
          ${ic('shieldcheck')}
          <div class="pair">
            <div><small>Protocolo</small><div class="code">${protocol}</div></div>
            <div><small>Código de acompanhamento</small><div class="code">${code}</div></div>
          </div>
          <p style="color:var(--muted)">Anote ou salve os dois. Por segurança, o código <strong>não pode ser recuperado</strong>${st.anonymous ? ', pois não temos como identificar você' : ''}.</p>
          <div class="actions">
            <button class="btn btn-yellow" data-copy>${ic('copy')} Copiar</button>
            <button class="btn btn-ghost" data-save>${ic('download')} Salvar comprovante</button>
            <a class="btn btn-ghost" href="/acompanhar?protocolo=${protocol}&codigo=${code}">${ic('search')} Acompanhar</a>
          </div>
        </div>
      </div></div>`);
    main.querySelector('[data-copy]').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(receipt); toast('Copiado!'); } catch { toast('Selecione e copie manualmente.', true); }
    });
    main.querySelector('[data-save]').addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([receipt], { type: 'text/plain' }));
      a.download = `protocolo-${protocol}.txt`;
      a.click();
    });
    window.scrollTo(0, 0);
  }

  function draw() {
    render(main, html`${pageHeroLite('Participe', 'Denúncias e solicitações', 'Registre problemas da cidade. Toda demanda recebe protocolo e pode ser acompanhada.')}
      <div class="wrap page-body"><div class="article">
        <div class="steps" aria-hidden="true">${STEPS.map((_, i) => html`<i class="${i < st.step ? 'on' : ''}"></i>`)}</div>
        <p class="step-label">Etapa ${st.step} de ${STEPS.length} · ${STEPS[st.step - 1]}</p>
        <form class="form-card" novalidate data-wizard>
          ${stepView()}
          <div style="display:flex;gap:10px;justify-content:space-between;margin-top:24px">
            ${st.step > 1 ? html`<button type="button" class="btn btn-line" data-back>${ic('back')} Voltar</button>` : html`<span></span>`}
            ${st.step < 4 ? html`<button type="submit" class="btn btn-navy">Continuar ${ic('arrow')}</button>`
              : html`<button type="submit" class="btn btn-yellow" ${st.sending ? 'disabled' : ''}>${st.sending ? 'Enviando…' : html`${ic('check')} Enviar solicitação`}</button>`}
          </div>
        </form>
        <p class="hint" style="margin-top:14px">${ic('lock')} Já enviou? <a href="/acompanhar">Acompanhe pelo protocolo</a>.</p>
      </div></div>`);
    const form = main.querySelector('[data-wizard]');
    form.addEventListener('click', (e) => {
      const m = e.target.closest('[data-mode]');
      if (m) { capture(); st.anonymous = m.dataset.mode === '1'; draw(); return; }
      const t = e.target.closest('[data-type]');
      if (t) { st.type = t.dataset.type; st.step = 3; draw(); return; }
      if (e.target.closest('[data-back]')) { capture(); st.step -= 1; draw(); }
    });
    const desc = form.querySelector('textarea');
    desc?.addEventListener('input', () => { form.querySelector('[data-count]').textContent = `${desc.value.length}/4000`; });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      capture();
      const err = validate();
      if (err) { toast(err, true); return; }
      if (st.step < 4) { st.step += 1; draw(); main.querySelector('.steps')?.scrollIntoView({ block: 'center' }); return; }
      submit();
    });
  }
  draw();
}

// ---------------- Acompanhar protocolo ----------------
export async function trackView(main, _p, query) {
  const protocol = (query.get('protocolo') || '').toUpperCase();
  const code = (query.get('codigo') || '').toUpperCase();
  document.title = `Acompanhar protocolo — ${state.site.settings.identity.councilorName}`;
  let result = '';
  if (protocol && code) {
    try {
      const { data } = await api(`/tickets/track?protocol=${encodeURIComponent(protocol)}&code=${encodeURIComponent(code)}`);
      const idx = TICKET_STATUS.findIndex(([v]) => v === data.status);
      const type = state.site.ticketTypes.find((t) => t.value === data.type);
      result = html`<div class="form-card" style="margin-top:20px">
        <div class="meta"><span class="tag navy">${data.protocol}</span><span>${type ? type.label : ''}</span><span>Aberto em ${fmtDate(data.created_at, { long: true })}</span></div>
        ${data.status === 'arquivada' ? html`<div class="notice warn" style="margin-top:14px">${ic('alert')}<p>Esta solicitação foi arquivada.</p></div>` : html`
        <ol class="status-track">${TICKET_STATUS.map(([v, l], i) => html`<li class="${i < idx ? 'done' : ''}${i === idx ? ' current' : ''}"><span class="dot">${i <= idx ? ic('check') : ''}</span><div><strong>${l}</strong>${i === idx ? html`<br><small>Situação atual</small>` : ''}</div></li>`)}</ol>`}
        ${data.public_reply ? html`<div class="notice" style="margin-top:8px">${ic('chat')}<p><strong>Resposta do gabinete:</strong><br>${data.public_reply}</p></div>` : ''}
        ${data.history.length ? html`<h3 style="margin-top:20px;font-size:1rem">Histórico</h3><ul class="docs">${data.history.map((h) => html`<li><span class="contact-card" style="padding:10px 14px">${ic('clock')}<span>${h.change}<small>${fmtDate(h.at)}</small></span></span></li>`)}</ul>` : ''}
      </div>`;
    } catch (err) {
      result = html`<div class="notice warn" style="margin-top:20px">${ic('alert')}<p>${err.message}</p></div>`;
    }
  }
  render(main, html`${pageHeroLite('Protocolo', 'Acompanhar solicitação', 'Informe o protocolo e o código de acompanhamento recebidos no envio.')}
    <div class="wrap page-body"><div class="article">
      <form class="form-card form" data-track>
        <div class="form-row">
          <div class="field"><label for="p">Protocolo</label><input id="p" name="protocol" value="${protocol}" required placeholder="Ex.: 2026-AB12CD" autocomplete="off" style="text-transform:uppercase"></div>
          <div class="field"><label for="c">Código</label><input id="c" name="code" value="${code}" required placeholder="6 caracteres" autocomplete="off" style="text-transform:uppercase"></div>
        </div>
        <button class="btn btn-navy">${ic('search')} Consultar</button>
      </form>
      ${result}
    </div></div>`);
  main.querySelector('[data-track]').addEventListener('submit', (e) => {
    e.preventDefault();
    nav.go(`/acompanhar?protocolo=${encodeURIComponent(e.target.protocol.value.trim())}&codigo=${encodeURIComponent(e.target.code.value.trim())}`);
  });
}

// ---------------- Fale comigo ----------------
export function contactView(main) {
  const s = state.site.settings;
  const c = s.contact;
  document.title = `Fale comigo — ${s.identity.councilorName}`;
  const wa = waLink(c.whatsapp, c.whatsappMessage);
  const cards = [
    wa && html`<a class="contact-card" href="${wa}" target="_blank" rel="noopener"><span class="ic" style="background:#1FA855;color:#fff">${ic('whatsapp')}</span><span><small>WhatsApp do gabinete</small><strong>${c.whatsapp}</strong></span></a>`,
    c.phone && html`<a class="contact-card" href="tel:${c.phone.replace(/[^\d+]/g, '')}"><span class="ic">${ic('phone')}</span><span><small>Telefone</small><strong>${c.phone}</strong></span></a>`,
    c.email && html`<a class="contact-card" href="mailto:${c.email}"><span class="ic">${ic('mail')}</span><span><small>E-mail</small><strong>${c.email}</strong></span></a>`,
    c.address && html`<a class="contact-card" href="${c.mapsUrl ? safeHref(c.mapsUrl) : `https://www.google.com/maps/search/${encodeURIComponent(c.address)}`}" target="_blank" rel="noopener"><span class="ic">${ic('pin')}</span><span><small>Gabinete${c.hours ? ` · ${c.hours}` : ''}</small><strong>${c.address}</strong></span></a>`,
  ].filter(Boolean);
  render(main, html`${pageHeroLite('Contato', 'Fale comigo', 'Escolha o canal mais prático. Mensagens pelo formulário geram protocolo para acompanhamento.')}
    <div class="wrap page-body"><div class="two-col">
      <div>
        ${cards.length ? html`<div class="contact-cards">${cards}</div>` : ''}
        <form class="form-card form" style="margin-top:20px" data-contact novalidate>
          <h2 style="margin:0">Envie uma mensagem</h2>
          <div class="form-row">
            <div class="field"><label for="c-name">Nome *</label><input id="c-name" name="name" required maxlength="120" autocomplete="name"></div>
            <div class="field"><label for="c-contact">Telefone ou e-mail *</label><input id="c-contact" name="contact" required maxlength="120"></div>
          </div>
          <div class="field"><label for="c-msg">Mensagem *</label><textarea id="c-msg" name="description" required maxlength="4000"></textarea></div>
          <label class="check"><input type="checkbox" name="consent" value="1" required> <span>Autorizo o uso dos meus dados para receber resposta, conforme a <a href="/privacidade" target="_blank">política de privacidade</a>.</span></label>
          <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
          <button class="btn btn-navy">${ic('chat')} Enviar mensagem</button>
        </form>
      </div>
      <aside>
        <div class="aside-box" style="background:var(--navy);color:var(--white);border:0">
          <h3>${ic('megaphone')} Quer denunciar?</h3>
          <p style="color:var(--muted)">Use o canal de denúncias — ele permite envio anônimo e com fotos.</p>
          <a class="btn btn-yellow btn-block" href="/denuncias">Fazer denúncia</a>
        </div>
      </aside>
    </div></div>`);
  main.querySelector('[data-contact]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const fd = new FormData(f);
    fd.set('type', 'outros');
    fd.set('anonymous', '0');
    if (!f.consent.checked) { toast('Marque a autorização de uso dos dados.', true); return; }
    const btn = f.querySelector('button');
    btn.disabled = true;
    try {
      const { data } = await api('/tickets', { method: 'POST', form: fd });
      f.reset();
      render(f, html`<div class="notice safe">${ic('check')}<p><strong>Mensagem enviada!</strong> Protocolo <strong>${data.protocol}</strong> · código <strong>${data.code}</strong>. <a href="/acompanhar?protocolo=${data.protocol}&codigo=${data.code}">Acompanhar</a></p></div>`);
    } catch (err) { toast(err.message, true); btn.disabled = false; }
  });
}

// ---------------- Cadastro de comércio ----------------
export const bizRequestForm = () => html`<form class="form-card form" data-biz-form novalidate>
  <div><span class="eyebrow"><span class="tricolor"></span>Gratuito</span><h2 style="margin:0">Cadastre seu comércio</h2>
  <p class="hint" style="margin-top:6px">O cadastro passa por aprovação da equipe antes de aparecer no portal.</p></div>
  <div class="form-row">
    <div class="field"><label for="b-name">Nome do estabelecimento *</label><input id="b-name" name="name" required maxlength="120"></div>
    <div class="field"><label for="b-cat">Categoria *</label><input id="b-cat" name="category" required maxlength="80" placeholder="Ex.: Alimentação" list="b-cats"><datalist id="b-cats"><option>Alimentação</option><option>Mercado</option><option>Serviços</option><option>Saúde e beleza</option><option>Vestuário</option><option>Agropecuária</option><option>Construção</option></datalist></div>
  </div>
  <div class="field"><label for="b-desc">Descrição</label><textarea id="b-desc" name="description" maxlength="600" style="min-height:90px"></textarea></div>
  <div class="form-row">
    <div class="field"><label for="b-wa">WhatsApp</label><input id="b-wa" name="whatsapp" inputmode="tel" maxlength="30"></div>
    <div class="field"><label for="b-ph">Telefone</label><input id="b-ph" name="phone" inputmode="tel" maxlength="30"></div>
    <div class="field"><label for="b-ad">Endereço</label><input id="b-ad" name="address" maxlength="200"></div>
    <div class="field"><label for="b-hr">Horário de funcionamento</label><input id="b-hr" name="hours" maxlength="120" placeholder="Ex.: Seg a sex, 8h às 18h"></div>
    <div class="field"><label for="b-ig">Instagram (link)</label><input id="b-ig" name="instagram" type="url" placeholder="https://instagram.com/…"></div>
    <div class="field"><label for="b-fb">Facebook (link)</label><input id="b-fb" name="facebook" type="url" placeholder="https://facebook.com/…"></div>
  </div>
  <div class="field"><label for="b-logo">Logotipo ou foto</label><input id="b-logo" name="logo" type="file" accept="image/jpeg,image/png,image/webp"></div>
  <div class="form-row">
    <div class="field"><label for="b-on">Seu nome (responsável) *</label><input id="b-on" name="owner_name" required maxlength="120"></div>
    <div class="field"><label for="b-oc">Seu contato *</label><input id="b-oc" name="owner_contact" required maxlength="120"><small>Usado só para confirmar o cadastro. Não aparece no site.</small></div>
  </div>
  <label class="check"><input type="checkbox" name="consent" value="1"> <span>Autorizo a publicação dos dados do estabelecimento no portal.</span></label>
  <input class="hp" name="website_hp" tabindex="-1" autocomplete="off" aria-hidden="true">
  <button class="btn btn-yellow">${ic('store')} Enviar cadastro</button>
</form>`;

export function wireBizForm(root) {
  const f = root.querySelector('[data-biz-form]');
  if (!f) return;
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const missing = [...f.querySelectorAll('[required]')].find((el) => !el.value.trim());
    if (missing) { toast(`Preencha: ${f.querySelector(`label[for="${missing.id}"]`).textContent.replace(' *', '')}`, true); missing.focus(); return; }
    if (!f.consent.checked) { toast('Autorize a publicação dos dados do estabelecimento.', true); return; }
    const btn = f.querySelector('button');
    btn.disabled = true;
    try {
      await api('/businesses/request', { method: 'POST', form: new FormData(f) });
      render(f, html`<div class="notice safe">${ic('check')}<p><strong>Cadastro enviado!</strong> Assim que a equipe aprovar, seu comércio aparecerá no guia da cidade.</p></div>`);
    } catch (err) { toast(err.message, true); btn.disabled = false; }
  });
}
