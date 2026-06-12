# Phase 1: Foundation + Auth Slice - Context

**Gathered:** 2026-06-11
**Status:** Ready for planning
**Mode:** --auto (decisions auto-selected with recommended defaults; auditable in DISCUSSION-LOG.md)

<domain>
## Phase Boundary

Entrega a fundação técnica do produto **mais** uma fatia vertical fina que prova arquitetura ponta-a-ponta: scaffolding do monorepo (API + Web + design system), autenticação JWT vinculada a `tenant_id`, middleware de isolamento multi-tenant com auditoria, integração do Huashu Design e uma rota `/clientes` que renderiza uma lista vazia. Não há CRUD de clientes nesta fase — isso é Fase 2. O objetivo é validar a espinha dorsal antes de adicionar features.

</domain>

<decisions>
## Implementation Decisions

### Stack & Project Layout
- **D-01:** Monorepo com **pnpm workspaces**. Layout: `apps/api`, `apps/web`, `packages/ui` (design system Huashu), `packages/shared` (tipos compartilhados, schemas Zod). Justificativa: contratos de API e tipos derivados ficam co-localizados, evitando drift entre back e front no MVP.
- **D-02:** Backend: **Node.js 20 + Fastify + TypeScript**. Fastify escolhido por performance, plugins de auth/CORS prontos e ergonomia de schemas (TypeBox/Zod). Não usar NestJS (over-engineering para MVP). Não usar Express (validação manual de schemas atrasa).
- **D-03:** ORM: **Prisma**. Migrations + types gerados automaticamente. Single source of truth do schema. Permite gerar tipos compartilhados em `packages/shared`.
- **D-04:** Banco: **PostgreSQL 16** com extensões `pgcrypto` (para colunas criptografadas) e `uuid-ossp` (já cobre `gen_random_uuid()` nativo do Postgres 13+; manter `pgcrypto` para `crypt()`/`gen_random_bytes()`).
- **D-05:** Frontend: **Vite + React 18 + TypeScript + Tailwind CSS + React Router + TanStack Query**. Estado de servidor via Query, estado local via Zustand quando preciso (não nesta fase).
- **D-06:** Validação: **Zod** em ambos os lados; schemas em `packages/shared` e referenciados tanto pelo Fastify (`fastify-type-provider-zod`) quanto pelo front (forms/parsing).
- **D-07:** Gerenciamento de ambiente: **dotenv** por ambiente (`.env`, `.env.development`, `.env.test`); validação dos envs com Zod no boot do server (falha rápida se faltar var).

### Auth & Multi-tenancy (CORE-01, CORE-02, SEC-01)
- **D-08:** Autenticação via **JWT (access token, 15 min)** + **refresh token (7 dias)** armazenado em cookie httpOnly secure SameSite=lax. Payload do JWT inclui `{ user_id, tenant_id, role }`. Refresh endpoint: `POST /api/v1/auth/refresh`.
- **D-09:** Hash de senha: **argon2id** (parâmetros padrão recomendados pela libsodium-compatible lib). Não usar bcrypt.
- **D-10:** **Tenant middleware obrigatório global**: todo handler autenticado roda dentro de um `requestContext` que injeta `tenant_id`. Prisma é instanciado com extension de middleware que adiciona `WHERE tenant_id = $current` em todo SELECT/UPDATE/DELETE. Tentativa de query sem `tenant_id` no contexto → erro 500 + alerta (defensivo: jamais deve acontecer).
- **D-11:** Cross-tenant detectado quando: rota carrega entidade cujo `tenant_id` do registro ≠ `tenant_id` do JWT → HTTP 403 + linha em `audit_logs` (action=`cross_tenant_block`, target_id, ip, user_agent).
- **D-12:** Roles iniciais (PRD §9.1): `admin`, `operador`. Cliente-portal NÃO é login — é token de portal (fase 6). Phase 1 só implementa `admin` e `operador` no enum; matriz de permissões granular fica para fases que adicionarem entidades.

### Schema Inicial & Multi-tenant Storage (CORE-03)
- **D-13:** Tabelas desta fase: `tenants`, `users`, `audit_logs`, `refresh_tokens`. Toda tabela tem `id UUID PK DEFAULT gen_random_uuid()`, `tenant_id UUID NOT NULL` (exceto `tenants`), `created_at/updated_at TIMESTAMPTZ`, `created_by/updated_by UUID`, `deleted_at/deleted_by` (soft-delete). `audit_logs` é append-only (sem updated/deleted).
- **D-14:** Tabela `tenants`: id, nome, slug (único), timezone (default `America/Sao_Paulo`), config JSONB (futuro: flags por tenant como `expor_cpm_no_portal`), status (ativo/suspenso).
- **D-15:** Tabela `users`: tenant_id, email (único por tenant), password_hash, nome, role (enum admin/operador), ativo. Index único em `(tenant_id, lower(email))`.
- **D-16:** Tabela `audit_logs`: tenant_id, user_id (nullable), action (varchar), entity_type, entity_id, ip, user_agent, payload JSONB, created_at. Índice em (tenant_id, created_at DESC) e em (action, created_at DESC).
- **D-17:** Tabela `refresh_tokens`: tenant_id, user_id, token_hash, expires_at, revoked_at. Rotação a cada refresh (token usado é revogado e novo emitido).

### PII Encryption & Log Masking (SEC-02)
- **D-18:** PII (CPF, passaporte, data_nascimento) será criptografada at-rest via **`pgcrypto.pgp_sym_encrypt`** usando chave em env `PII_ENCRYPTION_KEY` (32 bytes base64). Acesso via funções SQL `enc()` / `dec()`. **Nota:** Phase 1 não tem clientes/passageiros ainda, mas a infra (chave + helpers + teste com tabela fake) deve ficar pronta para Phase 2 consumir sem retrabalho.
- **D-19:** Mascaramento em logs: usar **pino** com `redact` configurado para campos `cpf`, `passaporte_numero`, `data_nascimento`, `password`, `password_hash`, `token`, `authorization` (mascara como `[Redacted]` ou `***.***.***-XX` para CPF). Aplicar redact tanto no logger HTTP quanto no logger de aplicação.

### Auditoria (SEC-05)
- **D-20:** Auditoria implementada como **middleware de Fastify** + helper `audit()` chamado explicitamente em handlers críticos. Phase 1 audita: login sucesso/falha, logout, refresh, cross-tenant block. Phases seguintes adicionam audits de mutações em emissões/movimentações/ajustes.

### Frontend & Design System (UX-01, UX-02)
- **D-21:** Estratégia de integração do **Huashu Design** (https://github.com/alchaincyf/huashu-design): clonar o repo localmente em `packages/ui/huashu-source/` como referência (não submodule), extrair tokens (cores, tipografia, espaçamento, sombras, motion) para `packages/ui/tokens.ts` e adaptá-los para Tailwind config (`tailwind.config.ts` em `apps/web`). Construir progressivamente apenas os componentes necessários por fase (Phase 1: Button, Input, Label, Card, AppShell/Sidebar, Toast).
- **D-22:** Componentes Phase 1 a entregar em `packages/ui`: `<Button>`, `<TextField>`, `<Logo>`, `<AuthLayout>`, `<AppShell>` (sidebar + topbar + content area), `<EmptyState>`, `<Toast>`. Cada componente exporta props tipadas + Storybook ou story file simples para inspeção visual local.
- **D-23:** **Responsividade**: breakpoints Tailwind default (sm 640 / md 768 / lg 1024 / xl 1280). AppShell colapsa sidebar em mobile (drawer). Login é single-column em todas as larguras.
- **D-24:** Dark mode: **não nesta fase**. Tokens preparados para suporte futuro (variáveis CSS) mas só light em Phase 1.
- **D-25:** Rotas frontend Phase 1: `/login`, `/clientes` (lista vazia com EmptyState), `/logout` (action). Guard de rota: HOC `<RequireAuth>` que redireciona para `/login` se não autenticado.

### API Convention (Cross-cutting — fixa para todo o projeto)
- **D-26:** Base URL `/api/v1/*`. Envelope padrão de resposta: `{ "success": boolean, "data": any | null, "message": string | null, "timestamp": string (ISO 8601), "errors": Array<{code, field, message}> | null }`. Sucesso: 2xx + success=true. Erro de validação: 400 + success=false + errors[]. Auth: 401. Permissão: 403. Not found: 404.
- **D-27:** Endpoints Phase 1: `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `POST /api/v1/auth/refresh`, `GET /api/v1/auth/me`, `GET /api/v1/clientes` (retorna `[]` paginado — handler placeholder, validando auth + tenant; expansão em Phase 2).
- **D-28:** CORS: habilitado para origin do front (env `WEB_ORIGIN`). Credentials: true (refresh token via cookie).

### Testing & CI
- **D-29:** Testes: **Vitest** em ambos os pacotes. Backend: testes de integração com Postgres em Docker (testcontainers ou docker-compose + DB temporário). Frontend: component tests via Vitest + Testing Library. Phase 1 tem coverage mínima nos seguintes pontos: login feliz, login negado, refresh, cross-tenant bloqueio, mascaramento de log, criptografia/decriptografia PII.
- **D-30:** CI: GitHub Actions com 3 jobs paralelos (lint+type, api-test com Postgres, web-test). Não bloquear merge por coverage no MVP. Adicionar `pre-commit` com lint + format (Prettier + ESLint).
- **D-31:** Seeds: script `pnpm db:seed` cria 2 tenants de teste (`acme-milhas` + `voa-rede`), 1 admin por tenant. Útil para devs e E2E.

### Dev Experience
- **D-32:** Docker Compose para Postgres local. Comando `pnpm dev` roda API (porta 3001), Web (porta 3000) e Postgres simultaneamente via concurrently ou turbo.
- **D-33:** README do projeto com setup em <10 minutos: clonar → `pnpm install` → `cp .env.example .env` → `pnpm db:up && pnpm db:migrate && pnpm db:seed` → `pnpm dev` → abrir localhost:3000, logar com `admin@acme-milhas.test / changeme`.

### Claude's Discretion
- Estrutura de pastas dentro de `apps/api` (controllers vs handlers, routes/, services/, etc.) — seguir convenção idiomática Fastify.
- Naming exato de arquivos e funções utilitárias.
- Versões específicas de pacotes (escolher LTS estáveis no momento da instalação).
- Implementação de paginação no `GET /clientes` placeholder (cursor vs offset; recomendado offset por simplicidade no MVP).
- Configuração específica do Prisma client extension para tenant filter — padrão `$extends` da Prisma 5+.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Produto & Requisitos
- `PRD_Gestor_de_Milhas.md` §1 (visão), §3 (arquitetura/premissas), §4.1–4.3 (tenants/users/clientes — apenas estrutura geral; tabelas clientes/passageiros não são desta fase), §9 (segurança, roles, LGPD)
- `.planning/PROJECT.md` — Core Value, Constraints, Key Decisions
- `.planning/REQUIREMENTS.md` — REQ-IDs cobertos nesta fase: CORE-01, CORE-02, CORE-03, UX-01, UX-02, SEC-01, SEC-02, SEC-05
- `.planning/ROADMAP.md` §"Phase 1" — goal, success criteria e cross-cutting contracts

### Design System
- `https://github.com/alchaincyf/huashu-design` — repositório oficial do Huashu Design. Estratégia: clonar em `packages/ui/huashu-source/` como leitura, extrair tokens e adaptar para Tailwind config.

### Convenções a serem criadas nesta fase (servirão de referência para fases futuras)
- `apps/api/src/middleware/tenant.ts` — fonte da verdade do tenant guard (Phases 2–6 dependem)
- `apps/api/src/lib/audit.ts` — helper de auditoria (Phases 4+ usarão para emissões/movimentações)
- `apps/api/src/lib/encryption.ts` — wrappers de `pgp_sym_encrypt/decrypt` para PII (Phase 2 consome em clientes/passageiros)
- `packages/shared/src/api-envelope.ts` — tipo `ApiResponse<T>` do envelope padrão
- `packages/ui/src/components/*` — Button, TextField, AppShell, EmptyState, Toast (Phases 2+ reaproveitam)
- `tailwind.config.ts` (raiz de `apps/web`) — tokens do Huashu Design materializados

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **Nenhum código existente.** Greenfield 100% — todo asset será criado nesta fase.

### Established Patterns
- **PRD §3 lock-ins:** UUID PK, TIMESTAMPTZ, soft-delete + auditoria em toda tabela, isolamento por `tenant_id`, saldo derivado (regra aplicada em Phase 3).
- **Envelope de resposta** `{success, data, message, timestamp}` — definido no PRD §5 (Guia de PRD).
- **Convenção de endpoints** `/api/v1/*` — PRD §5.

### Integration Points
- N/A nesta fase (não há sistemas existentes para integrar). Fora do código: PostgreSQL via Docker Compose para dev local. Em produção (fora do escopo Phase 1, mas a arquitetura deve permitir): RDS/Supabase/Neon — não decidir agora.

</code_context>

<specifics>
## Specific Ideas

- O usuário pediu explicitamente: **persistir contexto sempre** (atendido pela estrutura `.planning/` + commits atômicos por etapa), **verificação cruzada** entre fases (atendida por `<canonical_refs>` + cross-cutting contracts no ROADMAP) e **MVP rápido** (atendido por: monorepo simples, stack opinativa, sem dark mode/i18n, sem NestJS/microserviços).
- Design system **Huashu Design** é definição de produto — não substituir por shadcn/HeroUI/MUI mesmo que pareçam mais ergonômicos. Quando faltar um componente, criar dentro do espírito visual do Huashu (estética chinesa moderna, opinativa).
- PRD §6.6 deixa claro: **check-in 48h** (não 24h) — embora seja regra de Phase 4, registrar aqui como contract sabido para evitar que dev do front "ajuste para 24h" achando que é bug.
- PRD §1.3: **senhas de programas de fidelidade não são armazenadas em formato algum nas Fases 1 e 2**. A criptografia PII (D-18) é APENAS para CPF/passaporte/nascimento. Cofre de credenciais é Fase 3 (fora deste roadmap).

</specifics>

<deferred>
## Deferred Ideas

- **Login com 2FA / OAuth** — não no MVP; possível Fase 2+ se houver demanda dos primeiros gestores.
- **Recuperação de senha por e-mail** — depende de motor de e-mail externo, que é Fase 2. Para o MVP, reset manual pelo admin do tenant (não implementar UI agora; documentar como limitação conhecida).
- **i18n / pt-BR como primeiro idioma** — front é pt-BR hard-coded; estrutura de i18n fica para futuro.
- **Dark mode** — tokens preparados, implementação fica para depois.
- **Telemetria/Observabilidade** (Sentry, OTel) — adicionar antes do go-live, fora do MVP funcional.
- **Limite de plano por tenant** (PRD §15.2 ponto 5) — depende do modelo comercial final; não implementar enforcement agora.
- **Importação inicial via CSV do Notion** (PRD §15.2 ponto 4) — ferramenta auxiliar, criar quando os primeiros gestores forem migrar (provavelmente após Phase 2/3).

</deferred>

---

*Phase: 1-Foundation + Auth Slice*
*Context gathered: 2026-06-11*
