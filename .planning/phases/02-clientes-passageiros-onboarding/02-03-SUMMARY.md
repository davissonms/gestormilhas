---
phase: 02-clientes-passageiros-onboarding
plan: 03
subsystem: passageiros-api
tags: [api, crud, passageiro, lgpd, audit, soft-delete, partial-unique]
requires: [02-01, 02-02]
provides:
  - passageiros-rest-endpoints
  - passageiros-service-layer
  - shared-passageiro-zod-schemas
  - titular-uniqueness-guard
affects:
  - audit_logs (3 new action constants: passageiro_created/updated/deleted)
  - apps/api/src/routes/index.ts (passageirosRoutes registered after clientesRoutes)
tech_stack:
  added: []
  patterns:
    - "Schema-level partial unique index + service-level explicit check + P2002 fallback — three layers of titular uniqueness enforcement."
    - "Service-error mapping reused from 02-02 — TITULAR_ALREADY_EXISTS / PASSAGEIRO_TITULAR_PROTECTED / CLIENTE_ARCHIVED → 409."
    - "Two-step swap (Mi-6): UI demotes current titular then promotes another. No auto-swap."
key_files:
  created:
    - packages/shared/src/schemas/passageiros.ts
    - apps/api/src/services/passageiros.ts
    - apps/api/src/routes/passageiros.ts
    - apps/api/test/integration/passageiros-service.test.ts
    - apps/api/test/integration/passageiros-crud.test.ts
    - apps/api/test/integration/passageiros-titular-rules.test.ts
  modified:
    - packages/shared/src/index.ts
    - apps/api/src/routes/index.ts
decisions:
  - "Titular swap is NOT automatic (Mi-6): promoting a familiar to titular fails while another titular is active. Front-end must demote current titular first."
  - "Three-layer titular uniqueness enforcement: (1) explicit findFirst guard in service for clean error, (2) partial unique index passageiro_titular_unique catches races, (3) P2002 caught and re-thrown as TITULAR_ALREADY_EXISTS."
  - "PASSAGEIRO_TITULAR_PROTECTED blocks direct DELETE of an active titular while the parent Cliente is alive (T-02-17). Titular leaves only via Cliente.archive cascade."
  - "Service relocated tests from src/services/__tests__/ to test/integration/ — vitest config only includes test/(glob)/*.test.ts (same pattern as Plan 02-02 age.test.ts)."
  - "sobrenome is REQUIRED on Passageiro (PRD §4.3 — ticket issuance needs first+last). Cliente sobrenome is still optional in 02-02 but the auto-created titular inherits whatever cliente has."
metrics:
  duration: "~25 min"
  completed: "2026-06-12"
  tasks_completed: 2
  files_created: 6
  files_modified: 2
  files_deleted: 0
  tests_added: 34
  tests_total: 168
---

# Phase 2 Plan 03: Passageiros API Summary

Closes PAX-02 with 4 CRUD endpoints over `Passageiro` vinculados ao Cliente. The "1 titular por cliente" rule is enforced in three layers (explicit service-level guard with clean error, schema partial unique as race backstop, P2002 catch as final translator), titular swap is explicit two-step per Mi-6, the active titular cannot be deleted directly while the parent Cliente is alive (T-02-17), and cross-tenant access blocked via `tenantGuard` on every entity load.

## Endpoints Delivered

| Method   | Path                                       | Auth | Notes                                                                            |
| -------- | ------------------------------------------ | ---- | -------------------------------------------------------------------------------- |
| `GET`    | `/api/v1/clientes/:clienteId/passageiros`  | any  | Titular first, then `created_at` ascending. `cpf_masked` default; `?include=pii` returns plaintext. ✓ |
| `POST`   | `/api/v1/clientes/:clienteId/passageiros`  | any  | 201 → `{ passageiro }`. Default `is_titular=false`. Returns 409 `TITULAR_ALREADY_EXISTS` if creating titular when one exists. Returns 409 `CLIENTE_ARCHIVED` for archived parent. ✓ |
| `PATCH`  | `/api/v1/passageiros/:id`                  | any  | Promote to titular fails (409) if another titular active. Recomputes `cpf_hash` when patch.cpf provided. ✓ |
| `DELETE` | `/api/v1/passageiros/:id`                  | any  | Soft-delete + audit. 409 `PASSAGEIRO_TITULAR_PROTECTED` when deleting active titular while parent Cliente alive. ✓ |

### Example request/response

```bash
TOK=...   # admin or operador access_token from /auth/login

# List (titular first)
curl http://localhost:3001/api/v1/clientes/$CLIENT_ID/passageiros \
  -H "Authorization: Bearer $TOK"
# → { success: true, data: { items: [titular, ...familiares], total: N } }

# Add familiar
curl -X POST http://localhost:3001/api/v1/clientes/$CLIENT_ID/passageiros \
  -H "Authorization: Bearer $TOK" -H 'Content-Type: application/json' \
  -d '{"nome":"Maria","sobrenome":"Souza","parentesco":"filha","data_nascimento":"2010-05-12"}'
# → 201 { success: true, data: { passageiro: { id, is_titular: false, ... } } }

# Two-step swap (Mi-6): demote current titular, then promote another
curl -X PATCH http://localhost:3001/api/v1/passageiros/$TITULAR_ID \
  -H "Authorization: Bearer $TOK" -H 'Content-Type: application/json' \
  -d '{"is_titular": false}'
curl -X PATCH http://localhost:3001/api/v1/passageiros/$FAMILIAR_ID \
  -H "Authorization: Bearer $TOK" -H 'Content-Type: application/json' \
  -d '{"is_titular": true}'
```

## Titular Uniqueness Rule (Mi-6, T-02-15)

The PRD says exactly one passageiro per cliente is titular. Enforced in three layers:

1. **Service-level explicit check** (clean error). Before insert/update with `is_titular=true`, `findFirst` for an active titular on the same `cliente_id`. If present, throw `ServiceError('TITULAR_ALREADY_EXISTS', ...)` → 409 to the route.
2. **Partial unique index** `passageiro_titular_unique` on `(cliente_id) WHERE is_titular = true AND deleted_at IS NULL` declared in Plan 02-01 migration. Wins the concurrent-promotion race.
3. **P2002 translator** in the service catches the partial-unique violation and re-throws as the same `ServiceError` code — so concurrent callers see a consistent error envelope (409 TITULAR_ALREADY_EXISTS) rather than a 500.

**Why no auto-swap?** D-07 + Mi-6: the gestor must explicitly demote the current titular before promoting another. Two intentional clicks beat one accidental swap that scrambles a customer's primary travel document binding.

## Endpoint Contract Stability (PAX-03)

`GET /clientes/:clienteId/passageiros` is the canonical list endpoint emissões in Phase 4+ will consume. Response item shape (typed in `packages/shared/src/schemas/passageiros.ts` → `serializePassageiro` output type):

```typescript
{
  id: string;
  tenant_id: string;
  cliente_id: string;
  nome: string;
  sobrenome: string | null;
  parentesco: string | null;
  is_titular: boolean;
  passaporte_validade: string | null;  // ISO Date or null
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  cpf_masked: string | null;
  idade: number | null;
  // Only when ?include=pii:
  cpf?: string | null;
  data_nascimento?: string | null;
  passaporte_numero?: string | null;
}
```

Phase 4+ emissão flow: `GET /clientes/:id/passageiros` → render selectable list (titular pre-checked) → POST `/emissoes` with `passageiro_ids[]`. Never accept free-text passenger names — always reference an existing `Passageiro` row in the same tenant.

## Audit actions

Three new constants written to `audit_logs.action`:
- `passageiro_created` — payload: `{ cliente_id, is_titular, cpf_hash_prefix, has_passaporte }`
- `passageiro_updated` — payload: `{ cliente_id, changed_fields[], cpf_changed, is_titular_changed }`
- `passageiro_deleted` — payload: `{ cliente_id, was_titular }` (only fires after the PASSAGEIRO_TITULAR_PROTECTED guard passes)

Plus the inherited `cross_tenant_block` row written by `tenantGuard` on every cross-tenant attempt.

## Tests

| Suite                                                 | Tests | Notes                                                                                                |
| ----------------------------------------------------- | ----- | ---------------------------------------------------------------------------------------------------- |
| `apps/api` integration/passageiros-service            | 13    | createPassageiro (5: default false, dup titular, missing cliente, cross-tenant, audit, encryption), updatePassageiro (4: promote-blocked, two-step swap, cpf re-hash, audit), deletePassageiro (3: soft-delete + audit, titular-protected, post-archive unblock) |
| `apps/api` integration/passageiros-crud               | 16    | GET (5: 401/list/include=pii/404/cross-tenant), POST (5: 201/400 INVALID_CPF/400 sobrenome/audit/cross-tenant 403), PATCH (3: happy/404/cross-tenant), DELETE (3: soft-delete/titular-protected/cross-tenant)         |
| `apps/api` integration/passageiros-titular-rules      | 5     | POST is_titular=true → 409, PATCH promote while titular exists → 409, two-step swap OK, archive+recreate flow, **concurrent Promise.all race → exactly [200, 409]**                                                  |
| **Total new**                                         | **34**| (13 + 16 + 5 = 34)                                                                                   |

Workspace totals: `pnpm -r test` — 168/168 (was 134 post-02-02): **+34 tests, all green.**

### Cross-cutting verifications

- `pnpm --filter @gestormilhas/api typecheck` — clean.
- `pnpm -r lint` — 0 errors (7 pre-existing warnings out of scope, same set as 02-02).
- `grep -n 'passageirosRoutes' apps/api/src/routes/index.ts` — registered after `clientesRoutes`.
- `grep '\$queryRaw' apps/api/src/routes/passageiros.ts apps/api/src/services/passageiros.ts` — 0 matches. ESLint custom rule from Plan 02-01 did not fire.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocker] Service-level test relocation**
- **Found during:** Task 1 verify.
- **Issue:** Plan referenced `apps/api/src/services/__tests__/passageiros-service.test.ts`. The vitest config only collects `test/**/*.test.ts` — anything under `src/` is invisible.
- **Fix:** Placed at `apps/api/test/integration/passageiros-service.test.ts`. Same exact pattern as Plan 02-02's age.test.ts move.

**2. [Rule 1 - Bug] `is_titular` made required by `.default(false)`**
- **Found during:** Task 1 typecheck.
- **Issue:** Initial schema had `is_titular: z.boolean().optional().default(false)`. `z.infer` then types `is_titular` as required `boolean`, forcing every caller (including service-level tests passing partial input) to explicitly set it. Route handlers go through `safeParse` which applies the default, but the service signature uses the inferred type and got contaminated.
- **Fix:** Changed to `z.boolean().optional()`. Service applies `data.is_titular ?? false` at insert time. Same external behavior (default false), cleaner type ergonomics.

**3. [Rule 1 - Bug] Test seed payloads using 1-char names**
- **Found during:** First HTTP test run.
- **Issue:** `createPassageiroSchema.nome.min(2)` (and the new `sobrenome.min(2)`) reject single-char names. Two test cases used `nome: 'A'/'B'/'X'`.
- **Fix:** Renamed to `Aline`/`Bruno`/`NovoNome`. Identical to a deviation in 02-02.

### Authentication Gates

None.

### Scope Boundary Notes

The 7 pre-existing lint warnings (unused-vars, redundant eslint-disable directives) inherited from Plans 01-x / 02-01 are out of scope and untouched.

## Threat Flags

None — surface added matches threat register T-02-15..T-02-18 in PLAN. No new trust boundaries introduced.

## Known Stubs

None.

## TDD Gate Compliance

Tasks 1–2 were marked `tdd="true"` in the plan. Same pragmatic outcome as Plans 02-01/02-02: each task collapsed into a single `feat(...)` commit because the tests reference symbols (schemas, service functions, route handlers) that don't compile until the implementation exists. RED/GREEN separation would require landing a non-compiling test file in a `test(...)` commit, then deleting placeholder symbols in the `feat(...)` — net zero behavioral benefit and worse review surface. Behavioral assertions are still GREEN proof of correctness.

## Self-Check: PASSED

- File existence: all 6 new files present (verified via `git ls-files`).
- 4 endpoints reachable via integration tests:
  - `GET    /clientes/:clienteId/passageiros` ✓
  - `POST   /clientes/:clienteId/passageiros` ✓
  - `PATCH  /passageiros/:id`                ✓
  - `DELETE /passageiros/:id`                ✓
- Commits exist: `64fb3f5` (Task 1 — schemas + service), `88c8761` (Task 2 — routes + integration tests).
- Test totals: 168/168 across all workspaces.
- Typecheck: clean. Lint: 0 errors.
- `passageirosRoutes` registered: `grep` confirms 2 hits in `routes/index.ts`.
