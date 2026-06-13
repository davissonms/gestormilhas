---
phase: 03
plan: 02
subsystem: contas-api
tags: [api, service, zod, prisma, view-join, multi-tenant, audit, partial-unique]
requires:
  - 03-01 (schema + v_saldo_conta + cpm_brl GENERATED + partial unique + ESLint allowlist)
provides:
  - api.POST /api/v1/clientes/:clienteId/contas
  - api.GET  /api/v1/clientes/:clienteId/contas
  - api.GET  /api/v1/contas/:id
  - api.PATCH /api/v1/contas/:id
  - api.DELETE /api/v1/contas/:id
  - service.createConta
  - service.listContasByCliente
  - service.getContaWithSaldo
  - service.updateConta
  - service.archiveConta
  - service.queryViewSaldosByContaIds (tenant-safe view JOIN — reusável por 03-03/03-04)
  - shared.createContaSchema
  - shared.updateContaSchema
  - shared.updateContaForbiddenKeys
  - shared.SaldoConta
  - shared.ContaListItem
  - shared.ContaDetail
  - lib.serializeConta
  - lib.serializeContaDetail
  - lib.serializeSaldo
  - lib.precisaConferirHoje
affects:
  - apps/api/src/routes/index.ts (registra contasRoutes)
  - packages/shared/src/index.ts (re-export schemas/types)
tech_stack:
  added: []
  patterns:
    - "$queryRaw com INNER JOIN conta_programa cp WHERE cp.tenant_id (tenant-safe view JOIN — D-08)"
    - "ServiceError mapping (NOT_FOUND→404, CONTA_DUPLICATE/CONTA_HAS_MOVIMENTACOES→409)"
    - "IMMUTABLE_FIELD pre-flight check antes do Zod (campos owned pelo livro-caixa)"
    - "Cross-tenant retorna 404 (não 403) — não vaza existência"
key_files:
  created:
    - apps/api/src/services/contas.ts
    - apps/api/src/routes/contas.ts
    - apps/api/src/lib/serialize-conta.ts
    - packages/shared/src/schemas/contas.ts
    - packages/shared/src/types/contas.ts
    - apps/api/test/integration/contas-crud.test.ts
    - apps/api/test/integration/contas-cross-tenant.test.ts
  modified:
    - apps/api/src/routes/index.ts
    - packages/shared/src/index.ts
    - apps/api/test/integration/schema-phase3.test.ts (non-null assertions; Rule 3 fix pre-existente)
decisions:
  - "Cross-tenant retorna 404 (não 403): manter consistência com clientes/passageiros — não vaza existência"
  - "Conta recém-criada retorna saldo zero sintetizado (serializeSaldo(null)) — evita roundtrip à view"
  - "IMMUTABLE_FIELD verificado no handler ANTES do Zod (Zod .partial() ignora unknown keys)"
  - "DELETE retorna 200 com {archived: true, conta_id} (não 204) — coerente com restore de clientes"
  - "PATCH re-fetch após update para incluir saldo derivado + precisa_conferir no payload"
metrics:
  duration: "~25 min"
  completed: "2026-06-13"
  tasks: 3
  files_changed: 9
---

# Phase 3 Plan 02: Contas API Summary

**One-liner:** 5 endpoints REST para `conta_programa` (`POST/GET list/GET detail/PATCH/DELETE`) + service layer com `queryViewSaldosByContaIds` (`$queryRaw` com INNER JOIN tenant-safe contra `v_saldo_conta`) + Zod schemas/types compartilhados + serializadores Decimal/BigInt-safe; CONTA_HAS_MOVIMENTACOES bloqueia archive com movs ativas; IMMUTABLE_FIELD rejeita PATCH em `saldo_atualizado_em`/`proximo_lembrete_saldo`; 162/162 tests verdes (+25 vs baseline 137).

## What Shipped

### Zod schemas + tipos (`packages/shared/src/schemas/contas.ts` + `types/contas.ts`)

- `createContaSchema` — `programa` (string 1..80) + `tipo_programa` enum + `numero_conta?` (nullable, 0..60) + `status?` enum (default `ativa`).
- `updateContaSchema` — `.partial().refine(EMPTY_PATCH)` — rejeita body vazio com `params.code='EMPTY_PATCH'`.
- `updateContaForbiddenKeys = ['saldo_atualizado_em', 'proximo_lembrete_saldo']` — exportado para o route handler usar como pre-Zod guard.
- Tipos: `SaldoConta` (saldo + cpm + custos + data_ultima_mov), `ContaBase`, `ContaListItem`, `ContaDetail` (com `precisa_conferir`).

### serialize-conta (`apps/api/src/lib/serialize-conta.ts`)

- `serializeSaldo(view | null)` — converte `RawSaldoView` da `$queryRaw` em `SaldoConta` (Decimal→Number via `.toString()`, BigInt→Number, DATE→ISO `YYYY-MM-DD`).
- `serializeConta(row, saldo)` — list item.
- `serializeContaDetail(row, saldo, today?)` — detail + `precisa_conferir`.
- `precisaConferirHoje(row, today?)` — true se `saldo_atualizado_em IS NULL` OR `proximo_lembrete_saldo <= hoje` (compara por `YYYY-MM-DD` para evitar drift de fuso `America/Sao_Paulo`).

### Service (`apps/api/src/services/contas.ts`)

Doc-block no topo explicando porque o arquivo está na ESLint allowlist (03-01). 6 funções exportadas:

1. **createConta** — valida cliente vivo (404 NOT_FOUND), create + captura `P2002`/`conta_tenant_programa_numero_unique_alive` → `CONTA_DUPLICATE`, audit `conta_programa_created`.
2. **listContasByCliente** — `findMany` ordenado por `(tipo_programa, programa)` + `queryViewSaldosByContaIds` para enriquecer com saldo.
3. **getContaWithSaldo** — `findFirst` + `queryViewSaldosByContaIds([id])`.
4. **updateConta** — patch parcial (programa/tipo_programa/numero_conta/status), captura `P2025`→NOT_FOUND e `P2002`→CONTA_DUPLICATE, audit `conta_programa_updated` com `changed_fields`.
5. **archiveConta** — pre-flight `findFirst` (NOT_FOUND) + `movimentacaoMilha.count(deleted_at=null)` (CONTA_HAS_MOVIMENTACOES) + soft-delete + audit `conta_programa_archived`.
6. **queryViewSaldosByContaIds(ids, tenantId)** — `$queryRaw` com `SELECT ... FROM v_saldo_conta v INNER JOIN conta_programa cp ON cp.id = v.conta_programa_id WHERE cp.tenant_id = ${tenantId}::uuid AND v.conta_programa_id = ANY(${ids}::uuid[])`. Retorna `Map<contaId, SaldoConta>` populando IDs ausentes com `serializeSaldo(null)`. **Único ponto autorizado a fazer raw query contra a view** — reusável por 03-03/03-04.

### Routes (`apps/api/src/routes/contas.ts`)

| Endpoint | Códigos | Notas |
|----------|---------|-------|
| `POST /clientes/:clienteId/contas` | 201 / 400 Zod / 401 / 404 cliente / 409 CONTA_DUPLICATE | Conta nova → saldo zero sintetizado, evita roundtrip |
| `GET /clientes/:clienteId/contas` | 200 / 401 / 404 cliente | Items ordenados (tipo, programa) com saldo derivado |
| `GET /contas/:id` | 200 / 401 / 404 | ContaDetail com `precisa_conferir` |
| `PATCH /contas/:id` | 200 / 400 IMMUTABLE_FIELD / 400 EMPTY_PATCH / 400 Zod / 401 / 404 / 409 CONTA_DUPLICATE | Re-fetch para incluir saldo no response |
| `DELETE /contas/:id` | 200 / 401 / 404 / 409 CONTA_HAS_MOVIMENTACOES | Soft-delete + audit |

Registrado em `routes/index.ts` (`await contasRoutes(api)`). Cross-tenant → 404 (não 403) consistente com clientes.

### Tests (+25 casos vs baseline 137 → 162/162)

**contas-crud.test.ts** (19 casos):

| # | Caso | Status |
|---|------|--------|
| 1 | POST sem bearer | 401 |
| 2 | POST happy + audit `conta_programa_created` + saldo zero | 201 |
| 3 | POST tipo_programa inválido | 400 multi-error |
| 4 | POST cliente inexistente | 404 NOT_FOUND |
| 5 | POST cliente arquivado | 404 |
| 6 | POST duplicate (programa+numero_conta) | 409 CONTA_DUPLICATE |
| 7 | Partial-unique reentrante (archive → re-cadastro) | 201 |
| 8 | GET list cliente sem contas | 200 [] |
| 9 | GET list com 2 contas, ordenado (tipo, programa), saldo zero | 200 |
| 10 | Saldo derivado da view: inserir mov direto → list reflete 1000/25 BRL → CPM 25 | 200 |
| 11 | GET detail com `precisa_conferir=true` (sem saldo_atualizado_em) | 200 |
| 12 | GET detail id inexistente | 404 |
| 13 | PATCH status → inativa | 200 |
| 14 | PATCH `saldo_atualizado_em` | 400 IMMUTABLE_FIELD |
| 15 | PATCH `proximo_lembrete_saldo` | 400 IMMUTABLE_FIELD |
| 16 | PATCH body vazio | 400 EMPTY_PATCH |
| 17 | DELETE sem movs (+ audit + GET 404) | 200 |
| 18 | DELETE com mov ativa | 409 CONTA_HAS_MOVIMENTACOES |
| 18b| DELETE após soft-delete da mov → libera | 200 |
| 19 | DELETE id inexistente | 404 |

**contas-cross-tenant.test.ts** (6 casos):

| # | Caso | Status |
|---|------|--------|
| 1 | User B → GET /contas/:idA | 404 |
| 2 | User B → GET /clientes/:idA/contas | 404 |
| 3 | User B → POST /clientes/:idA/contas | 404 |
| 4 | User B → PATCH /contas/:idA (verifica row não mudou) | 404 |
| 5 | User B → DELETE /contas/:idA (verifica `deleted_at IS NULL`) | 404 |
| 6 | **Critical**: `v_saldo_conta` raw retorna row do tenant A (view não filtra) → `queryViewSaldosByContaIds([idA], tenantB)` retorna SaldoConta com saldo=0 — prova que JOIN tenant-safe é o ÚNICO mecanismo de isolamento; mesma helper com `tenantA` retorna saldo=1000 real | view sem filtro / service com filtro |

## Verification commands run

- `pnpm --filter @gestormilhas/shared build` → green.
- `pnpm -r typecheck` → green (api + shared + ui + web).
- `pnpm -r lint` → 0 errors, 6 warnings pre-existentes.
- `pnpm --filter @gestormilhas/api test` → 162/162 verde.
- 25 novos casos: 19 em contas-crud + 6 em contas-cross-tenant.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocker] schema-phase3.test.ts TS strict errors no `rows[0]`**

- **Found during:** Task 1 — primeiro `pnpm typecheck` quebrou com 3 erros TS2532 pré-existentes em `test/integration/schema-phase3.test.ts:126-128` (typecheck nunca tinha rodado ao final de 03-01).
- **Issue:** `rows[0].saldo` sem assertion `!` falha em strict mode.
- **Fix:** Trocado para `rows[0]!.saldo` etc.
- **Files modified:** `apps/api/test/integration/schema-phase3.test.ts`.
- **Commit:** 01e3d76 (junto com Task 1).

Sem deviations Rule 4 (arquitetural). Plan executado como escrito; pequenas adições defensivas:

- Service inclui `precisaConferirHoje` em helper separado (preparação para 03-04 atualizar-saldo que vai re-computar isso via lembrete).
- `DELETE` retorna `{archived: true, conta_id}` em 200 (mais explícito que 204; coerente com restore-cliente).
- Conta recém-criada NÃO chama a view — saldo zero é sintetizado em memória (evita 1 roundtrip).

## Known Stubs

Nenhum.

## Threat Flags

Nenhum. `$queryRaw` único + tenant-safe; cross-tenant probado com 6 casos; sem agregação cross-programa (LC-07 respeitado por inspeção e por ausência de teste que faça `SUM` cross-conta).

## Self-Check: PASSED

- `apps/api/src/services/contas.ts` existe + contém `INNER JOIN` + `cp.tenant_id` + `CONTA_HAS_MOVIMENTACOES` — FOUND.
- `apps/api/src/routes/contas.ts` existe + registrado em `routes/index.ts` — FOUND.
- `apps/api/src/lib/serialize-conta.ts` existe — FOUND.
- `packages/shared/src/schemas/contas.ts` + `types/contas.ts` existem + re-exportados em `src/index.ts` — FOUND.
- `apps/api/test/integration/contas-crud.test.ts` existe (19 casos) — FOUND.
- `apps/api/test/integration/contas-cross-tenant.test.ts` existe (6 casos) — FOUND.
- Commit 01e3d76 (Task 1) — FOUND.
- Commit 36553b2 (Task 2) — FOUND.
- Commit f187f59 (Task 3) — FOUND.
- 162/162 tests passing — VERIFIED.

## Link para próximo plan

- **03-03** (Movimentações API) consumirá `queryViewSaldosByContaIds` no endpoint `GET /extrato` (saldo + cpm na meta da paginação) e adicionará a regra "POST mov bloqueado se conta inativa" (preparada pelo campo `status` exposto em `ContaListItem`/`ContaDetail`).
