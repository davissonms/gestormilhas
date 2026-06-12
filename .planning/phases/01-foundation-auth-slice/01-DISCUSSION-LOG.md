# Phase 1: Foundation + Auth Slice - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-06-11
**Phase:** 01-Foundation + Auth Slice
**Mode:** `--auto` (recommended defaults selected without user prompts; aligned with workflow_defaults memory: MVP-first + Huashu Design + multi-tenant)
**Areas discussed:** Stack & Layout, Auth & Multi-tenancy, Schema Inicial, PII & Logs, Auditoria, Frontend & Design System, API Convention, Testing & CI, DX

---

## Stack & Project Layout

| Option | Description | Selected |
|--------|-------------|----------|
| Monorepo pnpm (apps/api, apps/web, packages/*) | Tipos compartilhados, contrato único | ✓ |
| Multi-repo (repos separados back/front) | Mais isolamento, mas drift de tipos | |
| Single repo flat | Simples mas mistura responsabilidades | |

**Choice:** Monorepo pnpm — facilita compartilhar Zod schemas e tipos de envelope entre back e front.

| Option | Description | Selected |
|--------|-------------|----------|
| Node + Fastify + TS | Performance, plugins prontos, schemas tipados | ✓ |
| Node + NestJS | Estrutura forte, mas verboso para MVP | |
| Node + Express | Familiar, mas validação manual atrasa | |
| Python + FastAPI | Excelente DX, mas dobra stack do front | |

**Choice:** Fastify + TS — MVP rápido + tipo-seguro.

| Option | Description | Selected |
|--------|-------------|----------|
| Prisma | Migrations + types automáticos | ✓ |
| Drizzle | Mais leve, SQL-first | |
| TypeORM | Mais maduro mas pesado | |
| Kysely | Type-safe query builder puro | |

**Choice:** Prisma — Migration DX + types gerados.

---

## Auth & Multi-tenancy

| Option | Description | Selected |
|--------|-------------|----------|
| JWT access + refresh (cookie httpOnly) | Stateless, fácil em SPA | ✓ |
| Session cookie + Redis | Mais simples revogação, custo de infra | |
| Auth0 / Clerk | Tira o trabalho, custo $$ + lock-in | |

**Choice:** JWT 15min + refresh 7d em cookie httpOnly. Refresh rota dedicada.

| Option | Description | Selected |
|--------|-------------|----------|
| argon2id | Moderno, recomendado OWASP | ✓ |
| bcrypt | Tradicional, ainda aceitável | |
| scrypt | OK mas menos comum no Node | |

**Choice:** argon2id.

| Option | Description | Selected |
|--------|-------------|----------|
| Tenant middleware + Prisma extension global | Garantia em camada única | ✓ |
| Row Level Security no Postgres | Defesa em profundidade mas mais setup | |
| Filtro manual em cada query | Frágil — alguém vai esquecer | |

**Choice:** Middleware + Prisma `$extends` injetando `tenant_id` em todo WHERE. (RLS pode ser adicionado em Fase 3+ como defesa extra.)

---

## Schema Inicial

**Tables:** tenants, users, audit_logs, refresh_tokens — todas com padrão UUID/TIMESTAMPTZ/soft-delete/auditoria (exceto audit_logs append-only).

**Notes:** Tabela `users` com unique `(tenant_id, lower(email))` permite o mesmo e-mail em tenants diferentes (gestores podem gerenciar múltiplas operações).

---

## PII Encryption & Log Masking

| Option | Description | Selected |
|--------|-------------|----------|
| pgcrypto pgp_sym_encrypt + key in env | Simples, criptografia at-rest real | ✓ |
| Application-side AES-GCM | Mais flexível mas keys travel app↔db | |
| KMS / Secrets Manager | Ideal mas overkill para MVP | |

**Choice:** pgcrypto. KMS fica para produção/Fase 3 (cofre).

| Option | Description | Selected |
|--------|-------------|----------|
| pino com redact | Built-in, performático | ✓ |
| Custom log sanitizer | Mais controle, mais código | |
| Sem mascaramento | Risco LGPD — descartado | |

**Choice:** pino redact em campos `cpf`, `passaporte_numero`, `data_nascimento`, `password*`, `token`, `authorization`.

---

## Auditoria

| Option | Description | Selected |
|--------|-------------|----------|
| Middleware + helper audit() chamado em handlers críticos | Explícito, controlável | ✓ |
| Trigger no Postgres | Garantia DB, mas opaco para o app | |
| Logger genérico | Não estruturado, não filtrável | |

**Choice:** middleware + `audit()` helper. Phase 1 audita auth events + cross-tenant block.

---

## Frontend & Design System

| Option | Description | Selected |
|--------|-------------|----------|
| Vite + React + TS + Tailwind | Stack moderna, fast HMR | ✓ |
| Next.js | SSR/RSC, mais features mas mais complexidade | |
| Remix | Simpler que Next mas curva extra | |

**Choice:** Vite + React + TS + Tailwind — SPA é suficiente; SSR não agrega para um SaaS de gestão.

| Option | Description | Selected |
|--------|-------------|----------|
| Clonar huashu-design, extrair tokens, adaptar Tailwind | Controle total, sem dependência travada | ✓ |
| Git submodule | Pesa no repo, atrasa updates | |
| Reescrever do zero seguindo estética | Custo alto sem benefício no MVP | |

**Choice:** clonar como referência → tokens em `packages/ui/tokens.ts` → Tailwind config. Componentes Phase 1: Button, TextField, AppShell, EmptyState, Toast.

| Option | Description | Selected |
|--------|-------------|----------|
| Light only nesta fase, tokens preparados para dark | MVP rápido + futuro destravado | ✓ |
| Light + dark já | Custo extra sem demanda confirmada | |

**Choice:** light only.

---

## API Convention

**Locked:**
- Base URL `/api/v1/*`
- Envelope `{ success, data, message, timestamp, errors }`
- Phase 1 endpoints: `POST /auth/login`, `POST /auth/logout`, `POST /auth/refresh`, `GET /auth/me`, `GET /clientes` (placeholder)

---

## Testing & CI

- **Vitest** em ambos pacotes; **testcontainers / docker-compose** para Postgres em testes de integração.
- **GitHub Actions** 3 jobs paralelos (lint+type, api-test, web-test).
- Sem gate de coverage no MVP — qualidade vem dos testes-chave (cross-tenant, mascaramento, encrypt/decrypt).

---

## DX

- Docker Compose + `pnpm dev` (concurrently/turbo).
- Setup README < 10 minutos.
- Seed: 2 tenants + 1 admin cada.

---

## Claude's Discretion

- Estrutura de pastas dentro de `apps/api`.
- Versões exatas dos pacotes (LTS no momento da instalação).
- Implementação de paginação no `GET /clientes` placeholder.
- Naming exato de tabelas internas, arquivos, helpers.

## Deferred Ideas

- 2FA / OAuth
- Recuperação de senha por e-mail (depende motor de e-mail = Fase 2)
- i18n (front pt-BR hard-coded por enquanto)
- Dark mode (tokens preparados)
- Telemetria/Sentry/OTel
- Limites de plano por tenant (depende modelo comercial)
- Importador CSV do Notion (criar quando primeiros gestores migrarem)
