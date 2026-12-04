'use strict';
/**
 * First-run seed. Creates: the initial administrator, the default portal
 * configuration, navigation menu and service shortcuts. It also inserts a small
 * set of DEMONSTRATION items (is_demo = 1) so the layout can be evaluated; they
 * are labelled "Exemplo" on the public site and can be removed with one click
 * in the dashboard ("Remover conteúdo de exemplo").
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { get, run, tx, DATA_DIR, db } = require('./db');
const { moduleByKey, MODULES } = require('./schema');
const auth = require('./auth');
const crud = require('./crud');
const settings = require('./settings');

const MENU = [
  ['Quem sou', '/quem-sou'], ['Mandato', '/mandato'], ['Notícias', '/noticias'],
  ['Serviços', '/servicos'], ['Fale comigo', '/fale-comigo', 1],
];

const SHORTCUTS = [
  ['Faça uma denúncia', 'Anônima ou identificada, com protocolo', 'megaphone', '/denuncias'],
  ['Divulgue seu comércio', 'Cadastre seu negócio no guia da cidade', 'store', '/comercio#cadastrar'],
  ['Encontre empregos', 'Vagas abertas na região', 'briefcase', '/empregos'],
  ['Profissionalize-se', 'Cursos gratuitos e capacitação', 'graduation', '/cursos'],
  ['Notícias da cidade', 'O que está acontecendo em Santo Antônio da Barra', 'newspaper', '/noticias'],
  ['Fale com o vereador', 'WhatsApp, e-mail e atendimento', 'chat', '/fale-comigo'],
];

const NEWS_SHORTCUT_MARK = 'migration:shortcut-news';

/** One-off for databases seeded before the news shortcut existed: adds it once, before "Fale com o vereador". */
function addNewsShortcut() {
  if (get('SELECT key FROM settings WHERE key = ?', NEWS_SHORTCUT_MARK)) return;
  tx(() => {
    if (!get("SELECT id FROM shortcuts WHERE url = '/noticias'")) {
      const [title, subtitle, icon, url] = SHORTCUTS.find((s) => s[3] === '/noticias');
      const talk = get("SELECT sort FROM shortcuts WHERE url = '/fale-comigo' ORDER BY sort LIMIT 1");
      const sort = talk ? talk.sort : (get('SELECT MAX(sort) AS m FROM shortcuts')?.m || 0) + 1;
      if (talk) run('UPDATE shortcuts SET sort = sort + 1 WHERE sort >= ?', sort);
      run('INSERT INTO shortcuts (title, subtitle, icon, url, active, sort) VALUES (?, ?, ?, ?, 1, ?)', title, subtitle, icon, url, sort);
    }
    run("INSERT INTO settings (key, draft, published) VALUES (?, '1', '1')", NEWS_SHORTCUT_MARK);
  });
}

const iso = (days) => {
  const d = new Date(Date.now() + days * 864e5 - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
};

function demoContent() {
  const lat = -17.5553;
  const lng = -50.6372;
  return {
    news: [
      { title: 'Exemplo: mutirão de limpeza percorre bairros da cidade', summary: 'Notícia de demonstração para visualizar o layout. Edite ou exclua no painel.', category: 'Cidade', author: 'Assessoria', featured: 1, status: 'published', publish_at: iso(-1), cover: '/uploads/cidade.webp', content: '<p>Este é um <strong>conteúdo de exemplo</strong>. Substitua pelo texto real no painel em <em>Notícias</em>.</p><h2>Como publicar</h2><p>Crie a notícia, salve como rascunho, agende ou publique imediatamente.</p>' },
      { title: 'Exemplo: audiência pública debate iluminação na zona rural', summary: 'Conteúdo de demonstração.', category: 'Infraestrutura', author: 'Assessoria', status: 'published', publish_at: iso(-3), content: '<p>Conteúdo de exemplo.</p>' },
      { title: 'Exemplo: inscrições abertas para cursos de qualificação', summary: 'Conteúdo de demonstração.', category: 'Oportunidades', author: 'Assessoria', status: 'published', publish_at: iso(-6), content: '<p>Conteúdo de exemplo.</p>' },
      { title: 'Exemplo: vereador visita unidade de saúde e cobra melhorias', summary: 'Conteúdo de demonstração.', category: 'Saúde', author: 'Assessoria', status: 'published', publish_at: iso(-9), content: '<p>Conteúdo de exemplo.</p>' },
    ],
    mandate: [
      { type: 'projeto', title: 'Exemplo: projeto de lei de incentivo ao comércio local', description: 'Item de demonstração do módulo Mandato.', date: iso(-20).slice(0, 10), progress: 'em_tramitacao', status: 'published', category: 'Desenvolvimento' },
      { type: 'requerimento', title: 'Exemplo: requerimento de recapeamento de vias', description: 'Item de demonstração.', date: iso(-15).slice(0, 10), progress: 'protocolado', status: 'published', category: 'Infraestrutura' },
      { type: 'indicacao', title: 'Exemplo: indicação de nova academia ao ar livre', description: 'Item de demonstração.', date: iso(-12).slice(0, 10), progress: 'atendido', status: 'published', category: 'Esporte' },
      { type: 'fiscalizacao', title: 'Exemplo: fiscalização de obra de pavimentação', description: 'Item de demonstração.', date: iso(-5).slice(0, 10), progress: 'concluido', status: 'published', category: 'Obras' },
      { type: 'resultado', title: 'Exemplo: iluminação de LED instalada em praça', description: 'Item de demonstração.', date: iso(-2).slice(0, 10), progress: 'concluido', status: 'published', category: 'Iluminação' },
    ],
    jobs: [
      { title: 'Exemplo: Auxiliar administrativo', company: 'Empresa de exemplo', kind: 'emprego', contract: 'clt', workload: '44h semanais', location: 'Santo Antônio da Barra', description: 'Vaga de demonstração.', requirements: 'Ensino médio completo.', deadline: iso(20).slice(0, 10), status: 'published', featured: 1 },
      { title: 'Exemplo: Operador de máquinas agrícolas', company: 'Fazenda de exemplo', kind: 'emprego', contract: 'clt', location: 'Zona rural', description: 'Vaga de demonstração.', deadline: iso(30).slice(0, 10), status: 'published' },
      { title: 'Exemplo: Jovem aprendiz', company: 'Comércio de exemplo', kind: 'aprendiz', contract: 'estagio', location: 'Centro', description: 'Vaga de demonstração.', status: 'published' },
    ],
    courses: [
      { name: 'Exemplo: Informática básica', institution: 'Instituição de exemplo', modality: 'presencial', hours: '40h', is_free: 1, start_date: iso(15).slice(0, 10), description: 'Curso de demonstração.', status: 'published' },
      { name: 'Exemplo: Empreendedorismo rural', institution: 'Instituição de exemplo', modality: 'online', hours: '20h', is_free: 1, start_date: iso(25).slice(0, 10), description: 'Curso de demonstração.', status: 'published' },
    ],
    businesses: [
      { name: 'Exemplo: Padaria do Centro', category: 'Alimentação', description: 'Estabelecimento de demonstração.', address: 'Centro', hours: 'Seg a sáb, 6h às 19h', status: 'approved' },
      { name: 'Exemplo: Mercadinho da Praça', category: 'Mercado', description: 'Estabelecimento de demonstração.', address: 'Centro', status: 'approved' },
      { name: 'Exemplo: Oficina Mecânica', category: 'Serviços', description: 'Estabelecimento de demonstração.', status: 'approved' },
    ],
    places: [
      { name: 'Exemplo: Escola municipal', category: 'escola', lat: lat + 0.004, lng: lng - 0.002, description: 'Local de demonstração. Ajuste as coordenadas no painel.', status: 'published' },
      { name: 'Exemplo: Unidade básica de saúde', category: 'saude', lat: lat - 0.003, lng: lng + 0.003, description: 'Local de demonstração.', status: 'published' },
      { name: 'Exemplo: Praça central', category: 'praca', lat, lng, description: 'Local de demonstração.', status: 'published' },
      { name: 'Exemplo: Obra de pavimentação', category: 'obra', lat: lat + 0.007, lng: lng + 0.004, description: 'Local de demonstração.', status: 'published' },
    ],
    pages: [
      { title: 'Transparência do gabinete', intro: 'Página de exemplo criada com o construtor de páginas.', status: 'published', visibility: 'public', sections: [
        { type: 'text', title: 'Uma página montada pelo painel', body: '<p>Esta página foi criada em <strong>Páginas</strong>, combinando blocos de texto, cartões e chamadas. Edite ou exclua quando quiser.</p>' },
        { type: 'cards', title: 'Blocos disponíveis', items: [{ title: 'Texto', text: 'Parágrafos, títulos e listas.' }, { title: 'Imagem e vídeo', text: 'Fotos e vídeos do YouTube.' }, { title: 'Chamada', text: 'Botão de ação com link.' }] },
        { type: 'cta', title: 'Tem uma demanda para o gabinete?', body: 'Registre e acompanhe pelo protocolo.', button: 'Registrar agora', url: '/denuncias' },
      ] },
    ],
  };
}

function seedDemo() {
  const demo = demoContent();
  for (const [key, items] of Object.entries(demo)) {
    const mod = moduleByKey(key);
    items.forEach((item) => crud.create(mod, item, null, { system: true, columns: { is_demo: 1 } }));
  }
}

function seedIfEmpty({ force = false } = {}) {
  if (force) {
    tx(() => {
      MODULES.forEach((m) => run(`DELETE FROM ${m.table}`));
      ['settings', 'users', 'sessions', 'notifications', 'audit_log', 'revisions', 'ticket_notes', 'ticket_history'].forEach((t) => run(`DELETE FROM ${t}`));
    });
  }
  settings.migrateHeroCopy();
  if (get('SELECT id FROM users LIMIT 1')) {
    addNewsShortcut();
    return false;
  }

  const email = (process.env.ADMIN_EMAIL || 'admin@portal.local').toLowerCase();
  const password = process.env.ADMIN_PASSWORD || `${crypto.randomBytes(6).toString('base64url')}9a`;
  tx(() => {
    run("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')", 'Administrador', email, auth.hashPassword(password));
    if (!get("SELECT key FROM settings WHERE key = 'site'")) settings.saveDraft(settings.DEFAULTS);
    settings.publish();
    MENU.forEach(([label, url, highlight], i) => run('INSERT INTO menu_items (label, url, highlight, active, sort) VALUES (?, ?, ?, 1, ?)', label, url, highlight || 0, i + 1));
    SHORTCUTS.forEach(([title, subtitle, icon, url], i) => run('INSERT INTO shortcuts (title, subtitle, icon, url, active, sort) VALUES (?, ?, ?, ?, 1, ?)', title, subtitle, icon, url, i + 1));
    if (process.env.SEED_DEMO === '1') seedDemo();
  });

  if (!process.env.ADMIN_PASSWORD) {
    const file = path.join(DATA_DIR, 'CREDENCIAIS-INICIAIS.txt');
    fs.writeFileSync(file, `Acesso inicial ao painel (/admin)\nE-mail: ${email}\nSenha: ${password}\n\nAltere a senha em "Minha conta" e apague este arquivo.\n`, { mode: 0o600 });
    process.stdout.write(`\n[seed] Administrador criado: ${email}. Senha inicial gravada em ${file}\n`);
  }
  return true;
}

if (require.main === module) {
  seedIfEmpty({ force: process.argv.includes('--force') });
  db.close();
}

module.exports = { seedIfEmpty };
