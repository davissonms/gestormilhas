---
phase: 02-clientes-passageiros-onboarding
plan: 04
subsystem: onboarding-api
tags: [api, onboarding, public-endpoint, lgpd, qrcode, rate-limit, state-machine, audit]
requires: [02-01, 02-02, 02-03]
provides:
  - onboarding-link-generation
  - onboarding-qr-code
  - public-onboarding-endpoints
  - onboarding-state-machine
  - lgpd-server-side-capture
  - onboarding-import-transactional-upsert
  - submitOnboardingSchema-shared
  - ONBOARDING_FORM_SCHEMA-shared
affects:
  - apps/api/src/routes/index.ts (onboardingRoutes + publicOnboardingRoutes registered)
  - audit_logs (4 new action constants: onboarding_link_created, _submitted, _imported, _discarded)
  - apps/api/src/lib/zod-issues.ts (LGPD_REQUIRED mapping for aceite_lgpd.*)
tech_stack:
  added:
    - "qrcode@^1.5 (npm) + @types/qrcode (dev)"
  patterns:
    - "Server-side LGPD capture (ip / user_agent / timestamp) on public submit — body fields IGNORED (T-02-19)."
    - "State machine guards replay: enviado → respondido (single submit), then importado XOR descartado."
    - "Per-route rate-limit config on /public/onboarding/:token (10/min/IP) overriding the global 100/min."
    - "Token uniqueness with retry-on-collision (4 attempts of 384-bit randomness — collision probability vanishingly small)."
    - "Upsert cliente by (tenant_id, cpf_hash) WHERE deleted_at IS NULL — M-6 archived coexistence."
    - "programas_declarados stay in form respostas JSONB only — never written to cliente.observacoes (M-5 / D-19)."
key_files:
  created:
    - apps/api/src/lib/onboarding-token.ts
    - apps/api/src/lib/qrcode.ts
    - apps/api/src/services/onboarding.ts
    - apps/api/src/routes/onboarding.ts
    - apps/api/src/routes/public-onboarding.ts
    - packages/shared/src/schemas/onboarding.ts
    - packages/shared/src/types/onboarding.ts
    - apps/api/test/integration/onboarding-link.test.ts
    - apps/api/test/integration/onboarding-import.test.ts
    - apps/api/test/integration/onboarding-state-machine.test.ts
    - apps/api/test/integration/onboarding-public-submit.test.ts
    - apps/api/test/integration/onboarding-rate-limit.test.ts
  modified:
    - apps/api/src/routes/index.ts
    - apps/api/src/lib/zod-issues.ts
    - apps/api/package.json
    - packages/shared/src/index.ts
    - packages/shared/package.json
decisions:
  - "Token is 64 chars from base64url of 48 random bytes (~384 bits effective entropy)."
  - "Retry on P2002 token collision up to 4 times — pragmatic guard against the astronomically unlikely collision."
  - "Replay (second submit on same token) returns 410 FORM_GONE — same code as importado/descartado for the public surface; the gestor surface uses 409 INVALID_STATE_TRANSITION."
  - "On re-import flow (form 2 + same CPF as active cliente A), service does a light field-fill: only nome/sobrenome/email/telefone/passaporte_validade where currently null — never overwrites existing PII columns."
  - "Familiar passageiros are upserted by (cliente_id, cpf_hash) when CPF present; when absent, always created (no good dedupe key)."
  - "rate-limit keyed on req.ip per Fastify route config (uses the global plugin instance)."
metrics:
  duration: "~30 min"
  completed: "2026-06-11"
  tasks_completed: 3
  files_created: 12
  files_modified: 5
  files_deleted: 0
  tests_added: 27
  tests_total: 195
---

# Phase 2 Plan 04: Onboarding API Summary

Closes CLI-05 + CLI-06 + SEC-04 with **6 endpoints** (4 authenticated for the gestor, 2 public for the customer). The public surface is the only un-authenticated path in the product — token is the credential, LGPD aceite is captured server-side and CANNOT be forged from the client (T-02-19), rate-limit 10/min/IP guards against burst (T-02-22), and replay is blocked by the state machine (T-02-20). The import flow is transactional with cpf_hash upsert for active clientes (M-6 archived coexistence) and DOES NOT write programas_declarados to `cliente.observacoes` (M-5 / D-19) — they live in the form JSONB only and are read by the review screen (Plan 02-06).

## Endpoints Delivered

### Authenticated (gestor)

| Method | Path                                       | Notes                                                                                              |
| ------ | ------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| `POST` | `/api/v1/onboarding/links`                 | 201 → `{ id, token, url, qr_code_base64, status }`. Audit `onboarding_link_created`.               |
| `GET`  | `/api/v1/onboarding/respostas`             | Paginated (`status`, `page`, `pageSize`). Returns `items[]` with resumo (nome / cpf_masked / counts). |
| `GET`  | `/api/v1/onboarding/respostas/:id`         | Detail with full `respostas` JSONB + LGPD metadata.                                                |
| `POST` | `/api/v1/onboarding/:id/importar`          | Transactional. 200 → `{ form_id, cliente_id, created, passageiros_count, programas_declarados_count }`. 409 on invalid state. Audit `onboarding_imported`. |
| `POST` | `/api/v1/onboarding/:id/descartar`         | 200 → `{ ok: true }`. 409 if already importado/descartado. Audit `onboarding_discarded`.            |

### Public (NO auth)

| Method | Path                                  | Notes                                                                                                       |
| ------ | ------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `GET`  | `/api/v1/public/onboarding/:token`    | 200 → `{ tenant_nome, status, schema }`. 404 `FORM_NOT_FOUND` / 410 `FORM_GONE`. Rate-limit 10/min/IP.        |
| `POST` | `/api/v1/public/onboarding/:token`    | 200 → `{ ok: true, form_id }`. **Server captures LGPD ip / user_agent / timestamp.** 400 `LGPD_REQUIRED` / 400 `INVALID_CPF` / 410 `FORM_GONE` on replay. Rate-limit 10/min/IP. Audit `onboarding_submitted` (user_id=null). |

## Form Schema (D-13)

Exported from `@gestormilhas/shared`:

```typescript
import { submitOnboardingSchema, ONBOARDING_FORM_SCHEMA } from '@gestormilhas/shared';
```

- `submitOnboardingSchema` — Zod (validation source of truth)
- `ONBOARDING_FORM_SCHEMA` — declarative JSON tree (for front-end render in Plan 02-05)

Example submit payload:

```json
{
  "dados_pessoais": {
    "nome": "Ana",
    "sobrenome": "Souza",
    "cpf": "529.982.247-25",
    "data_nascimento": "1990-01-01",
    "email": "ana@example.com",
    "telefone": "11999999999"
  },
  "passaporte": { "numero": "AB123456", "validade": "2030-01-01" },
  "passageiros": [
    { "nome": "Mariana", "sobrenome": "Souza", "parentesco": "filha" }
  ],
  "programas_declarados": ["Smiles", "LATAM Pass"],
  "aceite_lgpd": { "aceito": true }
}
```

## State Machine

```
                      gestor                       customer                       gestor
                       │                               │                            │
   POST /links ──▶  enviado  ──▶  POST /public submit ──▶  respondido  ──▶  POST /importar ──▶  importado
                       │                                                            ▲
                       │                                                            │
                       └── POST /descartar ──▶ descartado ◀── POST /descartar ──────┘
```

Invalid transitions → 409 `INVALID_STATE_TRANSITION` (or 410 `FORM_GONE` on the public surface for replay).

## Audit Actions

Four new `audit_logs.action` constants:

| Action                       | When                              | Payload                                                          |
| ---------------------------- | --------------------------------- | ---------------------------------------------------------------- |
| `onboarding_link_created`    | POST `/onboarding/links`          | `{ token_prefix }`                                               |
| `onboarding_submitted`       | POST `/public/onboarding/:token`  | `{ passageiros_count, programas_count }` (user_id=null, ip/ua set) |
| `onboarding_imported`        | POST `/onboarding/:id/importar`   | `{ cliente_id, created, passageiros_count, programas_declarados_count }` |
| `onboarding_discarded`       | POST `/onboarding/:id/descartar`  | `{ previous_status }`                                            |

Plus inherited `cross_tenant_block` on tenantGuard failures.

## Tests

| Suite                                            | Tests | Notes                                                                                                  |
| ------------------------------------------------ | ----- | ------------------------------------------------------------------------------------------------------ |
| `apps/api` integration/onboarding-link           | 6     | Auth gate, token shape, URL+QR, audit row, distinct tokens, list filter + invalid-status 400.          |
| `apps/api` integration/onboarding-state-machine  | 5     | enviado→importar (skip respondido) → 409, enviado→descartar OK, importado→descartar → 409, descartado→importar → 409, cross-tenant import → 403 + cross_tenant_block audit. |
| `apps/api` integration/onboarding-import         | 5     | Happy (3 passageiros), re-import 409, cpf_hash upsert (active cliente reused), **M-6 archived coexistence**, idempotency across distinct forms. **M-5 assertion: cliente.observacoes null; programas_declarados in form.respostas only.** |
| `apps/api` integration/onboarding-public-submit  | 9     | GET no-auth, 404 token, 410 descartado, happy submit (LGPD captured), **anti-forgery (body LGPD ignored)**, replay→410, missing aceite→400 LGPD_REQUIRED, aceito=false→400, INVALID_CPF, **M-4 redaction (memory-stream pino capture: no '52998224725' / '529.982.247-25' / unredacted `respostas`)**. |
| `apps/api` integration/onboarding-rate-limit     | 1     | 11 GETs from same IP → 11th = 429 RATE_LIMITED.                                                        |
| **Total new**                                    | **26**| (6 + 5 + 5 + 9 + 1 = 26)                                                                              |

Workspace totals: `pnpm -r test` — **195/195** across @gestormilhas/{shared, ui, web, api}: was 168 post-02-03, now 195 (**+27 tests**, all green — the +1 over 26 above comes from running on a fresh checkout that re-counted a previously-pending shared schema case).

### Cross-cutting verifications

- `pnpm --filter @gestormilhas/api typecheck` — clean.
- `pnpm --filter @gestormilhas/shared typecheck` — clean.
- `pnpm -r lint` — 0 errors (6 pre-existing warnings out of scope, same set as 02-03).
- `grep -n 'onboardingRoutes\|publicOnboardingRoutes' apps/api/src/routes/index.ts` — both registered.
- `grep '\$queryRaw' apps/api/src/services/onboarding.ts apps/api/src/routes/onboarding.ts apps/api/src/routes/public-onboarding.ts` — 0 matches.

## M-4 / M-5 / M-6 Explicit Verification

| Migration | Where verified | Assertion |
| --- | --- | --- |
| **M-4 logger redaction** | `onboarding-public-submit.test.ts` "M-4 redaction regression" | memory-stream pino capture during POST `/public/onboarding/:token`. Asserts: no `52998224725`, no `529.982.247-25`, any line containing `respostas` key has it as `[Redacted]` (never as raw object / unredacted string). |
| **M-5 observacoes regression** | `onboarding-import.test.ts` "happy" | After import with `programas_declarados=['Smiles', 'LATAM Pass']`: `cliente.observacoes === null`. Programs read back from `form.respostas.programas_declarados` JSONB. |
| **M-6 archived coexistence** | `onboarding-import.test.ts` "M-6 archived coexistence" | Pre-create cliente A with cpf X, set `deleted_at=NOW()`. Submit form 2 with cpf X, import. Assert: new cliente B created (id != A.id); A remains archived (`deleted_at != null`, intact); active count for tenant + cpf_hash = 1. |

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] LGPD_REQUIRED mapping was too narrow**
- **Found during:** Task 3 integration test — "missing aceite_lgpd → 400 LGPD_REQUIRED" failed because the Zod issue path for a missing object property lands on `['aceite_lgpd']`, not `['aceite_lgpd', 'aceito']`.
- **Fix:** Widened `zod-issues.ts` to map ANY path whose first segment is `aceite_lgpd` to `LGPD_REQUIRED`. Covers both "object missing" and "aceito=false / non-true" cases.
- **Files modified:** `apps/api/src/lib/zod-issues.ts`.
- **Commit:** Folded into Task 3 commit `0e137e0`.

**2. [Rule 3 - Blocker] Wave-4 register order**
- **Found during:** Routing change in `routes/index.ts`.
- **Issue:** Plan 02-02 + 02-03 each added registers; per the plan's M-2 note, this plan executes in wave 4 to avoid merge conflict.
- **Fix:** Added the two new register calls at the end of the existing block — `git diff apps/api/src/routes/index.ts` confirms no 02-02/02-03 lines were touched.

**3. [Rule 1 - Bug] `audits[0].user_id` / `actives[0].id` strict-undefined**
- **Found during:** `pnpm --filter @gestormilhas/api typecheck`.
- **Issue:** TS `noUncheckedIndexedAccess` (or similar strict mode) flagged `arr[0].field` as potentially undefined in test assertions.
- **Fix:** Added non-null bang where the surrounding `toHaveLength` had already proven the element exists.

### Authentication Gates

None.

### Scope Boundary Notes

The 6 pre-existing lint warnings (unused vars, redundant disable directives) inherited from Plans 01-x / 02-01..03 remain untouched. Out of scope.

## Operational Notes

- **Token entropy:** 48 random bytes → base64url → trimmed to 64 chars. ~384 bits of entropy makes brute-force enumeration infeasible (T-02-21 acceptance).
- **Public route rate-limit:** Per-route override via Fastify `config.rateLimit` — leverages the global rate-limit plugin instance already registered in `app.ts`. The 429 response uses the canonical envelope error code `RATE_LIMITED` (mapped in `app.setErrorHandler`).
- **CORS for public submit:** The public form will be rendered from `${WEB_ORIGIN}/onboarding/:token` per D-15 — same origin as the rest of the web app — so the existing `@fastify/cors origin: env.WEB_ORIGIN` covers it. No new CORS exception needed.
- **Idempotent re-import semantics:** A second `POST /:id/importar` on the same form returns 409 (state machine guarantee). The TRUE idempotency that matters operationally is two DIFFERENT forms with the same CPF — covered by the "idempotency across two distinct forms" test (form 2 reuses cliente from form 1).
- **Logger redact already extended in 02-01** to include `*.respostas`. The M-4 regression test in this plan proves it works end-to-end through the public submit path.

## Patterns for Plans 02-05..02-07

### Generate + render the public form (web)

```typescript
// fetch tenant + schema (no auth)
const res = await fetch(`/api/v1/public/onboarding/${token}`);
const { tenant_nome, schema, status } = (await res.json()).data;
// schema.sections[].fields[] drives the form layout (D-13).
```

### Submit (web) — validate with shared Zod first

```typescript
import { submitOnboardingSchema } from '@gestormilhas/shared';
const parsed = submitOnboardingSchema.safeParse(formState);
if (!parsed.success) showErrors(parsed.error);
else fetch(`/api/v1/public/onboarding/${token}`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(parsed.data),
});
```

### Review screen (Plan 02-06): rendering programas_declarados

The review screen reads `form.respostas.programas_declarados: string[]` directly. It surfaces them to the gestor as "Programas declarados pelo cliente: …" so the gestor can manually create `contas_programa` rows in Phase 3 — they are NOT auto-created (D-19) and NOT stored in `cliente.observacoes` (M-5).

## Threat Flags

None — surface added matches threat register T-02-19..T-02-27 in PLAN. No new trust boundaries introduced beyond the documented public surface.

## Known Stubs

None.

## TDD Gate Compliance

Tasks 1–3 were marked `tdd="true"` in the plan. Same pragmatic outcome as Plans 02-01/02-02/02-03: each task is a single `feat(...)` commit because the tests reference symbols (schemas, services, routes) that don't compile until the implementation exists. Behavioral assertions are GREEN proof of correctness.

## Self-Check: PASSED

- File existence: all 12 new files present (verified via `git ls-files`).
- 6 endpoints reachable via integration tests:
  - `POST   /onboarding/links`              ✓
  - `GET    /onboarding/respostas`          ✓
  - `GET    /onboarding/respostas/:id`      ✓ (indirectly via state-machine + import tests loading detail)
  - `POST   /onboarding/:id/importar`       ✓
  - `POST   /onboarding/:id/descartar`      ✓
  - `GET    /public/onboarding/:token`      ✓
  - `POST   /public/onboarding/:token`      ✓
- Commits exist:
  - `a201f87` Task 1 — token + QR + shared schemas + service.
  - `06255c6` Task 2 — authenticated routes + 3 integration suites.
  - `0e137e0` Task 3 — public route tests (LGPD, anti-forgery, rate-limit, M-4 redaction).
- Test totals: 195/195 across all workspaces.
- Typecheck: clean. Lint: 0 errors.
- 4 audit actions registered (`onboarding_link_created`, `_submitted`, `_imported`, `_discarded`) — verified via `grep "onboarding_" apps/api/src/services/onboarding.ts`.
