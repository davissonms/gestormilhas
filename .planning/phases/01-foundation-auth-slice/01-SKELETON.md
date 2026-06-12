---
phase: 01-foundation-auth-slice
type: walking-skeleton
created: 2026-06-11
---

# Walking Skeleton — Phase 1 (GestorMilhas MVP)

> The thinnest possible end-to-end working stack for GestorMilhas. Every subsequent phase builds on this without renegotiating these decisions.

## What "Thinnest End-to-End Slice" Means For This MVP

A real human (a gestor) can do this on day one:

1. Clone the repo, run 4 commands in <10 minutes, and reach a working web app at `http://localhost:3000` (per D-33).
2. Open `/login`, type `admin@acme-milhas.test / changeme`, hit Enter, and land on `/clientes`.
3. See an empty state ("Nenhum cliente cadastrado ainda") rendered with **Huashu Design** tokens and components, responsive at 375px.
4. Behind the scenes: the login produced a JWT containing `tenant_id`, the `/clientes` request was filtered by the tenant middleware, an `audit_logs` row was written for `login_success`, and the access token lives only in memory (refresh in httpOnly cookie).
5. From the same checkout, push to GitHub → CI runs 3 parallel jobs (lint+type, api integration tests with Postgres, web tests + build) — all green.

That is the walking skeleton. Nothing more — no client CRUD, no programs, no emissions. All of that is Phase 2+ standing on this spine.

## Architectural Decisions Recorded Here (Cross-Cutting Contracts)

These are decided ONCE in Phase 1 and consumed unchanged by Phases 2–6. Changing any of these requires an explicit phase transition.

### Stack

| Layer | Choice | Source decision |
|---|---|---|
| Repo layout | pnpm monorepo: `apps/api`, `apps/web`, `packages/ui`, `packages/shared` | D-01 |
| Backend runtime | Node.js 20 + Fastify + TypeScript | D-02 |
| ORM | Prisma 5+ with `$extends` for tenant middleware | D-03, D-10 |
| Database | PostgreSQL 16 with `pgcrypto` + `uuid-ossp` extensions | D-04 |
| Frontend | Vite + React 18 + TypeScript + Tailwind + React Router + TanStack Query | D-05 |
| Validation | Zod, shared between API and Web via `@gestormilhas/shared` | D-06 |
| Env management | dotenv + Zod validation at boot (fail fast) | D-07 |
| Auth | JWT access (15min) + httpOnly refresh cookie (7d, rotated); argon2id hashes | D-08, D-09 |
| Tenant isolation | `tenant_id UUID` on every table; Prisma `$extends` injects filter on every query; cross-tenant → 403 + audit | D-10, D-11 |
| Roles (Phase 1) | `admin`, `operador` (cliente-portal is Phase 6 token, not a login) | D-12 |
| PII at-rest | `pgcrypto.pgp_sym_encrypt` via `encryptPII()` helper, key in `PII_ENCRYPTION_KEY` env | D-18 |
| PII in logs | pino + redact for `password`, `token`, `cpf` (→`***.***.***-XX`), `passaporte_numero`, `data_nascimento` | D-19 |
| Audit | `audit_logs` table (append-only) + `audit()` helper called on login/logout/refresh/cross-tenant; expanded in later phases | D-13, D-16, D-20 |
| Design system | Huashu Design (https://github.com/alchaincyf/huashu-design) — cloned locally, tokens extracted, primitives built in `packages/ui` | D-21, D-22 |
| Responsive | Tailwind breakpoints sm/md/lg/xl; AppShell drawer on mobile | D-23 |
| Dark mode | Tokens prepared (CSS vars), implementation deferred | D-24 |
| API base | `/api/v1/*` with envelope `{success, data, message, timestamp, errors}` | D-26 |
| CORS | Allowlist `WEB_ORIGIN`, credentials:true | D-28 |
| Testing | Vitest everywhere; testcontainers Postgres for API integration | D-29 |
| CI | GitHub Actions, 3 parallel jobs (lint+type, api-test, web-test) | D-30 |
| Local dev | Docker Compose for Postgres; `pnpm dev` runs API+Web concurrently | D-32 |

### Directory Layout (locked)

```
gestormilhas/
├── apps/
│   ├── api/                          # Fastify + Prisma backend
│   │   ├── src/
│   │   │   ├── config/env.ts         # Zod-validated env
│   │   │   ├── lib/                  # logger, prisma, jwt, password, audit, encryption
│   │   │   ├── middleware/           # auth, tenant ($extends), request-context (ALS)
│   │   │   ├── routes/               # auth, clientes, health (registered under /api/v1)
│   │   │   ├── plugins/              # zod type provider, error handler
│   │   │   ├── app.ts                # Fastify factory
│   │   │   └── server.ts             # entrypoint
│   │   ├── prisma/                   # schema.prisma, migrations/, seed.ts, seed-data.ts
│   │   └── test/                     # integration tests + helpers
│   └── web/                          # Vite + React frontend
│       ├── src/
│       │   ├── lib/                  # api-client, query-client, auth-storage
│       │   ├── features/
│       │   │   ├── auth/             # LoginPage, RequireAuth, useAuth, LogoutAction
│       │   │   ├── clientes/         # ClientesPage (empty list in Phase 1)
│       │   │   └── layout/           # AuthenticatedLayout (uses AppShell)
│       │   ├── styles/globals.css
│       │   ├── router.tsx
│       │   ├── App.tsx
│       │   └── main.tsx
│       ├── index.html
│       ├── tailwind.config.ts
│       └── vite.config.ts
├── packages/
│   ├── shared/                       # ApiResponse<T>, Zod schemas, error codes, JWT types
│   │   └── src/{api-envelope.ts, error-codes.ts, schemas/, types/}
│   └── ui/                           # Huashu Design system
│       ├── huashu-source/            # Cloned reference (gitignored, .gitkeep only)
│       ├── src/
│       │   ├── tokens.ts             # Extracted Huashu tokens
│       │   ├── lib/cn.ts
│       │   └── components/           # Button, TextField, Logo, AuthLayout, AppShell, EmptyState, Toast
├── scripts/
│   ├── init-db.sql                   # pgcrypto + uuid-ossp extensions
│   ├── clone-huashu.sh
│   └── walking-skeleton-smoke.sh     # End-to-end proof
├── docker-compose.yml                # Postgres 16
├── pnpm-workspace.yaml
├── turbo.json
├── tsconfig.base.json
├── .env.example
└── .github/workflows/ci.yml
```

### Cross-Cutting Files Established Here (Phases 2–6 will USE these, not modify them)

| File | What it locks in |
|---|---|
| `packages/shared/src/api-envelope.ts` | `ApiResponse<T>` envelope shape (D-26) |
| `packages/shared/src/error-codes.ts` | Canonical error code constants |
| `apps/api/src/middleware/tenant.ts` | Tenant filter middleware (Prisma `$extends`) + `tenantGuard()` helper |
| `apps/api/src/lib/audit.ts` | `audit()` helper writing append-only rows to `audit_logs` |
| `apps/api/src/lib/encryption.ts` | `encryptPII()` / `decryptPII()` / `maskCpf()` |
| `apps/api/src/lib/logger.ts` | pino with redact for PII |
| `apps/api/src/lib/jwt.ts` | Access + refresh signing/verifying + rotation |
| `apps/api/src/lib/password.ts` | argon2id hash/verify |
| `apps/web/tailwind.config.ts` | Huashu tokens materialized for the web app |
| `packages/ui/src/tokens.ts` | Huashu Design tokens (source of truth) |
| `packages/ui/src/components/*` | Button, TextField, Logo, AuthLayout, AppShell, EmptyState, Toast |
| `apps/api/prisma/schema.prisma` | UUID PK + tenant_id + audit/soft-delete + TIMESTAMPTZ pattern |
| `apps/api/prisma/seed.ts` | Tenant + admin bootstrap pattern |

## Endpoints Live At End Of Phase 1

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/health` | Liveness + DB ping (no auth) |
| POST | `/api/v1/auth/login` | Email+password → JWT + refresh cookie |
| POST | `/api/v1/auth/logout` | Revoke refresh + clear cookie |
| POST | `/api/v1/auth/refresh` | Rotate refresh + new access token |
| GET | `/api/v1/auth/me` | Current user (tenant-scoped) |
| GET | `/api/v1/clientes` | Placeholder paginated empty list (proves auth + tenant chain) |

## Frontend Routes Live At End Of Phase 1

| Path | Purpose |
|---|---|
| `/login` | Email + password form |
| `/clientes` | Empty list with `<EmptyState>` (requires auth) |
| `/logout` | Action component that posts logout and redirects |
| `/` | Redirects to `/clientes` |
| `*` | Redirects to `/clientes` |

## Seeds Provided

- Tenants: `acme-milhas`, `voa-rede` (both `America/Sao_Paulo`, ativo).
- Users: `admin@acme-milhas.test` / `changeme` (role: admin, tenant: acme-milhas); `admin@voa-rede.test` / `changeme` (role: admin, tenant: voa-rede).

## Proof Of "Done"

`scripts/walking-skeleton-smoke.sh` exits 0 only when ALL the following are simultaneously true:

1. Postgres up, migrations applied, seeds idempotent.
2. `POST /api/v1/auth/login` returns 200 envelope with JWT that decodes to a payload containing `tenant_id`.
3. `GET /api/v1/clientes` returns 200 envelope `{data: {items: [], page, pageSize, total: 0}}`.
4. The integration test `cross-tenant-block.test.ts` passes (proves 403 + audit row).
5. The integration test `log-redaction.test.ts` passes (proves PII redaction).
6. The integration test `encryption.test.ts` passes (proves pgcrypto round-trip + ciphertext at-rest).
7. `audit_logs` contains at least 2 `login_success` rows.

GitHub Actions CI must also be green: lint+typecheck, api-test (with Postgres service), web-test (incl. build) — all three jobs.

## What Is NOT In The Skeleton (deferred to later phases or out of scope)

- Client CRUD, passageiros, onboarding form → Phase 2.
- Programas, livro-caixa, saldo derivado → Phase 3.
- Emissões + economia → Phase 4.
- Transferências, clubes, expirações, jobs → Phase 5.
- Demandas, lembretes, dashboard, portal cliente → Phase 6.
- 2FA / OAuth, password reset by email, dark mode, i18n, observability (Sentry/OTel), plan limits per tenant, CSV import → deferred per CONTEXT.md.

---
*This document is the contract for Phase 1's foundation. Subsequent phases reference it; they do not edit it.*
