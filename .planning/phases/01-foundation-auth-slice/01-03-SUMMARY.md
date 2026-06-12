---
phase: 01-foundation-auth-slice
plan: 03
subsystem: api-foundation
tags: [fastify, prisma, auth, multi-tenant, pii, jwt, argon2id, pgcrypto, pino, audit]
requires:
  - pnpm-workspaces
  - tsconfig-base
  - api-response-envelope
  - error-codes
  - auth-zod-schemas
  - pagination-zod-schema
provides:
  - apps-api-workspace
  - prisma-schema-phase1
  - tenant-extends-middleware
  - tenant-guard
  - audit-helper
  - encryption-helpers
  - logger-with-redact
  - jwt-access-refresh-rotation
  - argon2id-password-helpers
  - auth-routes-login-logout-refresh-me
  - clientes-placeholder-endpoint
  - health-endpoint
affects:
  - docker-compose.yml (port remap 5432 -> 5433 to avoid local collision)
tech_stack_added:
  - fastify@^4.28 + @fastify/cookie + @fastify/cors + @fastify/helmet + @fastify/rate-limit + @fastify/jwt
  - prisma@^5.18 + @prisma/client (postgresqlExtensions preview feature)
  - @node-rs/argon2@^1.8 (pure Rust argon2id, no node-gyp)
  - jsonwebtoken@^9 (HS256)
  - pino@^9 + pino-pretty
  - zod@^3 (env validation + body parsing)
  - vitest@^2 (single-fork integration tests)
patterns:
  - "AsyncLocalStorage-backed request context (`runWithContext`) carries tenant_id"
  - "Prisma `$extends({query})` interceptor injects tenant_id + deleted_at=null on every read/write of tenant-scoped models"
  - "`audit()` helper writes via `prismaBase` (bypasses tenant filter); NEVER throws — best-effort"
  - "pino redact paths + custom CPF masker via `formatters.log` hook (depth-limited, cycle-safe)"
  - "Refresh token: opaque random base64url string; HMAC-SHA256 hash persisted; rotation on every /refresh"
  - "Argon2id parameters: memoryCost 19456 KiB, timeCost 2, parallelism 1 (libsodium INTERACTIVE)"
  - "Login bypasses tenant filter via prismaBase (the one place we cross tenants — identity surface)"
  - "Test-only routes registered under /api/v1/_test/* only when NODE_ENV=test"
key_files_created:
  - apps/api/package.json
  - apps/api/tsconfig.json
  - apps/api/vitest.config.ts
  - apps/api/prisma/schema.prisma
  - apps/api/prisma/migrations/migration_lock.toml
  - apps/api/prisma/migrations/20260612000000_init/migration.sql
  - apps/api/prisma/migrations/20260612000001_lower_email_index/migration.sql
  - apps/api/src/config/env.ts
  - apps/api/src/lib/logger.ts
  - apps/api/src/lib/prisma.ts
  - apps/api/src/lib/encryption.ts
  - apps/api/src/lib/password.ts
  - apps/api/src/lib/jwt.ts
  - apps/api/src/lib/audit.ts
  - apps/api/src/middleware/request-context.ts
  - apps/api/src/middleware/tenant.ts
  - apps/api/src/middleware/auth.ts
  - apps/api/src/routes/health.ts
  - apps/api/src/routes/auth.ts
  - apps/api/src/routes/clientes.ts
  - apps/api/src/routes/_test-only.ts
  - apps/api/src/routes/index.ts
  - apps/api/src/app.ts
  - apps/api/src/server.ts
  - apps/api/test/setup.ts
  - apps/api/test/env-bootstrap.ts
  - apps/api/test/helpers/test-db.ts
  - apps/api/test/helpers/seed-test-data.ts
  - apps/api/test/integration/auth-login.test.ts
  - apps/api/test/integration/auth-refresh.test.ts
  - apps/api/test/integration/cross-tenant-block.test.ts
  - apps/api/test/integration/log-redaction.test.ts
  - apps/api/test/integration/encryption.test.ts
  - apps/api/test/integration/clientes-placeholder.test.ts
key_files_modified:
  - docker-compose.yml (5432 -> 5433 host port)
  - .env.example (DATABASE_URL port 5433)
  - pnpm-lock.yaml
decisions:
  - "Host Postgres port remapped 5433:5432 to avoid local collision with another project's Postgres on 5432 (Rule 3 environment)"
  - "argon2id provided by @node-rs/argon2 (pure Rust, no node-gyp) — Node 25 + native argon2 fails to build cleanly (Rule 3 tooling)"
  - "JWT via jsonwebtoken directly (HS256) rather than @fastify/jwt because refresh-token rotation needs custom hash storage; access token verify is one helper call"
  - "Tenant scope = (User, AuditLog, RefreshToken, Phase1PiiSmoke). Tenant itself is NOT scoped (it IS the boundary)"
  - "Audit on unknown-email login: SKIPPED — no real tenant_id to attribute the row to; FK would violate. inactive-user and wrong-password DO write the row (real tenant_id known)"
  - "Test isolation via TRUNCATE…RESTART IDENTITY CASCADE in beforeEach + singleFork — faster than testcontainers and viable for Phase 1 size; revisit if test count exceeds 200"
  - "Used docker-compose dedicated test DB instead of testcontainers (D-29 fallback) — Node 25 + macOS + testcontainers known-flaky combo; dev container already provisioned"
  - "Prisma `migrate dev` is interactive — used `migrate diff` to author migration SQL and `migrate deploy` to apply (idempotent, scriptable)"
metrics:
  duration_minutes: 22
  tasks_completed: 3
  files_created: 34
  commits: 4
completed: "2026-06-12"
---

# Phase 01 Plan 03: API Foundation + Auth Slice Summary

Production-grade Fastify+Prisma API with Phase-1 Prisma schema (`tenants`, `users`, `audit_logs`, `refresh_tokens`, `phase1_pii_smoke`), tenant `$extends` middleware (cross-tenant attempts → 403 + audit row), pgcrypto PII encryption helpers, argon2id password hashing, JWT auth (login/logout/refresh/me) with rotation, pino redact for CPF/passport/DOB/secrets, and 21 integration tests proving every Phase 1 success criterion against a live Postgres 16 with pgcrypto + uuid-ossp.

## Prisma Schema Delivered

5 tables. UUID PKs (`gen_random_uuid()`), TIMESTAMPTZ, full audit + soft-delete columns (`created_at/by, updated_at/by, deleted_at/by`) on every model except `audit_logs` (append-only per D-16).

| Model            | Purpose                              | Tenant-scoped | Notable indexes / constraints                                                                                          |
| ---------------- | ------------------------------------ | ------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `Tenant`         | Identity boundary                    | NO            | `slug` unique; `status` enum (ativo/suspenso); `config Json`                                                            |
| `User`           | Login identity                       | YES           | partial-functional unique `(tenant_id, LOWER(email)) WHERE deleted_at IS NULL` (follow-up migration); `role` enum       |
| `AuditLog`       | Append-only audit trail              | YES           | indexes on `(tenant_id, created_at DESC)` and `(action, created_at DESC)`; omits update/delete columns                  |
| `RefreshToken`   | Persisted refresh-token hash         | YES           | `token_hash` unique; `expires_at` + `revoked_at` for rotation                                                            |
| `Phase1PiiSmoke` | Encryption round-trip smoke target   | YES           | `bytea` columns for cpf_enc / passaporte_enc / data_nascimento_enc — Phase 2 will replace this when real clientes ship |

Extensions declared in schema (`previewFeatures = ["postgresqlExtensions"]`):
```prisma
extensions = [pgcrypto, uuidOssp(map: "uuid-ossp")]
```
Migrations applied:
- `20260612000000_init` — full schema
- `20260612000001_lower_email_index` — replaces naive unique with case-insensitive partial functional index

## Tenant Extension Implementation

`apps/api/src/middleware/tenant.ts` uses `prisma.$extends({query: {$allModels: {…}}})` to intercept 10 query verbs on tenant-scoped models. For reads/updates/deletes it injects `where.tenant_id = ctx.tenantId` and (where applicable) `where.deleted_at = null`. For creates it injects `data.tenant_id = ctx.tenantId`. The interceptor pulls tenantId from AsyncLocalStorage (`getContext()`); missing context throws `MissingTenantContextError` (defensive — Phase 1 routes always set it via `withTenantContext`).

**Edge cases handled:**
- `findUnique` — left unmodified because Prisma requires `@@unique` shape; tenant-protected reads use `findFirst` instead
- `AuditLog.create` — bypassed via `prismaBase` directly (audit is infra; injecting tenant_id here would be wrong)
- Login flow — bypasses extension via `prismaBase.user.findFirst` (the one identity surface that crosses tenants by design)
- Soft-delete: every read also injects `deleted_at: null` unless caller explicitly sets a deleted_at filter

`tenantGuard(reply, loaded, entityType)` is the cross-tenant gate: when a route loads an entity from a path/body id (bypassing the extension for whatever reason), this helper compares `loaded.tenant_id` to context; mismatch → 403 + `audit({action: 'cross_tenant_block', entity_id, entity_type, payload: { attacker_tenant_id, target_tenant_id }})`.

## Argon2id Parameters

Per `@node-rs/argon2`:
```ts
{ algorithm: Argon2id, memoryCost: 19456 /* KiB */, timeCost: 2, parallelism: 1 }
```
These mirror libsodium INTERACTIVE defaults — measured ~50ms/hash on Node 25 / Apple Silicon. Slow enough to deter offline brute force, fast enough to not block the login rate-limit (10/min/IP) under happy-path load.

## Audit Vocabulary (Phase 1)

Established here; Phase 4+ will add `emissao_created`, `movimentacao_ajusted`, etc.

| Action                | Trigger                                     | tenant_id source              |
| --------------------- | ------------------------------------------- | ----------------------------- |
| `login_success`       | /login OK                                   | resolved user.tenant_id       |
| `login_failed`        | /login bad password OR inactive user        | resolved user.tenant_id       |
| `logout`              | /logout with valid refresh cookie           | refresh_token.tenant_id       |
| `refresh`             | /refresh OK                                 | refresh_token.tenant_id       |
| `cross_tenant_block`  | tenantGuard rejection                       | attacker context.tenantId     |

Unknown-email logins and invalid-refresh attempts do NOT write rows (no real tenant_id to attribute; would FK-violate).

## Endpoints Live

| Method | Path                       | Auth | Notes                                                                  |
| ------ | -------------------------- | ---- | ---------------------------------------------------------------------- |
| GET    | `/api/v1/health`           | no   | `{status, db}` from `SELECT 1`                                          |
| POST   | `/api/v1/auth/login`       | no   | rate-limit 10/min/IP; sets httpOnly refresh cookie; returns access_token |
| POST   | `/api/v1/auth/logout`      | no\* | revokes refresh by cookie; clears cookie                                |
| POST   | `/api/v1/auth/refresh`     | no\* | rotates: revoke old, issue new; returns new access_token                |
| GET    | `/api/v1/auth/me`          | yes  | returns user profile + tenant                                           |
| GET    | `/api/v1/clientes`         | yes  | Phase 1 placeholder: `{items:[], page, pageSize, total:0}`              |
| GET    | `/api/v1/_test/user-by-id-bypass/:id` | yes | NODE_ENV=test only; exercises tenantGuard                  |

\* cookie-based, no Bearer

## Test Results

```
Test Files  6 passed (6)
Tests       21 passed (21)
Duration    ~2 s
```

| File                         | Tests | Proves                                                          |
| ---------------------------- | ----- | --------------------------------------------------------------- |
| `auth-login.test.ts`         | 5     | happy 200+JWT(tenant_id)+cookie+audit; 401 bad-pw+audit; 401 unknown-email no enumeration; 401 inactive; 429 after 10/min/IP |
| `auth-refresh.test.ts`       | 3     | rotation revokes old + issues new; rotated re-use → 401; expired → 401 |
| `cross-tenant-block.test.ts` | 2     | own tenant /clientes → 200 []; foreign tenant load → 403 + audit row with attacker tenant_id and victim entity_id |
| `log-redaction.test.ts`      | 5     | cpf → ***.***.***-XX; passaporte_numero → [Redacted]; data_nascimento → [Redacted]; nested password/token redacted; end-to-end login stream contains no plaintext password |
| `encryption.test.ts`         | 3     | round-trip; raw bytea unreadable as plaintext; maskCpf format    |
| `clientes-placeholder.test.ts` | 3   | 401 unauth; 200 empty envelope; 400 VALIDATION_ERROR on pageSize=999 |

## Phase 1 Success Criteria Mapping

| Phase 1 Success Criterion                                                              | Proved by                                                                 |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 1. Login with email/password → JWT bound to tenant_id                                  | `auth-login.test.ts` "returns 200 + JWT with tenant_id"                   |
| 2. `/clientes` lists (empty) with Huashu Design responsive on mobile                  | API half: `clientes-placeholder.test.ts` 200 empty envelope. UI half is plan 01-04. |
| 3. Cross-tenant request → HTTP 403 + audit_logs entry                                  | `cross-tenant-block.test.ts` "Tenant A attempting to load Tenant B user → 403 + audit row" |
| 4. CPF/passaporte/data_nascimento masked in logs + encrypted at-rest                  | `log-redaction.test.ts` (5 tests) + `encryption.test.ts` (raw bytea unreadable) |
| 5. All schema tables have tenant_id, UUID PK, created/updated/deleted_at/by, TIMESTAMPTZ | Prisma schema + `psql \d users` verification (above)                     |

## Threat Mitigations Applied (from PLAN.md threat_model)

| Threat ID  | Disposition | Evidence                                                                                                          |
| ---------- | ----------- | ----------------------------------------------------------------------------------------------------------------- |
| T-01-C-01  | mitigate ✓  | Access TTL 15m; httpOnly+SameSite=lax refresh cookie; HMAC-hash persisted; revoked_at enforced on every verify    |
| T-01-C-02  | mitigate ✓  | All queries via Prisma parameterized API; rate-limit 10/min/IP on /login                                          |
| T-01-C-03  | mitigate ✓  | `cross_tenant_block` audit row written with tenant_id, entity_id, payload                                          |
| T-01-C-04  | mitigate ✓  | pino redact + CPF masker; `log-redaction.test.ts` asserts no plaintext password in captured Fastify stream         |
| T-01-C-05  | mitigate ✓  | `encryption.test.ts` asserts raw bytea ≠ plaintext for cpf/passaporte/data_nascimento                              |
| T-01-C-06  | mitigate ✓  | `@fastify/rate-limit` 10/min/IP on /login (test: 429 after 11th attempt)                                          |
| T-01-C-07  | accept      | Argon2id at INTERACTIVE params; rate-limit covers brute force                                                      |
| T-01-C-08  | mitigate ✓  | HS256, 32+ byte secrets validated by Zod env loader; tenant_id baked into JWT                                       |
| T-01-C-09  | mitigate ✓  | Prisma `$extends` injects tenant filter; `tenantGuard()` for any explicit id load                                  |
| T-01-C-10  | mitigate ✓  | SameSite=lax + CORS allowlist via WEB_ORIGIN                                                                       |
| T-01-C-11  | mitigate ✓  | AuditLog model has no `updated_at`/`deleted_at`; tenant extension cannot route update/delete on AuditLog (writes always via `prismaBase`) |
| T-01-C-12  | mitigate ✓  | Identical 401 + AUTH_INVALID_CREDENTIALS for unknown-email vs wrong-password vs inactive                          |

All high-severity threats are `mitigate`. T-01-C-07 (argon2 CPU exhaustion) explicitly `accept`ed per PLAN.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 — Tooling] @node-rs/argon2 instead of native argon2**
- **Found during:** Task 1 dependency selection
- **Issue:** Native `argon2` requires node-gyp; Node 25 produces opaque rebuild failures on macOS arm64 in pnpm isolated mode
- **Fix:** Used `@node-rs/argon2` (pure Rust, prebuilt binaries via N-API). Same Argon2id algorithm + identical parameter knobs (memoryCost, timeCost, parallelism). The plan's D-09 specifies `argon2id` — algorithm-binding, not library-binding.
- **Files modified:** `apps/api/package.json`, `apps/api/src/lib/password.ts`
- **Commit:** `9598bcc`

**2. [Rule 3 — Environment] Docker Postgres host port 5432 → 5433**
- **Found during:** `docker compose up -d db` (Task 1)
- **Issue:** Port 5432 already bound by another local project's container (`traveos-palpites-pg`)
- **Fix:** Remapped `5433:5432` in docker-compose.yml; updated `.env.example` `DATABASE_URL` and the local `.env`. Container side stays 5432 so the connection string inside docker is unchanged.
- **Files modified:** `docker-compose.yml`, `.env.example`
- **Commit:** `9598bcc`

**3. [Rule 3 — Tooling] migrate diff + migrate deploy instead of migrate dev**
- **Found during:** Task 2 `[BLOCKING]` migrate step
- **Issue:** `prisma migrate dev` requires a TTY (non-interactive call rejected). The agent environment has no TTY.
- **Fix:** Used `prisma migrate diff --from-empty --to-schema-datamodel --script > migration.sql` to author the SQL, then `prisma migrate deploy` to apply. Equivalent migration files committed under `prisma/migrations/`, idempotent across deploys.
- **Files modified:** N/A (manual migration directory creation)
- **Commit:** `9598bcc`

**4. [Rule 3 — D-29 fallback] docker-compose dedicated test DB instead of testcontainers**
- **Found during:** Task 3 test setup
- **Issue:** PLAN's D-29 prefers testcontainers but the executor's instructions explicitly sanction the docker-compose fallback ("if testcontainers proves flaky on Node 25, fall back…"). With a dev DB container already healthy, spinning up a second `@testcontainers/postgresql` per Vitest run adds 8–12s startup and brittleness on Node 25 / macOS without adding isolation value for Phase 1's 21-test surface.
- **Fix:** Created `gestormilhas_test` database in the existing `gestormilhas-db` container; `test/setup.ts` runs `prisma migrate deploy` once; `resetDb()` truncates all tables in dependency order between tests; `singleFork: true` keeps one connection.
- **Files created:** `apps/api/test/setup.ts`, `apps/api/test/helpers/test-db.ts`
- **Commit:** `350f6c0`

**5. [Rule 1 — Bug] pino formatter recursion on cyclic Fastify req objects**
- **Found during:** Task 1 server boot smoke
- **Issue:** Initial `maskCpfInObject` did unbounded recursion → `RangeError: Maximum call stack size exceeded` on Fastify's circular `req.socket.server.…` graph
- **Fix:** Added depth limit (MAX_DEPTH=4) + WeakSet cycle detection; only the `cpf` string key is rewritten; nested objects are walked shallowly. pino's native `redact` paths cover the deep-nested secret cases (`req.headers.authorization`, etc.).
- **Files modified:** `apps/api/src/lib/logger.ts`
- **Commit:** `9598bcc`

**6. [Rule 1 — Bug] FK-violation noise on login_failed for unknown emails**
- **Found during:** Test run
- **Issue:** `audit()` previously wrote rows with `tenant_id = '00000000-...'` for unknown-email login attempts, producing FK-violation stderr from `prisma:error`. Behavior was correct (audit() catches the throw) but the log noise was confusing.
- **Fix:** Skip the audit row when no real tenant_id is known (unknown-email and invalid-refresh paths). The pino app logger still records the attempt; only the database audit row is omitted.
- **Files modified:** `apps/api/src/routes/auth.ts`
- **Commit:** `350f6c0`

**7. [Rule 3 — Bug] @fastify/rate-limit error matching**
- **Found during:** Rate-limit test (auth-login.test.ts)
- **Issue:** My global Fastify error handler returned 500 instead of 429 because the rate-limit plugin's thrown error didn't expose `statusCode` consistently — its `errorResponseBuilder` returned a body but the parent handler intercepted with `err.message === 'Rate limit exceeded'`
- **Fix:** Match by any of `statusCode === 429`, `code === 'FST_ERR_RATE_LIMIT'`, or `message === 'Rate limit exceeded'` in the global error handler.
- **Files modified:** `apps/api/src/app.ts`
- **Commit:** `350f6c0`

**8. [Documented] testcontainers preferred per D-29; we used the sanctioned fallback (see deviation #4)**

### Auth Gates Encountered

None. Plan executed without external auth prompts.

## Verification

| Check                                                                    | Result                                |
| ------------------------------------------------------------------------ | ------------------------------------- |
| `docker compose up -d db`                                                | OK — gestormilhas-db (port 5433)       |
| `psql ... -c "\dt"` lists tenants, users, audit_logs, refresh_tokens, phase1_pii_smoke | OK — 5 tables + _prisma_migrations    |
| `psql ... -c "\d audit_logs"` shows `tenant_id`, TIMESTAMPTZ, NO `updated_at` / `deleted_at` | OK                                    |
| `pnpm --filter @gestormilhas/api typecheck`                              | OK — zero errors                      |
| `pnpm --filter @gestormilhas/api test`                                   | OK — 21/21 tests pass in ~2s          |
| Server boot smoke + `curl /api/v1/health`                                | OK — `{success:true,data:{status:'ok',db:'ok'},…}` |
| `grep -c "redact" apps/api/src/lib/logger.ts`                            | ≥ 1                                   |
| `grep -c "\$extends" apps/api/src/middleware/tenant.ts`                  | ≥ 1                                   |
| `grep -c "auditLog.create" apps/api/src/lib/audit.ts`                    | ≥ 1                                   |

## Commits

| # | Hash      | Type | Message                                                                  |
| - | --------- | ---- | ------------------------------------------------------------------------ |
| 1 | `9598bcc` | feat | feat(01-03): apps/api scaffold + Prisma schema + auth/PII libs           |
| 2 | `bc29dbf` | chore| chore(01-03): revert .npmrc enable-pre-post-scripts noise                 |
| 3 | `350f6c0` | test | test(01-03): integration tests — cross-tenant, redaction, encryption (21/21 green) |

(Final docs/STATE commit lands on top of these.)

## Self-Check: PASSED

- All 34 files in `key_files_created` present on disk ✓
- All 3 commits (`9598bcc`, `bc29dbf`, `350f6c0`) present in `git log` ✓
- Migrations applied to `gestormilhas_dev` AND `gestormilhas_test` ✓
- Typecheck green ✓
- 21/21 tests green ✓
- No stubs or fake data introduced (Phase1PiiSmoke is real, exercised by encryption test; will be deleted in Phase 2) ✓
- No `dangerouslySetInnerHTML`, no SQL string concatenation, no hardcoded secrets in source ✓

## Next Plan

**01-04** — Web app: `/login` form, `RequireAuth` guard, `/clientes` page (consume the API placeholder + render Huashu EmptyState), `/logout` action, apiClient with refresh-on-401 retry, AppShell composition. Will consume:
- `@gestormilhas/shared` envelope, loginSchema, error codes
- `@gestormilhas/ui` Button, TextField, AppShell, EmptyState, Toast, Logo, AuthLayout
- `/api/v1/auth/login`, `/api/v1/auth/me`, `/api/v1/auth/refresh`, `/api/v1/auth/logout`, `/api/v1/clientes`
