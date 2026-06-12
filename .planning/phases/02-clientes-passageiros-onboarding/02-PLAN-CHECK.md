# Phase 2 — Plan Check

**Date:** 2026-06-11
**Plans verified:** 7 (02-01..02-07)
**Verdict:** PASS-WITH-NOTES

---

## Verdict Summary

The 7-plan set covers all 10 REQs and 5 Success Criteria with explicit verifiers, honors the locked decisions D-01..D-28 from CONTEXT, preserves Phase 1 cross-cutting contracts unchanged, and properly sequences Wave 1 (schema/cleanup/ESLint) before any endpoint plans. Critical contracts shipped here for Phases 3-6 (Cliente as canonical entity, `cpf_hash` upsert key, audit action constants, `TimelineEvent` discriminated union, `OnboardingFormSchema`, public endpoint LGPD capture) are explicit and exported via `@gestormilhas/shared`. There are several **major** issues that should be resolved before execution — they will not derail the phase but will cost rework cycles if left: (a) a partial-unique-index/Prisma model drift risk in 02-01 Task 2, (b) a divergence between CONTEXT D-20 and the executor's "manter" decision for the bypass route, (c) a wave-2 parallelism risk where 02-04 declares zero overlap on `routes/index.ts` but in fact registers two new route modules in the same file as 02-02's clientes registration. Minor issues are scoped reductions (review page diff side-by-side dropped — acceptable per Claude's discretion per D-19/CONTEXT). No BLOCKERs found.

---

## Per-Success-Criteria Coverage

| SC | What must be TRUE | Plan(s) | Verifier | Status |
|----|-------------------|---------|----------|--------|
| 1  | Criar cliente; idade derivada não armazenada | 02-01, 02-02, 02-05 | `clientes-crud.test.ts` + `age.test.ts` + smoke step 4+8 + manual viewport | COVERED |
| 2  | Auto-criar passageiro is_titular; adicionar familiares | 02-01, 02-02, 02-03, 02-05 | `clientes-titular-autocreate.test.ts` + `passageiros-crud.test.ts` + smoke step 5-7 | COVERED |
| 3  | Editar e arquivar (soft-delete) cliente, cascateando | 02-02, 02-05 | `clientes-soft-delete.test.ts` + smoke step 10-11 + admin role gating in UI | COVERED |
| 4  | Timeline cronológica (vazia no MVP) com tipo TS exportado | 02-02, 02-05 | `TimelineEvent` em `packages/shared/src/types/historico.ts` + smoke step 12 + `TimelineTab` EmptyState | COVERED |
| 5  | Link público + LGPD timestamp+IP + importar idempotente | 02-04, 02-06, 02-07 | `onboarding-public-submit.test.ts` (anti-forgery) + `onboarding-import.test.ts` (2 caminhos idempotência) + `onboarding-rate-limit.test.ts` + smoke steps 13-18 | COVERED |

---

## REQ-ID Coverage

| REQ-ID | Plans | Wave Anchor | Frontmatter `requirements` Match | Verifier (test or smoke step) | Status |
|--------|-------|-------------|----------------------------------|-------------------------------|--------|
| CLI-01 | 02-01, 02-02, 02-05 | 1→2→4 | YES (declarado em 02-01, 02-02, 02-05) | `clientes-crud.test.ts` + smoke step 4 | COVERED |
| CLI-02 | 02-02, 02-05 | 2→4 | YES | `age.test.ts` + smoke step 8 | COVERED |
| CLI-03 | 02-02, 02-05 | 2→4 | YES | `clientes-soft-delete.test.ts` + smoke step 10-11 | COVERED |
| CLI-04 | 02-02, 02-05 | 2→4 | YES | shape assertion + smoke step 12 + UI EmptyState | COVERED |
| CLI-05 | 02-04, 02-06 | 2→5 | YES | `onboarding-link.test.ts` + smoke step 13-14 | COVERED |
| CLI-06 | 02-04, 02-06 | 2→5 | YES | `onboarding-import.test.ts` + smoke step 17-18 | COVERED |
| PAX-01 | 02-01, 02-02 | 1→2 | YES (em 02-02; PAX-01 não está no frontmatter de 02-01 mas o schema/partial-unique é o enabler) | `clientes-titular-autocreate.test.ts` + smoke step 5 | COVERED |
| PAX-02 | 02-03, 02-05 | 3→4 | YES | `passageiros-crud.test.ts` + smoke step 6-7 | COVERED |
| PAX-03 | 02-03 | 3 | YES | Endpoint contrato GET /clientes/:id/passageiros + listagem canônica para Phase 4+ | COVERED (contract-only — apropriado para esta fase) |
| SEC-04 | 02-04, 02-06, 02-07 | 2→5→6 | YES (declarado em 02-01 também — coerente com extensão do redact em logger) | `onboarding-public-submit.test.ts` (anti-forgery) + smoke step 15 | COVERED |

**Resultado:** 10/10 REQs cobertos com verificador automatizado E asserção no smoke E2E.

---

## Wave Structure

```
Wave 1:  02-01 (schema + cleanup + cpfHash + ESLint)         [Blocker for everyone]
Wave 2:  02-02 (clientes API) || 02-04 (onboarding API)      [Parallel - both need schema only]
Wave 3:  02-03 (passageiros API)                              [Needs clientes API contracts]
Wave 4:  02-05 (clientes UI)                                  [Needs clientes + passageiros APIs]
Wave 5:  02-06 (onboarding UI)                                [Needs onboarding API + UI primitives]
Wave 6:  02-07 (smoke + CI + verification)                    [Needs everything]
```

Dependency graph valid (no cycles, no forward refs, wave numbers consistent with `depends_on`). 02-03 depending on 02-02 (not just 02-01) is correct because it reuses serializers + `requireRole` + `ServiceError` patterns established in 02-02 Task 3.

---

## Findings

### CRITICAL (BLOCKER)
None.

### MAJOR (WARNINGS — fix before execution to avoid rework)

**M-1 — Prisma `@@unique` vs partial unique drift in 02-01 Task 2**
Plan 02-01 Task 2 step 3 declares both a model-level `@@unique([tenant_id, cpf_hash])` AND a raw SQL `CREATE UNIQUE INDEX … WHERE deleted_at IS NULL` for the partial unique. The "decisão pragmática" inside the same step then says "remover o `@@unique`". This is genuinely ambiguous in the plan and will produce one of two outcomes during execution: (a) duplicate indexes if both are emitted, or (b) Prisma generates a check that fails. **Fix:** explicitly state in <action> step 1 that the model declares ONLY `@@index([tenant_id])` (no `@@unique`), and step 3 SQL creates the partial unique index. Same pattern needed for `Passageiro.passageiro_titular_unique`. Currently the schema block at line 260 still shows `@@unique([tenant_id, cpf_hash], map: "cliente_tenant_cpf_unique")` — this contradicts the decision below it.
- Plan: 02-01
- Task: 2
- Dimension: task_completeness / scope_sanity
- Fix hint: rewrite schema block to omit `@@unique` and add explicit comment pointing to migration SQL; same for Passageiro.

**M-2 — Wave 2 file overlap on `apps/api/src/routes/index.ts`**
Both 02-02 and 02-04 are wave 2 (parallel). 02-02 has `apps/api/src/routes/index.ts` in `files_modified`. 02-04 also lists `apps/api/src/routes/index.ts` and adds `onboardingRoutes` + `publicOnboardingRoutes` registrations. Plan 02-04 Task 2 even acknowledges this with "Cuidado com merge". If both plans execute in parallel against the same file, merge conflict is guaranteed.
- Plan: 02-02, 02-04
- Dimension: dependency_correctness
- Fix hint: either (a) move 02-04's `routes/index.ts` edit to a small wave-3 stitching task, (b) demote 02-04 to wave 3 (depends on 02-02), or (c) carve out a dedicated "register routes" sub-task in 02-07. Option (b) is simplest given the parallelism gain is marginal (both are I/O-bound on the same machine).

**M-3 — 02-01 Task 2 step 6 contradicts CONTEXT D-20 about `/_test/user-by-id-bypass/:id`**
CONTEXT D-20: "Remover `Phase1PiiSmoke` e a rota `/_test/user-by-id-bypass/:id`". Plan 02-01 Task 2 step 6 instead says "manter `/_test/user-by-id-bypass/:id`" with a justification that the route uses `User`, not `Phase1PiiSmoke`. This is a unilateral plan-level reinterpretation of a locked decision. The route is a deliberate cross-tenant probe lane that bypasses tenant filtering and was rotulada pra deleção em Phase 1 — keeping it is a security regression.
- Plan: 02-01
- Task: 2 step 6
- Dimension: context_compliance
- Fix hint: either remove the route (faithful to D-20) and replace any test that depends on it with a Cliente-based equivalent, OR escalate to user with explicit re-decision request. Do not silently keep it.

**M-4 — `pino redact` for `*.respostas` will obliterate the JSONB payload everywhere**
Plan 02-01 Task 2 step 8 adds `'*.respostas'` to the redact paths. Several routes/services will need to log onboarding context for debugging (e.g., audit payload). The wildcard `*.respostas` censors the field in EVERY log line where any object has a `respostas` key, including ApiResponse envelopes returned in error paths. This is correct for PII but may make incident response hard. Threat T-02-25 in 02-04 even asks for a regression test confirming `respostas` is redacted in submit logs.
- Plan: 02-01 + 02-04
- Dimension: verification_derivation
- Fix hint: add a positive log-redaction assertion to `onboarding-public-submit.test.ts` (Task 3 of 02-04 mentions it generically — make it explicit) and document the redaction in 02-01 SUMMARY so future fases know to NOT name a non-PII field `respostas`.

**M-5 — 02-04 Task 1 step 5 "programas declarados em cliente.observacoes" appends infinitely**
The plan to append `Programas declarados (onboarding {id} em {ISO}): X, Y` to `cliente.observacoes` on every import means re-importing the same form (after admin re-opens it) OR importing multiple onboarding forms for the same client (perfectly valid lifecycle) accumulates noise indefinitely. CONTEXT D-19 says capture as "lista livre de strings no JSONB cru, exibida na tela de revisão" — i.e., for the gestor to read during review, not necessarily to persist verbatim in observações.
- Plan: 02-04
- Task: 1
- Dimension: context_compliance
- Fix hint: persist programas declarados in a dedicated structured column or surface them only on the review screen (already done — see 02-06 review page renders payload). Either drop the append-to-observacoes behavior or de-duplicate.

**M-6 — 02-04 Task 1 import path for cliente-existente uses UPDATE without conflict-handling for soft-deleted**
Import flow: "busca cliente existente WHERE tenant_id AND cpf_hash AND deleted_at IS NULL; (b) se existir, UPDATE cliente". But the partial unique index is `WHERE deleted_at IS NULL AND cpf_hash IS NOT NULL`. If a cliente was archived (deleted_at != NULL) with the same cpf_hash, the import will CREATE a second active cliente — correct behavior, but the plan doesn't state it explicitly and the test should cover it.
- Plan: 02-04
- Task: 1-2
- Dimension: key_links_planned
- Fix hint: add a test case in `onboarding-import.test.ts`: pre-existing archived cliente with same CPF → import creates new active cliente (does NOT resuscitate archived row); document in SUMMARY.

### MINOR (INFO — accept or fix at executor's discretion)

**Mi-1 — Scope of 02-05 is at the upper boundary**
Plan 02-05 has 3 tasks but task 3 alone modifies 8 files (ClienteFormPage, ClienteDetailPage, ClienteForm, PassageirosTab, TimelineTab, PassageiroFormModal, 2 test files). Total plan touches ~25 files. Within budget but close to threshold. No split needed — internal cohesion is high (all UI for the same domain), and Wave 4 parallelism isn't blocked.

**Mi-2 — 02-06 Task 3 drops the diff side-by-side preview on the review page**
"Decisão pragmática (D-19/Claude's discretion)" — the executor consciously simplifies the review screen. CONTEXT explicitly grants this as Claude's discretion ("Layout fino da tela de revisão de onboarding (diff side-by-side vs lista simples — escolher o mais simples)"). Properly within scope authority.

**Mi-3 — 02-06 Task 1 publicApiClient implementation note**
"OR criar publicApiClient separado — preferir o segundo (mais explícito)" — explicit + correct. Test 02-32 (no credentials) is declared but the actual assertion phrasing is loose ("test verifica fetch chamado SEM credentials option (ou com 'omit')"). Recommend `credentials: 'omit'` explicitly.

**Mi-4 — 02-07 Task 2 CI envs**
The CI job step that starts the API uses inline `PII_ENCRYPTION_KEY` + `CPF_HASH_KEY` envs but the YAML elides actual values with `...`. The executor must remember these need 32-byte base64 strings; without them the API boots fails Zod env validation. Recommend hard-coding test-only values directly in the YAML (clearly labeled `# TEST ONLY — DO NOT USE IN PROD`) for reproducibility.

**Mi-5 — 02-05 Task 3 "idade" lib lives in apps/web/src/lib/idade.ts AND apps/api/src/lib/age.ts**
Plan acknowledges this duplication and suggests moving to packages/shared. It's a 5-line function — accept as MVP debt, but ideally lift to `packages/shared/src/age.ts` and import from both sides. Minor cleanliness issue.

**Mi-6 — 02-03 Task 1 promote-titular UX trade-off**
"Quando promove de não-titular → titular, NÃO desativa automaticamente o atual titular (decisão pragmática: explicitar trocas evita acidentes; UX faz o swap em duas chamadas)" — leaves a temporary "no titular" state between calls. UI (02-05 PassageiroFormModal) must guard against this race. Acceptable for MVP but flag for future UX polish.

---

## Cross-Cutting Contracts Audit

| Contract from Phase 1 | Touched? | Risk |
|----------------------|----------|------|
| `/api/v1/*` base path | extended (+`/api/v1/public/*`) | OK — public sub-prefix is the right pattern |
| `ApiResponse<T>` envelope | reused as-is | OK |
| `tenant_id` middleware + `$extends` | reused; TENANT_SCOPED_MODELS extended | OK (M-3 caveat) |
| audit() helper | new action constants only | OK (D-28 fully declared) |
| pino redact | extended (M-4 caveat) | minor risk |
| encryptPII/decryptPII/maskCpf | reused | OK |
| JWT | reused | OK |
| Huashu Design tokens | reused; new primitives added in @gestormilhas/ui | OK |
| ESLint guard `no-prisma-raw-without-tenant-filter` | NEW (F-2 closure) | OK |

---

## Scope Creep Check
No programas/contas/livro-caixa/emissões/transferências/dashboard/portal entered. Onboarding D-19 captures programas declarados como string array no JSONB cru — apropriado para Phase 2; cria placeholders ou skipa criação de contas_programa (Phase 3 ownership preservada). Clean.

---

## Architectural Tier Compliance
No `## Architectural Responsibility Map` in CONTEXT.md → SKIPPED.

## Nyquist (Dimension 8)
Each task in 02-01..02-06 declares an `<automated>` verify command and tests are co-located with implementation (TDD tag on most tasks). Wave 0 not needed (Phase 1 já estabeleceu test harness). 02-07 smoke script depends on everything — appropriate wave 6 placement. PASS.

## CLAUDE.md Compliance
CLAUDE.md mostly placeholder content. The explicit constraint "Senhas de programas NÃO armazenadas nas Fases 1 e 2" — confirmed: nenhum plano armazena senhas. The "Multi-tenancy: isolamento por tenant_id" — confirmed: TENANT_SCOPED_MODELS extended (caveat M-3). PASS.

---

## Recommended Fixes Before Execution

1. **M-1**: Rewrite 02-01 Task 2 step 1 schema block to remove `@@unique([tenant_id, cpf_hash])` from both Cliente and Passageiro models; let the partial unique come exclusively from raw SQL in the migration. Same treatment for Passageiro titular.
2. **M-2**: Demote 02-04 from wave 2 to wave 3, `depends_on: [02-01, 02-02]` — the parallelism gain is small and the merge-conflict cost is real. Or carve a small "register routes" task in 02-07.
3. **M-3**: Faithfully execute D-20 — delete `/_test/user-by-id-bypass/:id` route and the Phase1PiiSmoke smoke test it referenced; replace any dependent test with a Cliente-based equivalent. If the executor wants to keep the route, escalate as an explicit re-decision.
4. **M-4 / M-5 / M-6**: Add the specific test cases to plans 02-04 (regression of redaction in submit logs; archived-cliente coexistence on re-import; observacoes growth bound) — small wording additions only.

These are pre-execution polishings. None block PASS-WITH-NOTES verdict.

---

## Verdict: PASS-WITH-NOTES

Plans are executable. Apply M-1 through M-3 to avoid certain merge conflicts and one security regression; the rest are quality improvements that the executor can also address during execution as long as the SUMMARYs document the decisions taken.
