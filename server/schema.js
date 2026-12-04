'use strict';
/**
 * Single source of truth for every content module.
 * It drives: table creation (db.js), generic CRUD API (crud.js)
 * and the auto-generated forms of the admin panel (served as JSON).
 *
 * Field types: text, textarea, richtext, slug, url, phone, number, bool,
 * date, datetime, select, tags, image, images, file, files, blocks, user, icon
 */

const STATUS_PUB = [
  { value: 'draft', label: 'Rascunho' },
  { value: 'published', label: 'Publicado' },
];

const MANDATE_TYPES = [
  { value: 'projeto', label: 'Projeto de lei' },
  { value: 'requerimento', label: 'Requerimento' },
  { value: 'indicacao', label: 'Indicação' },
  { value: 'oficio', label: 'Ofício' },
  { value: 'fiscalizacao', label: 'Fiscalização' },
  { value: 'demanda', label: 'Demanda da população' },
  { value: 'resultado', label: 'Resultado alcançado' },
];

const MANDATE_STATUS = [
  { value: 'protocolado', label: 'Protocolado' },
  { value: 'em_tramitacao', label: 'Em tramitação' },
  { value: 'aprovado', label: 'Aprovado' },
  { value: 'atendido', label: 'Atendido' },
  { value: 'arquivado', label: 'Arquivado' },
  { value: 'concluido', label: 'Concluído' },
];

const TICKET_TYPES = [
  { value: 'denuncia', label: 'Denúncia' },
  { value: 'melhoria', label: 'Solicitação de melhoria' },
  { value: 'infraestrutura', label: 'Problema de infraestrutura' },
  { value: 'iluminacao', label: 'Iluminação pública' },
  { value: 'saude', label: 'Saúde' },
  { value: 'educacao', label: 'Educação' },
  { value: 'limpeza', label: 'Limpeza urbana' },
  { value: 'outros', label: 'Outros' },
];

const TICKET_STATUS = [
  { value: 'recebida', label: 'Recebida' },
  { value: 'em_analise', label: 'Em análise' },
  { value: 'encaminhada', label: 'Encaminhada ao órgão' },
  { value: 'em_andamento', label: 'Em andamento' },
  { value: 'resolvida', label: 'Resolvida' },
  { value: 'arquivada', label: 'Arquivada' },
];

const PLACE_CATEGORIES = [
  { value: 'escola', label: 'Escola' },
  { value: 'saude', label: 'Unidade de saúde' },
  { value: 'praca', label: 'Praça' },
  { value: 'obra', label: 'Obra' },
  { value: 'servico', label: 'Serviço público' },
  { value: 'interesse', label: 'Ponto de interesse' },
];

const opt = (pairs) => pairs.map(([value, label]) => ({ value, label }));

const EVG_THEMES = opt([[2, 'Análise e Ciência de Dados'], [42, 'Desenvolvimento Pessoal'], [43, 'Direitos Humanos e Cidadania'], [50, 'Direitos Humanos'], [13, 'Direito e Legislação'], [51, 'Diversidade, Inclusão e Equidade'], [23, 'Educação e Docência'], [52, 'Ética e Integridade'], [11, 'Governo e Transformação Digital'], [12, 'Inovação'], [57, 'Inteligência Artificial'], [20, 'Liderança'], [58, 'Participação e Cidadania'], [60, 'Políticas de Assistência Social'], [65, 'Políticas de Saúde'], [67, 'Políticas de Sustentabilidade e Clima'], [16, 'Orçamento e Finanças'], [7, 'Gestão de Pessoas'], [9, 'Gestão Pública']].map(([v, l]) => [String(v), l]));

const MODULES = [
  {
    key: 'news', table: 'news', label: 'Notícias', singular: 'Notícia', fem: true, icon: 'newspaper', group: 'Conteúdo',
    slugFrom: 'title', orderBy: 'publish_at DESC, id DESC', search: ['title', 'summary', 'content'],
    fields: [
      { name: 'title', label: 'Título', type: 'text', required: true, list: true, max: 180 },
      { name: 'slug', label: 'URL amigável', type: 'slug', help: 'Gerada automaticamente a partir do título.' },
      { name: 'summary', label: 'Resumo', type: 'textarea', max: 400 },
      { name: 'cover', label: 'Imagem de capa', type: 'image' },
      { name: 'content', label: 'Conteúdo', type: 'richtext' },
      { name: 'category', label: 'Categoria', type: 'text', list: true, suggest: true },
      { name: 'author', label: 'Autor', type: 'text' },
      { name: 'tags', label: 'Tags', type: 'tags' },
      { name: 'featured', label: 'Destaque na capa', type: 'bool', list: true },
      { name: 'status', label: 'Situação', type: 'select', options: STATUS_PUB, default: 'draft', list: true },
      { name: 'publish_at', label: 'Data de publicação', type: 'datetime', help: 'Data futura = publicação agendada.', list: true },
    ],
  },
  {
    key: 'mandate', table: 'mandate', label: 'Mandato', singular: 'Publicação do mandato', fem: true, icon: 'landmark', group: 'Conteúdo',
    slugFrom: 'title', orderBy: 'date DESC, id DESC', search: ['title', 'description', 'number'],
    fields: [
      { name: 'type', label: 'Tipo', type: 'select', options: MANDATE_TYPES, required: true, list: true },
      { name: 'title', label: 'Título', type: 'text', required: true, list: true },
      { name: 'slug', label: 'URL amigável', type: 'slug' },
      { name: 'number', label: 'Número / protocolo oficial', type: 'text' },
      { name: 'description', label: 'Descrição', type: 'textarea' },
      { name: 'content', label: 'Detalhamento', type: 'richtext' },
      { name: 'category', label: 'Área / categoria', type: 'text', suggest: true },
      { name: 'date', label: 'Data', type: 'date', list: true },
      { name: 'progress', label: 'Situação do trâmite', type: 'select', options: MANDATE_STATUS, list: true },
      { name: 'images', label: 'Imagens', type: 'images', help: 'A primeira imagem é a foto usada no destaque da página inicial.' },
      { name: 'featured', label: 'Destacar na página inicial', type: 'bool', list: true, help: 'Aparece em “Ação em destaque” na home (vale o destaque mais recente).' },
      { name: 'documents', label: 'Documentos para download', type: 'files' },
      { name: 'external_url', label: 'Link no sistema oficial', type: 'url' },
      { name: 'status', label: 'Situação', type: 'select', options: STATUS_PUB, default: 'draft', list: true },
    ],
  },
  {
    key: 'tickets', table: 'tickets', label: 'Denúncias e solicitações', singular: 'Solicitação', fem: true, icon: 'megaphone', group: 'Atendimento',
    orderBy: 'id DESC', search: ['protocol', 'description', 'neighborhood', 'name'], noCreate: true,
    fields: [
      { name: 'protocol', label: 'Protocolo', type: 'text', readonly: true, list: true },
      { name: 'type', label: 'Categoria', type: 'select', options: TICKET_TYPES, list: true },
      { name: 'anonymous', label: 'Anônima', type: 'bool', readonly: true, list: true },
      { name: 'name', label: 'Nome', type: 'text', readonly: true },
      { name: 'contact', label: 'Telefone / e-mail', type: 'text', readonly: true },
      { name: 'description', label: 'Descrição', type: 'textarea', readonly: true },
      { name: 'neighborhood', label: 'Bairro', type: 'text', readonly: true, list: true },
      { name: 'location', label: 'Localização / referência', type: 'text', readonly: true },
      { name: 'attachments', label: 'Fotos e anexos', type: 'files', readonly: true },
      { name: 'status', label: 'Status', type: 'select', options: TICKET_STATUS, default: 'recebida', list: true },
      { name: 'priority', label: 'Prioridade', type: 'select', options: opt([['baixa', 'Baixa'], ['media', 'Média'], ['alta', 'Alta']]), default: 'media', list: true },
      { name: 'assigned_to', label: 'Responsável', type: 'user', list: true },
      { name: 'public_reply', label: 'Resposta visível ao cidadão (no acompanhamento)', type: 'textarea' },
    ],
  },
  {
    key: 'jobs', table: 'jobs', label: 'Vagas de emprego', singular: 'Vaga', fem: true, icon: 'briefcase', group: 'Oportunidades',
    orderBy: 'featured DESC, id DESC', search: ['title', 'company', 'description'],
    fields: [
      { name: 'title', label: 'Cargo', type: 'text', required: true, list: true },
      { name: 'company', label: 'Empresa', type: 'text', required: true, list: true, suggest: true },
      { name: 'category', label: 'Área', type: 'text', suggest: true },
      { name: 'kind', label: 'Tipo de oportunidade', type: 'select', list: true,
        options: opt([['emprego', 'Emprego'], ['estagio', 'Estágio'], ['aprendiz', 'Jovem aprendiz'], ['temporario', 'Temporário'], ['concurso', 'Concurso / seleção']]) },
      { name: 'description', label: 'Descrição', type: 'textarea' },
      { name: 'requirements', label: 'Requisitos', type: 'textarea' },
      { name: 'salary', label: 'Salário (opcional)', type: 'text' },
      { name: 'contract', label: 'Tipo de contratação', type: 'select',
        options: opt([['clt', 'CLT'], ['pj', 'PJ'], ['estagio', 'Estágio'], ['temporario', 'Temporário'], ['outro', 'Outro']]) },
      { name: 'workload', label: 'Jornada', type: 'text' },
      { name: 'location', label: 'Localização', type: 'text' },
      { name: 'contact', label: 'Contato', type: 'text' },
      { name: 'apply_url', label: 'Link para candidatura', type: 'url' },
      { name: 'deadline', label: 'Prazo de inscrição', type: 'date', list: true, help: 'Após o prazo a vaga sai do site automaticamente.' },
      { name: 'vacancies', label: 'Quantidade de vagas', type: 'number' },
      { name: 'pcd', label: 'Exclusiva para pessoas com deficiência (PcD)', type: 'bool' },
      { name: 'featured', label: 'Destaque', type: 'bool', list: true },
      { name: 'status', label: 'Situação', type: 'select', options: [...STATUS_PUB, { value: 'expired', label: 'Encerrada' }], default: 'draft', list: true },
      { name: 'source', label: 'Origem', type: 'select', options: opt([['manual', 'Cadastro manual'], ['sine', 'SINE (automático)']]), default: 'manual', readonly: true, list: true },
      { name: 'external_key', label: 'Chave externa', type: 'text', readonly: true, hidden: true },
    ],
  },
  {
    key: 'job_sources', table: 'job_sources', label: 'Vagas do SINE (fontes)', singular: 'Fonte de vagas', fem: true, icon: 'link', group: 'Oportunidades',
    orderBy: 'city', search: ['city'],
    fields: [
      { name: 'city', label: 'Município', type: 'text', required: true, list: true },
      { name: 'url', label: 'Página oficial de vagas do SINE', type: 'url', required: true, help: 'Página do Governo de Goiás com a tabela de vagas do posto SINE do município.' },
      { name: 'active', label: 'Sincronizar automaticamente', type: 'bool', default: 1, list: true },
      { name: 'auto_publish', label: 'Publicar vagas importadas sem revisão', type: 'bool', default: 1 },
      { name: 'last_sync', label: 'Última sincronização', type: 'text', readonly: true, list: true },
      { name: 'last_status', label: 'Resultado', type: 'text', readonly: true, list: true },
      { name: 'last_count', label: 'Vagas encontradas', type: 'number', readonly: true, list: true },
    ],
  },
  {
    key: 'courses', table: 'courses', label: 'Cursos', singular: 'Curso', icon: 'graduation', group: 'Oportunidades',
    orderBy: "CASE WHEN source = 'evg' THEN 1 ELSE 0 END, start_date ASC, CASE WHEN source = 'evg' THEN id END ASC, id DESC", search: ['name', 'institution', 'description', 'category'],
    fields: [
      { name: 'name', label: 'Nome do curso', type: 'text', required: true, list: true },
      { name: 'institution', label: 'Instituição responsável', type: 'text', list: true, suggest: true },
      { name: 'category', label: 'Área / tema', type: 'text', suggest: true },
      { name: 'description', label: 'Descrição', type: 'textarea' },
      { name: 'image', label: 'Imagem', type: 'image' },
      { name: 'modality', label: 'Modalidade', type: 'select', options: opt([['presencial', 'Presencial'], ['online', 'On-line'], ['hibrido', 'Híbrido']]), list: true },
      { name: 'hours', label: 'Carga horária', type: 'text' },
      { name: 'is_free', label: 'Gratuito', type: 'bool', default: 1, list: true },
      { name: 'price', label: 'Valor (se pago)', type: 'text' },
      { name: 'start_date', label: 'Data de início', type: 'date', list: true },
      { name: 'deadline', label: 'Prazo de inscrição', type: 'date' },
      { name: 'url', label: 'Link de inscrição', type: 'url' },
      { name: 'featured', label: 'Destacar na página inicial', type: 'bool', list: true, help: 'Cursos marcados aparecem primeiro na home (até 3). Se houver menos de 3, o restante é completado automaticamente.' },
      { name: 'status', label: 'Situação', type: 'select', options: [...STATUS_PUB, { value: 'expired', label: 'Encerrado' }], default: 'draft', list: true },
      { name: 'source', label: 'Origem', type: 'select', options: opt([['manual', 'Cadastro manual'], ['evg', 'Escola Virtual.Gov (automático)']]), default: 'manual', readonly: true, list: true },
      { name: 'external_key', label: 'Chave externa', type: 'text', readonly: true, hidden: true },
    ],
  },
  {
    key: 'course_sources', table: 'course_sources', label: 'Cursos automáticos (fontes)', singular: 'Fonte de cursos', fem: true, icon: 'graduation', group: 'Oportunidades',
    orderBy: 'theme_label', search: ['theme_label'],
    fields: [
      { name: 'theme_id', label: 'Tema da Escola Virtual.Gov', type: 'select', options: EVG_THEMES, required: true, list: true },
      { name: 'theme_label', label: 'Nome exibido no site', type: 'text', help: 'Deixe em branco para usar o nome do tema.' },
      { name: 'max_items', label: 'Máximo de cursos deste tema', type: 'number', default: 30 },
      { name: 'active', label: 'Sincronizar automaticamente', type: 'bool', default: 1, list: true },
      { name: 'auto_publish', label: 'Publicar cursos importados sem revisão', type: 'bool', default: 1 },
      { name: 'last_sync', label: 'Última sincronização', type: 'text', readonly: true, list: true },
      { name: 'last_status', label: 'Resultado', type: 'text', readonly: true, list: true },
      { name: 'last_count', label: 'Cursos encontrados', type: 'number', readonly: true, list: true },
    ],
  },
  {
    key: 'businesses', table: 'businesses', label: 'Comércio local', singular: 'Estabelecimento', icon: 'store', group: 'Oportunidades',
    orderBy: "CASE status WHEN 'pending' THEN 0 ELSE 1 END, name ASC", search: ['name', 'category', 'description'],
    fields: [
      { name: 'name', label: 'Nome', type: 'text', required: true, list: true },
      { name: 'logo', label: 'Logotipo ou fotografia', type: 'image' },
      { name: 'category', label: 'Categoria', type: 'text', required: true, list: true, suggest: true },
      { name: 'description', label: 'Descrição', type: 'textarea' },
      { name: 'phone', label: 'Telefone', type: 'phone' },
      { name: 'whatsapp', label: 'WhatsApp', type: 'phone' },
      { name: 'address', label: 'Endereço', type: 'text' },
      { name: 'hours', label: 'Horário de funcionamento', type: 'text' },
      { name: 'instagram', label: 'Instagram (URL)', type: 'url' },
      { name: 'facebook', label: 'Facebook (URL)', type: 'url' },
      { name: 'website', label: 'Site', type: 'url' },
      { name: 'lat', label: 'Latitude', type: 'number' },
      { name: 'lng', label: 'Longitude', type: 'number' },
      { name: 'owner_contact', label: 'Contato do solicitante (interno)', type: 'text', help: 'Não é exibido no site.' },
      { name: 'status', label: 'Situação', type: 'select', default: 'approved', list: true,
        options: opt([['pending', 'Aguardando aprovação'], ['approved', 'Aprovado'], ['rejected', 'Recusado']]) },
    ],
  },
  {
    key: 'places', table: 'places', label: 'Mapa da cidade', singular: 'Local', icon: 'map', group: 'Conteúdo',
    orderBy: 'category, name', search: ['name', 'description', 'address'],
    fields: [
      { name: 'name', label: 'Nome', type: 'text', required: true, list: true },
      { name: 'category', label: 'Categoria', type: 'select', options: PLACE_CATEGORIES, required: true, list: true },
      { name: 'description', label: 'Descrição', type: 'textarea' },
      { name: 'address', label: 'Endereço', type: 'text' },
      { name: 'lat', label: 'Latitude', type: 'number', required: true, help: 'Dica: clique com o botão direito no Google Maps para copiar as coordenadas.' },
      { name: 'lng', label: 'Longitude', type: 'number', required: true },
      { name: 'photo', label: 'Fotografia', type: 'image' },
      { name: 'status', label: 'Situação', type: 'select', options: STATUS_PUB, default: 'published', list: true },
    ],
  },
  {
    key: 'gallery', table: 'gallery', label: 'Galeria de fotos', singular: 'Foto', fem: true, icon: 'image', group: 'Conteúdo',
    orderBy: 'sort ASC, id DESC', sortable: true, search: ['title', 'album'],
    fields: [
      { name: 'title', label: 'Título', type: 'text', required: true, list: true },
      { name: 'image', label: 'Imagem', type: 'image', required: true, list: true },
      { name: 'album', label: 'Álbum', type: 'text', list: true, suggest: true, help: 'O álbum "Quem sou" aparece na página institucional.' },
      { name: 'caption', label: 'Legenda', type: 'textarea' },
      { name: 'status', label: 'Situação', type: 'select', options: STATUS_PUB, default: 'published', list: true },
    ],
  },
  {
    key: 'documents', table: 'documents', label: 'Documentos', singular: 'Documento', icon: 'file', group: 'Conteúdo',
    orderBy: 'id DESC', search: ['title', 'description'],
    fields: [
      { name: 'title', label: 'Título', type: 'text', required: true, list: true },
      { name: 'file', label: 'Arquivo', type: 'file', required: true },
      { name: 'category', label: 'Categoria', type: 'text', list: true, suggest: true },
      { name: 'description', label: 'Descrição', type: 'textarea' },
      { name: 'status', label: 'Situação', type: 'select', options: STATUS_PUB, default: 'published', list: true },
    ],
  },
  {
    key: 'social', table: 'social_posts', label: 'Redes sociais', singular: 'Publicação', fem: true, icon: 'share', group: 'Conteúdo',
    orderBy: 'sort ASC, id DESC', sortable: true, search: ['title'],
    fields: [
      { name: 'platform', label: 'Plataforma', type: 'select', required: true, list: true,
        options: opt([['instagram', 'Instagram'], ['youtube', 'YouTube'], ['facebook', 'Facebook'], ['tiktok', 'TikTok']]) },
      { name: 'kind', label: 'Tipo', type: 'select', options: opt([['post', 'Publicação'], ['video', 'Vídeo']]) },
      { name: 'title', label: 'Título / legenda', type: 'text', required: true, list: true },
      { name: 'url', label: 'Link da publicação', type: 'url', required: true },
      { name: 'thumbnail', label: 'Imagem de capa', type: 'image', help: 'Vídeos do YouTube usam a miniatura automaticamente.' },
      { name: 'status', label: 'Situação', type: 'select', options: STATUS_PUB, default: 'published', list: true },
    ],
  },
  {
    key: 'links', table: 'links', label: 'Links oficiais', singular: 'Link', icon: 'link', group: 'Estrutura',
    orderBy: 'sort ASC, id', sortable: true, search: ['title'],
    fields: [
      { name: 'title', label: 'Título', type: 'text', required: true, list: true },
      { name: 'url', label: 'Endereço', type: 'url', required: true, list: true },
      { name: 'grp', label: 'Grupo', type: 'select', list: true, options: opt([['camara', 'Câmara Municipal'], ['prefeitura', 'Prefeitura'], ['outros', 'Outros']]) },
      { name: 'active', label: 'Ativo', type: 'bool', default: 1, list: true },
    ],
  },
  {
    key: 'menu', table: 'menu_items', label: 'Menu de navegação', singular: 'Item do menu', icon: 'menu', group: 'Estrutura',
    orderBy: 'sort ASC, id', sortable: true, perm: 'customize',
    fields: [
      { name: 'label', label: 'Texto', type: 'text', required: true, list: true },
      { name: 'url', label: 'Destino', type: 'url', required: true, list: true, help: 'Ex.: /quem-sou, /noticias, /pagina/minha-pagina ou https://…' },
      { name: 'highlight', label: 'Botão em destaque', type: 'bool', list: true },
      { name: 'active', label: 'Ativo', type: 'bool', default: 1, list: true },
    ],
  },
  {
    key: 'shortcuts', table: 'shortcuts', label: 'Atalhos de serviços', singular: 'Atalho', icon: 'grid', group: 'Estrutura',
    orderBy: 'sort ASC, id', sortable: true, perm: 'customize',
    fields: [
      { name: 'title', label: 'Título', type: 'text', required: true, list: true },
      { name: 'subtitle', label: 'Texto de apoio', type: 'text' },
      { name: 'icon', label: 'Ícone', type: 'icon', list: true },
      { name: 'url', label: 'Destino', type: 'url', required: true, list: true, help: 'Ex.: /denuncias ou https://…' },
      { name: 'active', label: 'Ativo', type: 'bool', default: 1, list: true },
    ],
  },
  {
    key: 'pages', table: 'pages', label: 'Páginas', singular: 'Página', fem: true, icon: 'layout', group: 'Estrutura',
    slugFrom: 'title', orderBy: 'id DESC', search: ['title'],
    fields: [
      { name: 'title', label: 'Título', type: 'text', required: true, list: true },
      { name: 'slug', label: 'URL amigável', type: 'slug', list: true, help: 'Página acessível em /pagina/<url>' },
      { name: 'intro', label: 'Descrição / subtítulo', type: 'textarea' },
      { name: 'cover', label: 'Imagem de topo', type: 'image' },
      { name: 'sections', label: 'Seções da página', type: 'blocks' },
      { name: 'visibility', label: 'Visibilidade', type: 'select', default: 'public', list: true,
        options: opt([['public', 'Pública'], ['private', 'Privada (só equipe logada)']]) },
      { name: 'status', label: 'Situação', type: 'select', options: STATUS_PUB, default: 'draft', list: true },
    ],
  },
];

const ROLES = {
  admin: { label: 'Administrador geral' },
  editor: { label: 'Editor' },
  attendant: { label: 'Atendente' },
  collaborator: { label: 'Colaborador' },
};

const ACTIONS = ['view', 'create', 'edit', 'delete', 'publish'];
const SYSTEM_PERMS = ['customize', 'media', 'users', 'settings', 'audit'];
const CONTENT_KEYS = ['news', 'mandate', 'jobs', 'job_sources', 'courses', 'course_sources', 'businesses', 'places', 'gallery', 'documents', 'social', 'links', 'pages'];

function roleDefaults(role) {
  const perms = {};
  const full = [...ACTIONS];
  if (role === 'admin') {
    [...MODULES.map((m) => m.key), ...SYSTEM_PERMS].forEach((k) => { perms[k] = full; });
  } else if (role === 'editor') {
    CONTENT_KEYS.forEach((k) => { perms[k] = full; });
    perms.tickets = ['view', 'edit'];
    perms.media = full;
  } else if (role === 'attendant') {
    perms.tickets = ['view', 'edit'];
    perms.businesses = ['view'];
  } else {
    // collaborator: drafts news by default; admin may grant more per module
    perms.news = ['view', 'create', 'edit'];
    perms.media = ['view', 'create'];
  }
  return perms;
}

module.exports = {
  MODULES, ROLES, ACTIONS, SYSTEM_PERMS, roleDefaults,
  TICKET_TYPES, TICKET_STATUS, MANDATE_TYPES, MANDATE_STATUS, PLACE_CATEGORIES, EVG_THEMES,
  moduleByKey: (k) => MODULES.find((m) => m.key === k),
};
