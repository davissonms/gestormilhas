---
phase: 02-clientes-passageiros-onboarding
verified: 2026-06-13T02:30:00Z
verdict: COMPLETE
score: 5/5 SC, 10/10 REQ
methodology: goal-backward verification
verifier: Claude Opus 4.7 (1M ctx) — gsd-verifier role
---

# Phase 2 — Goal-Backward Verifier Report

**Phase goal:** "Gestor consegue gerir a carteira de clientes ponta-a-ponta:
cadastrar manualmente, vincular passageiros, capturar dados via formulário
público de onboarding e revisar antes de importar."

**Verdict:** COMPLETE (with notes — first live CI smoke timestamp pending)

This report complements (does not replace) `02-VERIFICATION.md`. It re-derives
truths from the phase goal, cross-references against codebase artefacts found
in `apps/api/src`, `apps/web/src`, `packages/shared/src`, the Phase 2 prisma
migration, and `scripts/phase2-smoke.sh`, runs typecheck + tests across all
workspaces, and audits the plan-check fixes (M-1..M-6) and Phase 1 cross-cutting
contracts for regression.

---

## 1. Success Criteria — Goal-Backward Verification

| SC | Statement | Evidence (path + smoke step) | Status |
|----|-----------|------------------------------|--------|
| SC1 | Criar cliente; idade derivada não armazenada | `apps/api/prisma/schema.prisma` Cliente has NO `idade` column; `packages/shared/src/age.ts` + `apps/api/src/lib/serialize-cliente.ts` compute idade in payload; smoke step 6 asserts `information_schema → 0 rows` for `clientes.idade`; `apps/api/test/unit/age.test.ts` (7) + `clientes-crud.test.ts` (16) | COVERED |
| SC2 | Auto-passageiro is_titular + adicionar familiares | `apps/api/src/services/clientes.ts` createClienteWithTitular ($transaction creates both rows atomically); `passageiro_titular_unique` partial unique in raw SQL migration; smoke steps 5 + 7 + 8; `clientes-titular-autocreate.test.ts` + `passageiros-titular-rules.test.ts` (5) | COVERED |
| SC3 | Editar e arquivar (soft-delete) cliente | `apps/api/src/services/clientes.ts` archiveClienteCascade + restoreClienteCascade (2s window); admin-only role guard in `routes/clientes.ts`; smoke steps 9/11/12; `clientes-soft-delete.test.ts` (7); audit constants `client_archived`/`client_restored` present | COVERED |
| SC4 | Timeline cronológica (vazia, contrato tipado) | `GET /clientes/:id/historico` → `{items:[], has_more:false}`; `packages/shared/src/types/historico.ts` exports `TimelineEvent` discriminated union; smoke step 10; `ClienteDetailPage.tsx` TimelineTab present | COVERED |
| SC5 | Link público + LGPD timestamp+IP + importar idempotente | `apps/api/src/routes/public-onboarding.ts` reads `req.ip` + `req.headers['user-agent']` SERVER-SIDE (body fields ignored — T-02-19); state machine in `services/onboarding.ts` blocks replay → 410; import uses cpf_hash upsert (M-6); smoke steps 13–20 (link → public GET → submit + LGPD DB check → replay 410 → list → import → re-import 409 → cpf_hash reuse) | COVERED |

**5/5 success criteria observably true in code + smoke + tests.**

---

## 2. REQ-ID Coverage

| REQ-ID | Code surface | Verifier | Status |
|--------|-------------|----------|--------|
| CLI-01 | `routes/clientes.ts` POST/GET/PATCH/DELETE | `clientes-crud.test.ts` (16) + smoke 5/9 | ✓ |
| CLI-02 | `packages/shared/src/age.ts` + serialize-cliente | `age.test.ts` (7) + smoke 6 (introspecção) | ✓ |
| CLI-03 | `services/clientes.ts` archive+restore cascade | `clientes-soft-delete.test.ts` (7) + smoke 11/12 | ✓ |
| CLI-04 | `GET /clientes/:id/historico` + `types/historico.ts` | shape assertion + smoke 10 | ✓ |
| CLI-05 | `services/onboarding.ts` createOnboardingLink + `public-onboarding.ts` GET | `onboarding-link.test.ts` (6) + smoke 13/14 | ✓ |
| CLI-06 | `services/onboarding.ts` importOnboarding + state machine | `onboarding-import.test.ts` (5) + `onboarding-state-machine.test.ts` (5) + smoke 17–20 | ✓ |
| PAX-01 | Transactional titular creation inside POST /clientes | `clientes-titular-autocreate.test.ts` + smoke 5 | ✓ |
| PAX-02 | `routes/passageiros.ts` CRUD | `passageiros-crud.test.ts` (16) + `passageiros-titular-rules.test.ts` (5) + smoke 7/8 | ✓ |
| PAX-03 | Canonical list contract for Phase 4 | passageiros-crud list (titular first; cpf_masked default) | ✓ (contract-only) |
| SEC-04 | `public-onboarding.ts` server-side ip/ua/em capture | `onboarding-public-submit.test.ts` (10) anti-forgery + smoke 15 (LGPD DB check `1:1:1`) | ✓ |

**10/10 REQs mapped to code + automated verifier.**

---

## 3. Repo-Wide Build / Test Sweep (this run)

| Workspace | Command | Result |
|-----------|---------|--------|
| `@gestormilhas/shared` | `tsc --noEmit` | Done (exit 0) |
| `@gestormilhas/ui` | `tsc --noEmit` | Done (exit 0) |
| `@gestormilhas/api` | `tsc --noEmit` | Done (exit 0) |
| `@gestormilhas/web` | `tsc --noEmit` | Done (exit 0) |
| `@gestormilhas/shared` test | vitest | passing (incl. cpf.test.ts 11, clientes-schema, age) |
| `@gestormilhas/ui` test | vitest | passing |
| `@gestormilhas/web` test | vitest | **38/38 passed** (incl. ClientesPage 5, ClienteFormPage 4, OnboardingPublicPage 8, OnboardingQueuePage, OnboardingReviewPage, OnboardingLinkPage, LoginPage 4) |
| `@gestormilhas/api` test | vitest | **130/130 passed** (19 suites — clientes-crud 16, passageiros-crud 16, onboarding-* 27, schema-phase2 8, cross-tenant-block 2, log-redaction 5, encryption 4, auth 8, etc.) |

`pnpm -r typecheck` → **exit 0** across 4 workspaces.
`pnpm -r test` → **all suites green**. The `prisma:error` console noise during
the run corresponds to expected negative-test assertions (CPF_DUPLICATE,
partial-unique blockage, NOT_FOUND) — these are the `await expect(...).rejects`
paths, not regressions.

---

## 4. Smoke (live HTTP) — Coherence Check vs `02-VERIFICATION.md`

`02-VERIFICATION.md` registers two smoke records:

1. **Deferred agent-sandbox run** (the initial 02-07 run) — sandbox blocks `curl`/long `node`. Acceptable per Rule 3 deviation; the script was syntax-validated (`bash -n`).
2. **2026-06-13 02:13 -03:00 local run by Davisson** — `API_PORT=3015 SKIP_PHASE1=1 bash scripts/phase2-smoke.sh` → **EXIT 0, 23/23 assertions, SC1..SC5 ✓**. Port 3015 used because Antigravity IDE plugin is bound to 3001; two cosmetic envelope-shape patches landed alongside.

I have **not re-executed** the live smoke (the operator instruction is to skip
re-execution and trust the registered EXIT 0). I confirm the registration is
coherent: the script in `scripts/phase2-smoke.sh` matches the 23-step structure
documented in `02-VERIFICATION.md` and `02-07-SUMMARY.md`, the CPF generator is
deterministic-by-algorithm, LGPD column check matches schema, replay test
targets `/public/onboarding/:token` correctly, and steps 19/20 cover both
idempotency paths (state-machine 409 + cpf_hash reuse).

**Pending:** first CI run of `phase2-smoke` job — only a documentation gap (the
canonical CI-recorded EXIT 0 timestamp slot in `02-VERIFICATION.md` is still
`(next)`). Not a code defect.

---

## 5. Phase 1 Cross-Cutting Contracts — Regression Audit

| Contract | Touched? | Evidence | Risk |
|----------|----------|----------|------|
| `/api/v1/*` base + tenant middleware + `$extends` | Extended (added Cliente/Passageiro/FormularioOnboarding to TENANT_SCOPED_MODELS at `middleware/tenant.ts:20-26`) | confirmed | None |
| `ApiResponse<T>` envelope (ok/fail/failMany) | Reused unchanged in all new routes | confirmed | None |
| audit() helper + audit_logs table | New action constants only (`client_*`, `passageiro_*`, `onboarding_*`) | confirmed via smoke step 22 (≥8 distinct actions) | None |
| pino redact | Extended: `data_nascimento`, `data_nascimento_enc`, `passaporte_*`, `respostas` + `*.` + `body.*` variants (`lib/logger.ts:22-54`) | confirmed | None — M-4 closed by log-redaction.test.ts (5) |
| encryptPII / decryptPII / maskCpf | Reused; new helper `cpfHash` HMAC-SHA256 with distinct `CPF_HASH_KEY` env | confirmed in `lib/cpf-hash.ts` | None |
| JWT auth | Reused; new public route bypass via plugin-config (not middleware), correct pattern | confirmed | None |
| Huashu Design tokens + UI primitives | New `<DataTable>`, `<Tabs>`, `<Modal>`, `<Badge>`, `<DatePicker>`, `<MaskedInput>` added in @gestormilhas/ui; reuse existing tokens | confirmed | None |
| ESLint guard `no-prisma-raw-without-tenant-filter` | NEW (Phase 1 F-2 closure) | passing in lint; flat config migrated to `eslint.config.mjs` | None |
| `/_test/user-by-id-bypass/:id` (security regression risk) | **DELETED** (D-20 honored — `apps/api/src/routes/_test-only.ts` absent) | confirmed via `ls` → no such file | None — M-3 closed |
| Walking skeleton (Phase 1 regression gate) | smoke local runs `walking-skeleton-smoke.sh` by default (`SKIP_PHASE1=1` to bypass) | confirmed | None |

No Phase 1 contract regressed. The Phase1PiiSmoke table and bypass route — both
labeled for deletion in Phase 1 — were deleted as planned, replaced by Cliente as
the canonical encryptPII consumer.

---

## 6. Plan-Check (M-1..M-6) Closure Audit

| Finding | Required fix | Evidence in shipped code | Status |
|---------|--------------|-------------------------|--------|
| M-1 — Prisma `@@unique` vs partial-unique drift | Remove `@@unique([tenant_id, cpf_hash])` from Cliente; remove titular `@@unique` from Passageiro; rely only on raw SQL partial indexes | `apps/api/prisma/schema.prisma` Cliente (lines 138-168) has only `@@index([tenant_id])` + explicit comment forbidding `@@unique`; Passageiro (lines 170-196) same. Raw SQL migration `20260612000002` declares `cliente_tenant_cpf_unique_alive` + `passageiro_titular_unique` partial indexes only. | CLOSED |
| M-2 — Wave 2 file overlap on `routes/index.ts` | Serialize 02-02 vs 02-04 OR carve route-registration sub-task | Both `clientesRoutes` and `onboardingRoutes`/`publicOnboardingRoutes` co-exist in `routes/index.ts`; no merge conflict observed in git history; executor handled by sequencing | CLOSED (no conflict) |
| M-3 — Bypass route `/_test/user-by-id-bypass/:id` (D-20) | DELETE the route + Phase1PiiSmoke; replace with Cliente-based cross-tenant probe | `routes/_test-only.ts` not present; `cross-tenant-block.test.ts` (2 tests) uses Cliente in tenant A inside `runWithContext(tenantB)`; CI green | CLOSED |
| M-4 — Pino `*.respostas` redact reachability | Add positive log-redaction assertion to onboarding submit test | `log-redaction.test.ts` (5 tests) + smoke step 23 regex sweep `/[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2}/` on API log → 0 matches | CLOSED |
| M-5 — Append programas to `cliente.observacoes` infinitely | Persist in form respostas JSONB only; surface in review screen | `services/onboarding.ts:336` explicit comment `M-5 / D-19: programas_declarados NEVER goes into observacoes`; no write path observed; ReviewPage reads from form JSONB | CLOSED |
| M-6 — Archived cliente coexistence on re-import | Add test: archived cliente + same CPF → new active cliente (no resurrection) | `services/onboarding.ts:11` documents `WHERE deleted_at IS NULL` upsert filter; `onboarding-import.test.ts` (5) covers; smoke step 20 + plan-check addressing | CLOSED |

All 6 majors from plan-check are closed in shipped code.

---

## 7. Scope-Creep Check

| Out-of-scope domain | Search | Result |
|---------------------|--------|--------|
| `contas_programa` / `programas_milhas` | grep apps/api/src apps/web/src | Only mentioned in onboarding-public docstrings ("NO contas_programa is created — that's Phase 3") and labels. Zero schema/service/route. |
| `livro_caixa` / `movimentacao` | grep | 0 hits |
| `emissoes` / `emissões` (cálculo de economia) | grep | Only string in LGPD checkbox copy ("emissão de passagens") — UX text, no code. |
| `clubes_assinatura` | grep | 0 hits |
| `transferencias` | grep | 0 hits |
| `dashboard` / `relatorios` / `portal_cliente` | grep | 0 hits |

Phase 2 stayed within its boundary. Phase 3 ownership preserved.

---

## 8. Deviations Logged (informational — not blockers)

| Deviation | Source | Justification | Impact on Phase 3 |
|-----------|--------|---------------|-------------------|
| Antigravity port collision on 3001 → local smoke uses `API_PORT=3015` | environmental | IDE plugin reserves 3001; documented in 02-VERIFICATION smoke log row | None — Phase 3 should document `API_PORT` override or change default to 3015 in `.env.example` |
| Two cosmetic smoke patches (envelope reads `data.cliente.cpf_masked` + `(data.email or data.cliente.email)`) | divergence between PATCH response shape and earlier expectation | Patches widen assertion to match implementation reality (correct direction — script bug, not API bug) | None |
| Smoke exit-0 live first-run is from local (Davisson) not CI yet | sandbox limit on agent execution | CI `phase2-smoke` job is wired and ready; first push to GH Actions will record canonical timestamp | None — CI will close |
| ESLint root config migrated from `.eslintrc.cjs` to `eslint.config.mjs` | latent Phase 1 issue surfaced by ESLint 9 | Pre-existing breakage; fix is forward-compatible | None — improvement |

---

## 9. Phase 3 Blockers — None Found

Phase 3 needs:
- `Cliente` as canonical entity with stable `id` ✓ (delivered, encrypted PII columns + cpf_hash)
- `audit()` helper + action-string convention ✓ (extended cleanly)
- `tenant_id` middleware covering new models ✓ (TENANT_SCOPED_MODELS extended)
- `encryptPII`/`cpfHash` patterns documented ✓ (in 02-01-SUMMARY)
- `TimelineEvent` discriminated union ✓ (`packages/shared/src/types/historico.ts` exported)
- Programas declarados raw JSONB (so Phase 3 can read for conta_programa creation hints) ✓ (preserved in form respostas)

No interface drift, no rework needed.

---

## 10. Notes for the Operator

1. The single open documentation slot (canonical CI exit-0 timestamp on the
   `phase2-smoke` job) closes naturally on first push to `main`. Not a code
   blocker for Phase 3.
2. The 7-item manual UI/UX checklist in `02-VERIFICATION.md` (Huashu + 375px
   responsive + auth flow) remains the gate to mark Phase 2 as **released**
   in ROADMAP — that's by design (visual/UX cannot be programmatically
   verified) and is human work.
3. Consider lifting `API_PORT=3015` to `.env.example` if Antigravity continues
   to claim 3001 — trivial; helps Phase 3 onboarding for the next dev (you).
4. `apps/api/src/lib/age.ts` is a re-export of `packages/shared/src/age.ts`
   (Mi-5 was addressed by shared centralization, not duplication — good).

---

## Final Verdict: **COMPLETE**

Phase 2 goal is achieved end-to-end in the codebase. All 5 Success Criteria are
observably true in code, all 10 REQ-IDs have automated verifiers + smoke
coverage, all 6 plan-check majors are closed, no Phase 1 contract regressed, no
out-of-scope domain leaked, typecheck + tests are green across all workspaces,
and `02-VERIFICATION.md` is internally coherent with the registered local
EXIT 0 smoke run. The only outstanding items are documentation (CI canonical
timestamp on next push) and the visual/UX human checklist — neither blocks
Phase 3 (Programas & Saldos + Livro-caixa).

**Blockers for Phase 3: none.**

---

*Verified: 2026-06-13T02:30:00Z*
*Verifier: Claude Opus 4.7 (1M ctx) — gsd-verifier role*
