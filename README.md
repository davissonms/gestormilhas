# GestorMilhas

Plataforma SaaS multi-tenant para **gestão de clientes de milhas aéreas**: cadastro, saldos por programa, livro-caixa de milhas, emissões com cálculo automático de economia, transferências, clubes, demandas operacionais e portal do cliente.

**Core value:** Saldo de milhas rastreável + economia comprovada por emissão. O livro-caixa é a única fonte de verdade do saldo; cada emissão exibe quanto a gestão economizou vs. preço direto na cia.

- Source of truth: [PRD_Gestor_de_Milhas.md](./PRD_Gestor_de_Milhas.md)
- Roadmap: [.planning/ROADMAP.md](./.planning/ROADMAP.md)
- Requirements: [.planning/REQUIREMENTS.md](./.planning/REQUIREMENTS.md)

---

## Quick Start (<10 minutes)

Prerequisites: **Node 20+**, **pnpm 10+**, **Docker** (for Postgres 16).

```bash
# 1. Clone
git clone https://github.com/davissonms/gestormilhas.git
cd gestormilhas

# 2. Install workspace dependencies
pnpm install

# 3. Configure environment
cp .env.example .env

# 4. Bring Postgres up, run migrations, seed test tenants
pnpm db:up
pnpm db:migrate
pnpm db:seed

# 5. Start API (3001) + Web (3000) in parallel
pnpm dev
```

Open <http://localhost:3000> and log in with:

| Email                       | Password   | Tenant       |
| --------------------------- | ---------- | ------------ |
| `admin@acme-milhas.test`    | `changeme` | acme-milhas  |
| `admin@voa-rede.test`       | `changeme` | voa-rede     |

> Migration and seed scripts come online in plan **01-02**. After plan 01-01 (this scaffold), only `pnpm install` and `pnpm db:up` are functional.

---

## Monorepo Layout

```
gestormilhas/
├── apps/
│   ├── api/                # Fastify + Prisma backend (plan 01-02)
│   └── web/                # Vite + React frontend (plan 01-04)
├── packages/
│   ├── shared/             # Zod schemas + ApiResponse envelope (plan 01-02)
│   └── ui/                 # Huashu Design system (plan 01-04)
├── scripts/
│   └── init-db.sql         # pgcrypto + uuid-ossp extensions
├── docker-compose.yml      # Postgres 16-alpine
├── pnpm-workspace.yaml
├── turbo.json
├── tsconfig.base.json
└── .env.example
```

## Root scripts

| Script              | What it does                                              |
| ------------------- | --------------------------------------------------------- |
| `pnpm dev`          | `turbo run dev --parallel` — API + Web concurrently       |
| `pnpm build`        | `turbo run build`                                         |
| `pnpm lint`         | `turbo run lint`                                          |
| `pnpm typecheck`    | `turbo run typecheck`                                     |
| `pnpm test`         | `turbo run test`                                          |
| `pnpm db:up`        | `docker compose up -d db` — Postgres 16 on `localhost:5432` |
| `pnpm db:down`      | `docker compose down`                                     |
| `pnpm db:migrate`   | `prisma migrate dev` inside `apps/api` (plan 01-02)       |
| `pnpm db:seed`      | Seeds 2 tenants + 1 admin each (plan 01-02)               |
| `pnpm format`       | `prettier --write .`                                      |

## Tech stack (Phase 1 lock-ins)

| Layer    | Choice                                                                       |
| -------- | ---------------------------------------------------------------------------- |
| Runtime  | Node 20, pnpm workspaces, Turbo                                              |
| Backend  | Fastify + TypeScript + Prisma 5+ + PostgreSQL 16 (pgcrypto, uuid-ossp)        |
| Frontend | Vite + React 18 + Tailwind + React Router + TanStack Query                   |
| Validation | Zod (shared between API and Web via `@gestormilhas/shared`)                |
| Auth     | JWT access (15m) + httpOnly refresh cookie (7d, rotated); argon2id           |
| Design   | [Huashu Design](https://github.com/alchaincyf/huashu-design) → `packages/ui` |

See `.planning/phases/01-foundation-auth-slice/01-SKELETON.md` for the full architectural contract.

## Status

Currently executing **Phase 1 — Foundation + Auth Slice** (plan 01-01: scaffold).

License: proprietary (TBD).
