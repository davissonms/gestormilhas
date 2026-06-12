---
phase: 01-foundation-auth-slice
plan: 05
subsystem: ci-seeds-smoke
tags: [prisma, seeds, github-actions, ci, smoke-test, walking-skeleton, postgres]
requires:
  - prisma-schema-phase1
  - api-routes-auth-clientes
  - web-app-built
  - argon2id-password-helpers
provides:
  - idempotent-seeds-2-tenants-2-admins
  - github-actions-ci-3-parallel-jobs
  - walking-skeleton-smoke-script
  - phase-1-walking-skeleton-proof
affects: []
tech_stack_added:
  - "GitHub Actions (3 jobs: lint+type, api-test w/ postgres:16-alpine service, web-test)"
patterns:
  - "Idempotent seeds via upsert (tenants by slug; users via findFirst→update/create since composite uniqueness lives in a partial functional index)"
  - "Seeds print a summary table + DEV/TEST-ONLY credential reminder; never throw on re-run"
  - "Smoke script reuses plan 01-03's integration tests as SC3/SC4 evidence (plan-checker F-4 sanction) — no attack re-implementation in shell"
  - "Smoke script invokes psql exclusively via `docker compose exec -T db psql` to keep host requirements minimal"
  - "Smoke uses tsx-based API runtime (no build step required); cleanup trap kills child API on any exit path"
  - "CI api-test job uses host port 5432 (no local-dev port-remap conflict); test/setup.ts honors TEST_DATABASE_URL"
key_files_created:
  - apps/api/prisma/seed-data.ts
  - apps/api/prisma/seed.ts
  - .github/workflows/ci.yml
  - scripts/walking-skeleton-smoke.sh
  - .planning/phases/01-foundation-auth-slice/01-WALKING-SKELETON-PROOF.md
  - .planning/phases/01-foundation-auth-slice/01-05-SUMMARY.md
key_files_modified:
  - .planning/REQUIREMENTS.md (8 Phase 1 REQ-IDs flipped Pending → Complete)
  - .planning/STATE.md (5/5 plans, Phase 1 → complete)
  - .planning/ROADMAP.md (Phase 1 checkbox marked complete; progress row updated)
decisions:
  - "Seeds use findFirst-then-update-or-create for users (not Prisma `upsert`) because the composite uniqueness on (tenant_id, LOWER(email)) is a partial functional index outside Prisma's `@@unique`"
  - "Seed re-runs refresh the password_hash so a credential rotation here would be picked up — still idempotent on row count"
  - "CI pinned to Node 20 LTS even though dev uses Node 25 (per plan): LTS is the stable target for CI; dev's Node 25 is a personal-machine choice"
  - "CI api-test job exposes both DATABASE_URL and TEST_DATABASE_URL pointing to the postgres:16-alpine service (test/setup.ts honors TEST_DATABASE_URL with that fallback)"
  - "Smoke does NOT include a headless-browser visual SC2 check — sanctioned by plan-checker F-4; UI half of SC2 is proved by 9/9 component tests from plan 01-04"
  - "Smoke runs the integration tests in series (not the full --filter test) to keep each step's pass/fail attributable to a specific SC; vitest re-runs the full suite per step but only the targeted file's pass is the asserted evidence"
metrics:
  duration_minutes: 18
  tasks_completed: 3
  files_created: 6
  commits: 4
completed: "2026-06-12"
---

# Phase 01 Plan 05: CI + Seeds + Walking-Skeleton Smoke Summary

Closes Phase 1's walking skeleton. Idempotent Prisma seeds bootstrap two tenants (`acme-milhas`, `voa-rede`) and one admin user each (`admin@acme-milhas.test` / `admin@voa-rede.test`, both `changeme` argon2id-hashed). GitHub Actions CI defines three parallel jobs — lint-type (recursive typecheck + lint), api-test (postgres:16-alpine service + pgcrypto/uuid-ossp + prisma migrate deploy + the 21-test integration suite), web-test (shared typecheck + UI tests + web tests + production build). A bash smoke script boots Postgres → migrates → seeds twice → starts the API → asserts JWT-with-tenant_id login + paginated empty `/clientes` envelope + ≥2 `login_success` audit rows + schema introspection on every Phase 1 table, then re-runs cross-tenant-block / log-redaction / encryption integration tests as the SC3/SC4 evidence sanctioned by plan-checker F-4. **Smoke exits 0; PROOF.md commits the evidence.**

## What Was Built

### Task 1 — Idempotent Prisma seeds

`apps/api/prisma/seed-data.ts` exports two read-only arrays — `SEED_TENANTS` (acme-milhas, voa-rede; both `America/Sao_Paulo`) and `SEED_USERS` (one admin per tenant; password `changeme`).

`apps/api/prisma/seed.ts`:

1. Upserts each tenant by `slug` (Prisma supports this natively because `slug` is `@unique`).
2. For each user: looks up the tenant, then `findFirst` for an existing soft-undeleted user with that email; if present, `update` (refresh nome/role/password_hash); if absent, `create`. The composite uniqueness on `(tenant_id, LOWER(email)) WHERE deleted_at IS NULL` is a partial functional index from migration `20260612000001_lower_email_index` — not a Prisma `@@unique`, so Prisma's `upsert` can't target it.
3. Prints a summary table (`Tenants in DB: 2`, `Users in DB: 2`) followed by a DEV/TEST-ONLY credentials reminder.
4. Wraps in `try { } catch { process.exit(1) } finally { prisma.$disconnect() }`.

`pnpm db:seed` (root) routes to `pnpm --filter @gestormilhas/api db:seed` which is already wired to `tsx prisma/seed.ts`. Re-running is a no-op on row count (proven by running twice in succession during execution + in the smoke).

### Task 2 — GitHub Actions CI (3 parallel jobs)

`.github/workflows/ci.yml`:

| Job | What it does |
|-----|--------------|
| `lint-type` | checkout → pnpm install --frozen-lockfile → prisma generate → `pnpm -r typecheck` → `pnpm -r lint` |
| `api-test`  | services.postgres = postgres:16-alpine (ports 5432:5432); env injects DATABASE_URL + TEST_DATABASE_URL + JWT secrets + 32-byte PII_ENCRYPTION_KEY; psql client install; `CREATE EXTENSION pgcrypto / uuid-ossp`; prisma generate + migrate deploy; `pnpm --filter @gestormilhas/api test` (21 integration tests) |
| `web-test`  | shared typecheck + UI vitest + web vitest + web production `vite build` |

Notes:
- Node 20 LTS pinned for CI stability (dev runs Node 25; CI uses the LTS target).
- pnpm pinned to `10.3.0` to match repo root `packageManager`.
- Concurrency group cancels superseded runs on the same branch.
- YAML syntax validated locally via `python3 -c "import yaml; yaml.safe_load(open('.github/workflows/ci.yml'))"` — 3 jobs parsed.
- Trigger: `push` + `pull_request` on `main` / `develop`.

### Task 3 — Walking-skeleton smoke + recorded proof

`scripts/walking-skeleton-smoke.sh`:

```text
0.  Pre-flight (docker, jq, curl, pnpm; .env present)
1.  docker compose up -d db; wait for pg_isready
2.  prisma migrate deploy
3.  pnpm db:seed (run TWICE — idempotency proof)
4.  Start API in background via tsx; wait for /health 200
5.  POST /auth/login (acme) → assert 200 envelope + access_token length>20 + JWT payload.tenant_id matches acme Tenant.id
6.  GET /clientes (Bearer acme) → assert 200 + {items:[], total:0}
7.  POST /auth/login (voa) → second tenant identity surface
8.  psql via docker exec → assert ≥2 login_success rows
9.  information_schema introspection: every Phase 1 table has the required cols + created_at is TIMESTAMPTZ (audit_logs correctly omits updated_at/deleted_at per D-16)
10. Kill API child
11. Re-run cross-tenant-block.test.ts (SC3 evidence)
12. Re-run log-redaction.test.ts (SC4a evidence)
13. Re-run encryption.test.ts (SC4b evidence)
14. Print final audit_logs counts
```

Set `-euo pipefail`; cleanup trap kills the child API on any exit path. Exits 0 only when every assertion passes; prints a green ✓ summary table at the end.

`.planning/phases/01-foundation-auth-slice/01-WALKING-SKELETON-PROOF.md` records: timestamp `2026-06-12T04:20:16Z`, host info (Darwin arm64, Node 25.9.0, pnpm 10.3.0, Docker 29.1.2), git SHA at run time `66bb9a9`, the smoke summary output, success-criteria mapping table (SC1→SC5 each mapped to the smoke step that proved it), REQ-IDs coverage table for all 8 Phase 1 requirements, known limitations.

## Run Result

```text
════════════════════════════════════════════════════════════════════
  PHASE 1 WALKING SKELETON — RESULT
════════════════════════════════════════════════════════════════════
  ✓ 1. Postgres up and healthy
  ✓ 2. Migrations applied
  ✓ 3. Seeds idempotent (2 runs, no error)
  ✓ 4. API booted (/health 200)
  ✓ 5. SC1: Login returns 200 + JWT bound to tenant_id
  ✓ 6. SC2: GET /clientes returns empty paginated envelope
  ✓ 7. Second tenant login OK
  ✓ 8. audit_logs has 2 login_success rows
  ✓ 9. SC5: Schema has tenant_id/UUID PK/TIMESTAMPTZ/audit cols on all tables
  ✓ 11. SC3: cross-tenant attempt → 403 + audit row (integration test)
  ✓ 12. SC4a: PII masked in logs (integration test)
  ✓ 13. SC4b: PII encrypted at-rest (integration test)
════════════════════════════════════════════════════════════════════
  audit_logs total: 2  (login_success: 2)
════════════════════════════════════════════════════════════════════
```

Exit code: **0**. All 5 Phase 1 success criteria + all 8 Phase 1 REQ-IDs proven green.

## Phase 1 Success Criteria → Final Mapping

| # | Criterion                                                                | Evidence                                  |
|---|--------------------------------------------------------------------------|-------------------------------------------|
| 1 | Login → JWT bound to `tenant_id`                                         | Smoke step 5 ✓                            |
| 2 | `/clientes` lists (empty) with Huashu Design responsive                  | Smoke step 6 (API) + plan 01-04 9/9 UI tests ✓ |
| 3 | Cross-tenant → 403 + audit row                                           | Smoke step 11 (cross-tenant-block test) ✓ |
| 4 | PII masked in logs + encrypted at-rest                                   | Smoke steps 12 + 13 ✓                     |
| 5 | Every schema table has tenant_id / UUID PK / TIMESTAMPTZ / audit cols    | Smoke step 9 (information_schema scan) ✓  |

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 — Environment] Pre-flight `psql` requirement dropped**

- **Found during:** First smoke run.
- **Issue:** Initial script required `psql` on host PATH. Local Mac has it only at `/opt/homebrew/opt/libpq/bin/psql` (libpq keg-only). But the script actually invokes psql *exclusively* via `docker compose exec -T db psql ...` — a host-side binary is never used.
- **Fix:** Removed `psql` from the pre-flight `for tool in …; do` check. Other tools (`docker`, `jq`, `curl`, `pnpm`) remain required.
- **Files modified:** `scripts/walking-skeleton-smoke.sh`
- **Commit:** folded into `3d76a5d`.

No other deviations.

### Auth Gates Encountered

None. Plan ran fully autonomous.

## Threat Mitigations Applied

| Threat ID  | Disposition  | Evidence                                                                             |
| ---------- | ------------ | ------------------------------------------------------------------------------------ |
| T-01-E-01  | mitigate ✓   | Seed prints DEV/TEST-ONLY reminder; emails use `.test` TLD; password `changeme` documented as rotate-before-prod in PROOF.md "Known Limitations" |
| T-01-E-02  | accept       | CI workflow uses hardcoded test-only secrets (min 32 bytes to pass env validation); no real prod values in workflow file |

## Verification

| Check                                                                          | Result                              |
| ------------------------------------------------------------------------------ | ----------------------------------- |
| `pnpm db:seed && pnpm db:seed` (idempotency)                                   | OK — no error, rows stable at 2/2    |
| `psql -tAc "SELECT substring(password_hash,1,12) FROM users"`                   | `$argon2id$v=` (×2) — not plaintext  |
| `test -f .github/workflows/ci.yml`                                              | OK                                  |
| `grep -c 'postgres:16-alpine' .github/workflows/ci.yml`                         | 1                                   |
| `python3 -c "import yaml; yaml.safe_load(open('.github/workflows/ci.yml'))"`    | OK — 3 jobs parsed                  |
| `bash scripts/walking-skeleton-smoke.sh; echo $?`                              | `0`                                 |
| `01-WALKING-SKELETON-PROOF.md` exists + maps SC1..SC5 + lists all 8 REQ-IDs    | OK                                  |
| `grep -c "acme-milhas\|voa-rede" apps/api/prisma/seed-data.ts`                  | 2                                   |

## Commits

| # | Hash      | Type | Message                                                                  |
| - | --------- | ---- | ------------------------------------------------------------------------ |
| 1 | `8fa42bf` | feat | feat(01-05): idempotent Prisma seeds (2 tenants + 2 admins)              |
| 2 | `66bb9a9` | ci   | ci(01-05): 3 parallel GitHub Actions jobs (lint+type, api-test w/ Postgres, web-test) |
| 3 | `3d76a5d` | test | test(01-05): walking-skeleton smoke + PROOF.md                            |

(Final docs/STATE/ROADMAP commit lands on top of these.)

## Self-Check: PASSED

- `apps/api/prisma/seed.ts` + `seed-data.ts` exist; ran twice with stable counts ✓
- `.github/workflows/ci.yml` exists; YAML parses; 3 jobs declared ✓
- `scripts/walking-skeleton-smoke.sh` exists (chmod +x); exits 0 end-to-end ✓
- `01-WALKING-SKELETON-PROOF.md` exists; references all 5 SCs + all 8 REQ-IDs ✓
- All 3 commits (`8fa42bf`, `66bb9a9`, `3d76a5d`) present in `git log` ✓
- No stubs / fake-data introduced (seeds are real DEV-only data, deliberately scoped to `.test` TLD) ✓
- No hardcoded secrets in source (CI workflow uses min-32-byte test placeholders; PII key is base64 of `hello-` repeated to 32 bytes) ✓

## Phase 1 — Done

Walking skeleton ships. Every success criterion is provable from a clean clone:

```bash
cp .env.example .env  # then fill in JWT secrets + PII key
pnpm install
bash scripts/walking-skeleton-smoke.sh
```

Phase 2 (Clientes + Onboarding) builds on this spine without renegotiating Phase 1's contracts.
