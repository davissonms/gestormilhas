---
phase: 01-foundation-auth-slice
plan: 01
subsystem: foundation
tags: [scaffold, monorepo, docker, infra]
requires: []
provides:
  - pnpm-workspaces
  - docker-compose-postgres
  - tsconfig-base
  - lint-format-baseline
  - env-example
  - readme-quickstart
affects:
  - root-tooling
tech_stack_added:
  - pnpm@10.3.0 (workspaces)
  - turbo@2.x (pipelines)
  - typescript@5.5
  - prettier@3.3
  - eslint@9 + @typescript-eslint
  - postgres:16-alpine (docker)
patterns:
  - "Root scripts proxy `turbo run <task>` for all workspaces"
  - "`.env` excluded from git; only `.env.example` committed (T-01-A-01 mitigation)"
  - "Postgres extensions (pgcrypto, uuid-ossp) auto-installed via mounted init-db.sql"
key_files_created:
  - package.json
  - pnpm-workspace.yaml
  - pnpm-lock.yaml
  - .npmrc
  - .nvmrc
  - .gitignore
  - .editorconfig
  - .prettierrc
  - .prettierignore
  - .eslintrc.cjs
  - tsconfig.base.json
  - turbo.json
  - docker-compose.yml
  - scripts/init-db.sql
  - .env.example
  - README.md
key_files_modified: []
decisions:
  - "Use pnpm 10.3.0 (matches local install); Node engines >=20 per D-01"
  - "Turbo 2.x with `tasks` (not `pipeline`) — schema v2 idiomatic"
  - "Defer apps/* and packages/* manifests to plans 01-02..01-04 per orchestrator scope split"
metrics:
  duration_minutes: 3
  tasks_completed: 2
  files_created: 16
  commits: 2
completed: "2026-06-12"
---

# Phase 01 Plan 01: Monorepo Scaffold Summary

Greenfield pnpm monorepo scaffold with Turbo orchestration, Postgres 16 via Docker Compose (pgcrypto + uuid-ossp), strict TypeScript baseline, ESLint/Prettier/EditorConfig, and a <10-minute README quickstart per D-33.

## What Was Built

### Workspace skeleton
- `package.json` — private root with `gestormilhas` name, `packageManager: pnpm@10.3.0`, Node engines `>=20.0.0`, and all root scripts (`dev`, `build`, `lint`, `typecheck`, `test`, `db:up`, `db:down`, `db:migrate`, `db:seed`, `format`).
- `pnpm-workspace.yaml` — registers `apps/*` and `packages/*` (directories themselves are created by plans 01-02..01-04).
- `pnpm-lock.yaml` — generated via `pnpm install --lockfile-only`; 115 packages resolved (root dev deps only).
- `.npmrc` — `auto-install-peers=true`, `node-linker=isolated`, `strict-peer-dependencies=false` per D-01 conventions.
- `.nvmrc` — `20` per D-02.

### TypeScript baseline
- `tsconfig.base.json` — `strict: true`, `noUncheckedIndexedAccess: true`, `target: ES2022`, `module: ESNext`, `moduleResolution: Bundler`, `isolatedModules: true`. Path aliases for `@gestormilhas/shared` and `@gestormilhas/ui` so subsequent plans get cross-package type resolution for free.

### Turbo pipelines
- `turbo.json` (schema v2) — `dev` (persistent, no cache), `build` (depends on upstream `^build`, outputs `dist/**` / `.next/**`), `lint`, `typecheck`, `test`. `globalDependencies: [".env", "tsconfig.base.json"]` invalidates the entire graph when those change.

### Lint / format
- `.eslintrc.cjs` — `eslint:recommended` + `@typescript-eslint/recommended`; ignores `dist`, `node_modules`, `.turbo`, `.next`, `coverage`, `packages/ui/huashu-source`, and root `*.cjs` configs.
- `.prettierrc` — singleQuote, semi, trailingComma=all, printWidth=100. Matched `.prettierignore`.
- `.editorconfig` — utf-8, LF, 2-space indent, trim trailing whitespace (except `.md`).

### Docker Compose Postgres
- `docker-compose.yml` — `postgres:16-alpine`, named container `gestormilhas-db`, exposes 5432, mounts `scripts/init-db.sql` read-only at `/docker-entrypoint-initdb.d/`, healthcheck via `pg_isready`.
- `scripts/init-db.sql` — `CREATE EXTENSION IF NOT EXISTS pgcrypto;` + `CREATE EXTENSION IF NOT EXISTS "uuid-ossp";` per D-04 / D-18. Plan 01-03 will validate at runtime with `SELECT extname FROM pg_extension`.

### Environment & docs
- `.env.example` — `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_TTL=15m`, `JWT_REFRESH_TTL=7d`, `PII_ENCRYPTION_KEY`, `WEB_ORIGIN`, `API_PORT=3001`, `WEB_PORT=3000`, `NODE_ENV=development`, `LOG_LEVEL=info`.
- `.gitignore` — excludes `.env` (T-01-A-01 mitigation: only `.env.example` ever committed), `node_modules`, `dist`, `.turbo`, `.next`, `coverage`, `packages/ui/huashu-source/`, `*.tsbuildinfo`.
- `README.md` — project intro, <10min quickstart (clone → `pnpm install` → `cp .env.example .env` → `pnpm db:up && pnpm db:migrate && pnpm db:seed` → `pnpm dev` → http://localhost:3000 with `admin@acme-milhas.test / changeme`), monorepo layout diagram, scripts table, tech stack table, links to PRD/ROADMAP/Huashu Design. README explicitly notes that `db:migrate`/`db:seed` come online in plan 01-02 — so first-time devs running this commit get a truthful status.

## Verification

| Check | Result |
| --- | --- |
| `pnpm install --lockfile-only` | OK — 115 packages resolved in 4.1s |
| `docker compose config --quiet` | OK — parses without errors |
| `tsconfig.base.json` exists | OK |
| `turbo.json` exists | OK |
| `.env.example` exists | OK |
| `pnpm-workspace.yaml` exists | OK |
| `scripts/init-db.sql` exists | OK |
| `grep -c "pnpm install" README.md` | 2 (≥1 required) |
| README sections (Quick Start, Layout, Scripts, Tech stack, Status) | All present |

## Scope Boundary

Per orchestrator instructions, **Task 2 of the plan file (workspace package manifests for `apps/api`, `apps/web`, `packages/shared`, `packages/ui`) was intentionally deferred** to plans 01-02..01-04. Reason: those plans actually build the package contents; creating empty manifests now would require either committing devDependencies for code that does not yet exist or installing them only to delete them. The orchestrator's instruction was: "DO NOT install dependencies for `apps/api`, `apps/web`, `packages/ui`, `packages/shared` yet — those are created by plans 02/03/04."

The `frontmatter.files_modified` list in the original PLAN.md included those four manifests; downstream plans will create them. Verification truths from the plan's `must_haves` that depend on workspaces (`pnpm -r typecheck`, `pnpm -r lint`, cross-package `workspace:*` links) will be re-verified once plan 01-02 lands.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 — Tooling] Use pnpm 10.3.0 instead of pnpm 9.x**

- **Found during:** Task 1 root `package.json` creation
- **Issue:** Plan says `packageManager pnpm@9.x`; environment provides pnpm 10.3.0 (per orchestrator environment context).
- **Fix:** Pinned `packageManager` to `pnpm@10.3.0` to match the actually-installed version. Avoids Corepack churn and lockfile-format mismatches.
- **Files modified:** `package.json`
- **Commit:** `90a04fa`

**2. [Rule 3 — Tooling] Turbo v2 schema (`tasks` not `pipeline`)**

- **Found during:** Task 1 `turbo.json` creation
- **Issue:** Turbo renamed `pipeline` → `tasks` in v2; the plan example pre-dates that.
- **Fix:** Used `tasks` key. Behavior is equivalent.
- **Files modified:** `turbo.json`
- **Commit:** `90a04fa`

**3. [Documented] Node 25 available locally vs Node 20 LTS in plan**

- Local environment exposes Node v25.9.0. The plan and `.nvmrc` pin Node 20 (D-02). No code changes needed; `.nvmrc` keeps the lock-in for CI and other devs. The scaffold itself is runtime-version-agnostic.

**4. [Added — Rule 2] `.prettierignore` not in original file list**

- **Reason:** Prettier needs an explicit ignore file to skip `pnpm-lock.yaml`, `node_modules`, `dist`, etc. when `pnpm format` is run; otherwise the first invocation rewrites the lockfile.
- **Files created:** `.prettierignore`

## Threat Mitigations Applied

| Threat ID | Mitigation | Evidence |
| --- | --- | --- |
| T-01-A-01 (Info disclosure: `.env` checked in) | `.gitignore` excludes `.env`; only `.env.example` committed with placeholder values. | `.gitignore` line `.env` |
| T-01-A-02 (Tampering: init script) | Accepted (local dev only). `init-db.sql` mounted read-only with `:ro` flag. | `docker-compose.yml` volume mount |

## Commits

| # | Hash | Type | Message |
| --- | --- | --- | --- |
| 1 | `90a04fa` | feat | feat(01-01): scaffold pnpm monorepo + docker compose |
| 2 | `15ef93b` | chore | chore(01-01): verify scaffold — generate pnpm-lock.yaml |

## Self-Check: PASSED

- All 16 files listed in `key_files_created` verified present on disk.
- Both commits (`90a04fa`, `15ef93b`) present in `git log`.
- No stubs, no placeholder code paths introduced (this plan ships only config).
- No new threat surface beyond the threat register.

## Next Plan

**01-02** — Shared contracts (`@gestormilhas/shared`: ApiResponse envelope, error codes, Zod schemas) + Huashu Design system (`@gestormilhas/ui`: tokens + 7 primitive components). Will create `apps/api`, `apps/web`, `packages/shared`, `packages/ui` directory shells and exercise `pnpm -r typecheck` / `pnpm -r lint` end-to-end.
