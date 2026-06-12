---
phase: 01-foundation-auth-slice
artifact: walking-skeleton-proof
recorded: 2026-06-12T04:20:16Z
git_sha_at_run: 66bb9a901e0fbbce7201d0fd55e379f4cc539aaa
smoke_exit_code: 0
audit_logs_after_run: 2
result: PHASE_1_COMPLETE
---

# Phase 1 — Walking Skeleton Proof

> Contractual evidence that Phase 1 is done. The proof is the green smoke run
> below — every Phase 1 success criterion is exercised programmatically and the
> script exits 0 only when all of them pass.

## Run Metadata

| Field          | Value                                                |
| -------------- | ---------------------------------------------------- |
| Timestamp (UTC)| `2026-06-12T04:20:16Z`                               |
| Git SHA        | `66bb9a9` (HEAD at run time — final docs commit lands on top) |
| Host           | `Darwin AirM4deDavisson.local 25.5.0 arm64` (macOS, Apple Silicon) |
| Node           | `v25.9.0`                                             |
| pnpm           | `10.3.0`                                              |
| Docker         | `29.1.2`                                              |
| Postgres       | `postgres:16-alpine` (port-remap `5433:5432`)         |
| API runtime    | Fastify 4 + Prisma 5, booted via `tsx src/server.ts`  |
| Smoke script   | `scripts/walking-skeleton-smoke.sh`                   |
| Exit code      | `0`                                                   |

## Smoke Output (final summary)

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

ALL PHASE 1 SUCCESS CRITERIA MET ✓
```

## Key Curl Assertions (excerpted)

```text
POST /api/v1/auth/login (admin@acme-milhas.test / changeme)
  → access_token length: 281 chars
  → JWT payload.tenant_id matches Tenant.id for acme-milhas ✓

GET /api/v1/clientes?page=1&pageSize=20  (Bearer acme-access-token)
  → 200, envelope { success: true, data: { items: [], page, pageSize, total: 0 } } ✓

POST /api/v1/auth/login (admin@voa-rede.test / changeme)
  → 200 envelope, second tenant identity surface OK ✓

psql: SELECT COUNT(*) FROM audit_logs WHERE action='login_success'  →  2  ✓
```

## Phase 1 Success Criteria → Evidence Mapping

| # | Phase 1 Success Criterion (from `01-SKELETON.md` "Proof of Done") | Evidence in this run | Smoke step |
|---|---|---|---|
| **SC1** | Gestor consegue fazer login com email/senha e recebe JWT vinculado ao `tenant_id` | `curl POST /auth/login` → 200 envelope + `access_token` (281 chars) + JWT payload `tenant_id` equals Tenant.id for `acme-milhas` | Step 5 |
| **SC2** | Após login, gestor acessa `/clientes` e vê lista (vazia) renderizada com Huashu Design responsivo | API half: `curl GET /clientes` → 200 `{items:[], total:0}`. UI half: 9/9 component tests in `apps/web/src/__tests__/` (plan 01-04 green build), `<EmptyState>` from Huashu UI primitives | Step 6 (API) + 01-04 component tests (UI) |
| **SC3** | Qualquer requisição autenticada que tente acessar dados de outro tenant retorna 403 + grava em `audit_logs` | `cross-tenant-block.test.ts` (2/2) — Tenant A loading Tenant B user via `/api/v1/_test/user-by-id-bypass/:id` → 403 + audit row with `action='cross_tenant_block'`, attacker tenant_id, victim entity_id | Step 11 |
| **SC4** | CPF/passaporte/data_nascimento mascarados em logs (ex. `***.***.***-XX`) **e** criptografados at-rest | `log-redaction.test.ts` (5/5) proves `cpf → ***.***.***-XX`, `passaporte_numero → [Redacted]`, `data_nascimento → [Redacted]`, nested `password`/`token` redacted, end-to-end login stream contains no plaintext password. `encryption.test.ts` (3/3) proves pgcrypto round-trip + raw bytea unreadable as plaintext + maskCpf format. | Steps 12, 13 |
| **SC5** | Toda tabela tem `tenant_id`, UUID PK, `created_at/by`, `updated_at/by`, `deleted_at/by` e `TIMESTAMPTZ` | Direct `information_schema.columns` query verifies for `tenants`, `users`, `audit_logs`, `refresh_tokens`: required cols present + `created_at` is `timestamp with time zone`. (Note: `audit_logs` correctly omits `updated_at`/`deleted_at` per D-16 append-only design.) | Step 9 |

All 5 success criteria pass. Plan-checker F-4 explicitly sanctions reusing the
existing integration tests (plan 01-03's 21-test suite) as smoke evidence
rather than reimplementing the attacks in shell — the SC3/SC4 steps follow
that sanction directly.

## Integration Test Suite (sourced as smoke evidence)

```text
Test Files  6 passed (6)
Tests       21 passed (21)
Duration    ~1.7s per re-run
```

| File                              | Tests | Proof contribution                                                            |
| --------------------------------- | ----- | ----------------------------------------------------------------------------- |
| `auth-login.test.ts`              | 5     | Re-asserts SC1 (login 200+JWT(tenant_id)+cookie+audit; 401 paths; 429 rate-limit) |
| `auth-refresh.test.ts`            | 3     | Refresh rotation; rotated re-use → 401; expired → 401                          |
| `cross-tenant-block.test.ts`      | 2     | **SC3** — 403 + audit row on cross-tenant load                                |
| `log-redaction.test.ts`           | 5     | **SC4a** — PII masked in pino stream                                          |
| `encryption.test.ts`              | 3     | **SC4b** — pgcrypto round-trip + raw bytea unreadable                          |
| `clientes-placeholder.test.ts`    | 3     | Re-asserts SC2 (200 empty envelope; 401 unauth; 400 validation)                |

Re-run as smoke steps 11–13 — all green.

## Requirements Coverage (Phase 1)

All 8 REQ-IDs assigned to Phase 1 have at least one passing test or smoke step:

| REQ-ID  | Description                                       | Proven by                                  |
| ------- | ------------------------------------------------- | ------------------------------------------ |
| CORE-01 | Auth + JWT per tenant                             | Smoke step 5; `auth-login.test.ts`         |
| CORE-02 | Tenant middleware + cross-tenant block            | Smoke step 11; `cross-tenant-block.test.ts`|
| CORE-03 | Schema + audit + soft-delete + TIMESTAMPTZ        | Smoke step 9 (schema introspection)        |
| UX-01   | Huashu Design tokens + primitives                 | `packages/ui/src/__tests__/` (plan 01-02)  |
| UX-02   | `/login` + `/clientes` rendered with design system| `apps/web/src/__tests__/` (plan 01-04, 9/9)|
| SEC-01  | argon2id + JWT secrets validated at boot          | `auth-login.test.ts` (happy path uses real hashing) |
| SEC-02  | PII masked in logs + encrypted at-rest            | Smoke steps 12, 13                         |
| SEC-05  | `audit_logs` writes on login/logout/refresh/cross-tenant | Smoke step 8 (2 rows after run); `cross-tenant-block.test.ts` |

## Known Limitations (intentionally deferred per CONTEXT.md)

- Seeded password is the literal string `changeme` and emails use `.test` TLD —
  **DEV/TEST only**. Production tenants must rotate via admin tooling (TBD) before
  go-live.
- No 2FA, no OAuth, no password-reset email — deferred (CONTEXT `<deferred>`).
- CI workflow file is committed and YAML-validated locally; first push to GitHub
  is required for the actual run to turn green (or red) — that is an environment
  step, not a Phase 1 deliverable.
- `psql` is not assumed on PATH; the smoke script invokes psql exclusively via
  `docker compose exec -T db psql ...` to keep host requirements minimal
  (docker + jq + curl + pnpm).
- The UI half of SC2 is proved by the 9/9 component tests + the `<EmptyState>`
  composition; a headless browser visual screenshot was not added to the smoke
  (deferred — manual verification path documented in 01-04-SUMMARY.md).

## How to Re-run

```bash
bash scripts/walking-skeleton-smoke.sh
```

Pre-requisites: Docker daemon up, `.env` present at repo root, `jq`/`curl`/`pnpm`
on PATH, repo dependencies installed (`pnpm install`).

---

*Phase 1 walking skeleton is complete. Subsequent phases build on this spine.*
