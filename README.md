# Portal do Vereador Danillo Bengala

Site institucional (mobile-first, instalável como app) + painel administrativo completo para o mandato em Santo Antônio da Barra – GO.

## Como rodar

Requisitos: **Node.js 22.13+** (usa o SQLite nativo `node:sqlite`, sem banco externo).

```powershell
npm install
npm start
```

- Site: http://localhost:3000
- Painel: http://localhost:3000/admin
- Na primeira execução é criado o administrador `admin@portal.local` com senha aleatória gravada em `data/CREDENCIAIS-INICIAIS.txt`. Entre, troque a senha em **Minha conta** e apague o arquivo.
- Para definir e-mail/senha iniciais: `ADMIN_EMAIL` e `ADMIN_PASSWORD` (variáveis de ambiente).

Testes: `npm test` (API ponta a ponta + importadores do SINE e da Escola Virtual.Gov, em banco temporário).

## Arquitetura

| Camada | Onde | Observação |
|---|---|---|
| API / backend | `server/` | Express + SQLite (`data/portal.db`) |
| Portal público | `public/index.html`, `public/assets/` | SPA leve em JS puro, SEO renderizado no servidor (títulos, Open Graph, JSON-LD, sitemap) |
| Painel | `public/admin/` | SPA independente em `/admin` |
| Schema dos módulos | `server/schema.js` | Uma definição gera tabela, API e formulários do painel |

Nenhum conteúdo fica fixo no código: textos, imagens, menu, atalhos, seções da home, cores e fontes vêm do banco.

## Destaques

- **Denúncia anônima de verdade**: não grava nome, contato nem IP; remove metadados/GPS das fotos; anexos ficam fora da pasta pública.
- **Protocolo + código** para o cidadão acompanhar a demanda (linha do tempo e resposta do gabinete) sem login.
- **Vagas do SINE automáticas** (Rio Verde, Santo Antônio da Barra, Acreúna): a cada 6h o servidor lê as páginas oficiais do Governo de Goiás, cria as vagas novas e encerra as que saíram da lista. Fontes editáveis em *Painel → Vagas do SINE (fontes)*, com botão “Sincronizar agora”. Só domínios em `SINE_ALLOWED_HOSTS` (padrão `goias.gov.br`) são acessados.
- **Cursos gratuitos automáticos**: a cada 12h o servidor busca na API pública da Escola Virtual.Gov (ENAP/Governo Federal) cursos on-line, gratuitos e com certificado, nos temas escolhidos em *Painel → Cursos automáticos (fontes)* (padrão: carreira, IA, dados, inovação, cidadania, educação, inclusão, sustentabilidade). Cursos que saem do catálogo são encerrados; cursos cadastrados à mão aparecem primeiro e nunca são alterados.
- **Personalização com rascunho → pré-visualização (desktop/celular) → publicação.**
- Construtor de páginas por blocos, agendamento de notícias, histórico de versões com restauração, auditoria, perfis (Administrador, Editor, Atendente, Colaborador) e permissões por módulo.
- Biblioteca de mídia com otimização WEBP + versão mobile, substituição de imagem mantendo o endereço e checagem de uso antes de excluir.
- Mapa interativo (OpenStreetMap) e “radar da cidade” no topo; PWA instalável.
- Backup diário automático (14 últimos em `backups/`) e download pelo painel.

## Variáveis de ambiente

| Variável | Uso |
|---|---|
| `PORT` | Porta (padrão 3000) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Administrador inicial |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | E-mail de recuperação de senha (sem SMTP, o link vai para o log do servidor) |
| `SEED_DEMO=1` | Criar conteúdo de exemplo numa instalação nova (padrão: não cria) |
| `SINE_SYNC=0` / `SINE_ALLOWED_HOSTS` | Desliga a sincronização do SINE / domínios permitidos |
| `COURSES_SYNC=0` | Desliga a importação de cursos da Escola Virtual.Gov |
| `TRUST_PROXY=1`, `NODE_ENV=production` | Atrás de proxy HTTPS em produção |
| `DATA_DIR` | Pasta do banco e anexos privados |

## Produção

Use HTTPS (proxy reverso como Nginx/Caddy), `NODE_ENV=production` e `TRUST_PROXY=1`. Inclua `data/`, `backups/` e `public/uploads/` na rotina de backup do servidor.
