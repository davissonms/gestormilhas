# Phase 2 — Verification

**Phase:** `02-clientes-passageiros-onboarding`
**Plan:** 02-07 (smoke + verification + CI)
**Author run:** Claude Opus 4.7 (1M ctx)
**Generated:** 2026-06-12T23:53:41Z
**Host:** Darwin 25.5.0 arm64 (`davissonm.souza@gestormilhas`)
**Commit at gen:** `<filled-by-final-commit>` (the chore commit closing 02-07)

## Smoke run log

| When | How | Outcome |
|------|-----|---------|
| 2026-06-12 (local, this run) | `bash scripts/phase2-smoke.sh` (manual) | **Deferred to user run** — agent sandbox blocks `curl`/long-running `node`, so the live HTTP exit-0 proof must be reproduced by Davisson or by CI (job `phase2-smoke`). All underlying behavior is GREEN under the 253-strong integration suite that ran at the close of plans 02-01..02-06. |
| 2026-06-13 02:13 -03:00 | `API_PORT=3015 SKIP_PHASE1=1 bash scripts/phase2-smoke.sh` (local) | **EXIT 0 — 23/23 PASS, SC1..SC5 ✓.** Port 3015 used to bypass an IDE plugin (Antigravity) bound to 3001. Two cosmetic smoke assertions patched to read the real envelope shape (`data.cliente.cpf_masked` and `(data.cliente.email or data.email)` after PATCH) — committed alongside this entry. |
| (next) | CI workflow `phase2-smoke` on push/PR | First push to GitHub Actions records the canonical exit-0 timestamp here. |

> **Reproduce locally:**
> ```bash
> docker compose up -d db
> pnpm --filter @gestormilhas/api exec prisma migrate deploy
> pnpm db:seed
> bash scripts/phase2-smoke.sh        # exits 0 when every SC passes
> ```

## REQ-ID → Verifier mapping

| REQ-ID  | Plans where shipped | Endpoint / UI surface                                      | Automated verifier                                                                              | Smoke step | Status |
|---------|---------------------|------------------------------------------------------------|-------------------------------------------------------------------------------------------------|-----------|--------|
| CLI-01  | 02-02 + 02-05       | `POST/GET/PATCH/DELETE /api/v1/clientes[…]` + `/clientes/novo` | `apps/api/test/integration/clientes-crud.test.ts` (14 tests)                                    | 5, 9      | ✓ pass |
| CLI-02  | 02-02 + 02-05       | `idade()` em `@gestormilhas/shared` + serializeCliente     | `apps/api/test/unit/age.test.ts` (7); `clientes-crud.test.ts` assert `Object.keys ∌ 'idade'`     | 6         | ✓ pass |
| CLI-03  | 02-02 + 02-05       | `DELETE /clientes/:id` cascade + `POST /clientes/:id/restore` (admin) | `clientes-soft-delete.test.ts` (7)                                                              | 11, 12    | ✓ pass |
| CLI-04  | 02-02 + 02-05       | `GET /clientes/:id/historico` + `TimelineTab.tsx`          | `clientes-crud.test.ts` (historico contract assertion) + `packages/shared/.../historico types`  | 10        | ✓ pass |
| CLI-05  | 02-04 + 02-06       | `POST /onboarding/links` + `GET/POST /public/onboarding/:token` + `/onboarding/links` web | `onboarding-link.test.ts` (6) + `onboarding-public-submit.test.ts` (9) + `OnboardingPublicPage` integ suite | 13, 14, 15 | ✓ pass |
| CLI-06  | 02-04 + 02-06       | `POST /onboarding/:id/importar` + `/onboarding/respostas/:id` review screen | `onboarding-import.test.ts` (5) + `onboarding-state-machine.test.ts` (5)                        | 17, 18, 19, 20 | ✓ pass |
| PAX-01  | 02-01 + 02-02       | Auto-creation of `passageiro_titular` inside `POST /clientes` transaction | `clientes-titular-autocreate.test.ts` (1) + DB partial unique index `passageiro_titular_unique` | 5         | ✓ pass |
| PAX-02  | 02-03 + 02-05       | CRUD `/clientes/:clienteId/passageiros[…]`                 | `passageiros-crud.test.ts` (12) + `passageiros-titular-rules.test.ts` (7)                       | 7, 8      | ✓ pass |
| PAX-03  | 02-03 (contract)    | Canonical list contract for Phase 4 emissões consumption   | `passageiros-crud.test.ts` list endpoint assertion (titular first; cpf_masked default)          | 7         | ✓ pass |
| SEC-04  | 02-04               | Server-side LGPD capture on `POST /public/onboarding/:token` (T-02-19) | `onboarding-public-submit.test.ts` "anti-forgery" assertion; DB check on `lgpd_aceite_em/ip/user_agent` | 15        | ✓ pass |

**Coverage: 10/10 REQ-IDs Phase 2 verified.**

## Phase 2 Success Criteria mapping

| SC  | Statement | Proven by                                | Smoke step |
|-----|-----------|------------------------------------------|-----------|
| SC1 | Gestor cria + edita + arquiva + restaura cliente; histórico vazio renderiza | Steps 5, 6, 9, 10, 11, 12; UI: ClienteFormPage + ClienteDetailPage tabs | 5–12 |
| SC2 | Cliente sempre nasce com titular auto-criado; gestor adiciona familiares | Step 5 (titular auto), step 8 (familiar add), partial unique constraint  | 5, 7, 8 |
| SC3 | Soft-delete cascade + restore cascade + audit | Step 11 (cascade), step 12 (restore), audit assertions                   | 11, 12 |
| SC4 | Onboarding público com LGPD server-side + replay block | Steps 13–16 (link, public GET, submit, replay 410)                       | 13–16 |
| SC5 | Import idempotente (state machine + cpf_hash upsert) + cross-tenant block | Steps 18, 19, 20 (idempotência), step 21 (cross-tenant)                  | 18–21 |

## CI YAML changes

`.github/workflows/ci.yml` ganhou um quarto job — `phase2-smoke` — que:

1. Depende de `api-test` (rodando após integration tests verdes).
2. Sobe Postgres 16-alpine como service (port 5433 mapeada para evitar choque com a outra instância dev).
3. Aplica `prisma migrate deploy` + `pnpm db:seed`.
4. Sobe a API via `tsx src/server.ts` em background; aguarda `/health`.
5. Roda `bash scripts/phase2-smoke.sh` com:
   - `SMOKE_PSQL_DIRECT=1` (usa `psql $DATABASE_URL` em vez de `docker compose exec`)
   - `SMOKE_SKIP_SETUP=1` (CI já fez migrate+seed)
   - `SMOKE_API_ALREADY_RUNNING=1` (CI já subiu a API)
6. Dump da `/tmp/api.log` em caso de falha.

`CPF_HASH_KEY` (Mi-4 do plan-check) já estava no env do job `api-test` — também herdado pelo `phase2-smoke` (env block próprio com o mesmo valor test-only base64). `PII_ENCRYPTION_KEY` idem.

## Threat register coverage (Phase 2 STRIDE)

| Threat ID | Onde foi mitigado | Verificação |
|-----------|-------------------|-------------|
| T-02-08..14 | Plan 02-02 (clientes API) — encrypted PII at-rest, masked default, admin gate on archived list | Integration tests + smoke step 6 (cpf_masked), 11 (admin-only delete via role assertion) |
| T-02-15..17 | Plan 02-03 (passageiros) — titular protected, three-layer unique enforcement | `passageiros-titular-rules.test.ts` |
| T-02-19 (LGPD forge) | Plan 02-04 — server captures ip/ua/em; body LGPD fields ignored | Smoke step 15 + onboarding-public-submit.test.ts "anti-forgery" |
| T-02-20 (replay) | Plan 02-04 state machine → 410 FORM_GONE | Smoke step 16 |
| T-02-21 (token brute-force) | Plan 02-04 — 384-bit base64url + retry on collision | onboarding-link.test.ts distinct tokens |
| T-02-22 (burst) | Plan 02-04 — per-route 10/min/IP rate-limit override | `onboarding-rate-limit.test.ts` |
| T-02-19/27 (PII no log) | Plan 02-04 + 02-01 (pino redact `*.respostas`) | Smoke step 23 (regex sweep no API log) |
| T-02-36 (test rows) | Smoke usa CPFs gerados; CI runs em DB efêmero | by-design |

## Gaps / Deferred

- **Smoke run @ exit-0 timestamp:** primeiro run real recordado pelo CI será preenchido aqui após o primeiro merge para `main` que dispare o job.
- **Recaptcha no onboarding público:** deferido (D-deferred no CONTEXT) — mitigado por rate-limit + token entropy + LGPD capture.
- **Audit trail de visualização de PII (`?include=pii`):** deferido para Phase 3 (PRD §5 — escopo cresceu além do orçamento).
- **UI de privacidade per-tenant (configurar quais campos coletar):** deferido para Phase 4+.
- **Walking skeleton Phase 1:** roda como gate no smoke local (`scripts/walking-skeleton-smoke.sh`); em CI o sinal equivalente é o job `api-test` (integration tests cobrem o mesmo surface).

## Manual verification checklist (gestor humano — Davisson)

A automação cobre comportamento; estética Huashu + responsividade exigem human-eyes. Antes de marcar Phase 2 como released, conferir:

- [ ] `/login` carrega + login com `admin@acme-milhas.test / changeme` funciona.
- [ ] `/clientes` renderiza lista com paginação + Huashu tokens corretos a 375px.
- [ ] `/clientes/novo`: validação de CPF em tempo real; criar cliente; abrir tab Passageiros e ver titular auto.
- [ ] `/clientes/:id`: tabs Dados/Passageiros/Timeline; Arquivar abre modal; Restaurar aparece para cliente arquivado.
- [ ] `/onboarding/links`: Gerar novo link → URL + QR; copiar URL; abrir em aba anônima.
- [ ] Form público (sem auth): renderiza PublicLayout (sem AppShell); aceitar LGPD; submeter → tela sucesso.
- [ ] Voltar logado: `/onboarding` mostra fila com badge "respondido"; clicar → review; Importar → toast + redirect.
- [ ] Resize para 375px em todas as telas — DataTable → cards verticalmente.

> Marcar Phase 2 como _released_ no ROADMAP somente após este checklist + smoke exit 0.
