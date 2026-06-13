---
phase: 03
plan: 03
subsystem: movimentacoes-api
tags: [api, livro-caixa, zod, prisma, generated-column, view-meta, multi-tenant, audit, prova-matematica]
requires:
  - 03-02 (queryViewSaldosByContaIds tenant-safe + ContaPrograma CRUD + AUDIT_ACTIONS)
provides:
  - api.POST /api/v1/contas/:id/movimentacoes (whitelist 3 tipos manuais)
  - api.DELETE /api/v1/movimentacoes/:id (motivo ≥10 chars obrigatório)
  - api.GET /api/v1/contas/:id/extrato (paginado + filtros tipo/from/to + meta saldo/CPM/custo/milhas)
  - service.lancarMovimentacao
  - service.softDeleteMovimentacao
  - service.listarExtrato
  - service.TIPOS_MANUAIS
  - shared.createMovimentacaoSchema
  - shared.deleteMovimentacaoSchema
  - shared.extratoQuerySchema
  - shared.TIPOS_MOV_MANUAIS
  - shared.TIPOS_MOV_ALL
  - shared.Movimentacao
  - shared.ExtratoMeta
  - shared.ExtratoResponse
  - lib.serializeMovimentacao
affects:
  - apps/api/src/routes/index.ts (registra movimentacoesRoutes após contasRoutes)
  - packages/shared/src/index.ts (re-export movimentacoes schemas/types)
tech_stack:
  added: []
  patterns:
    - "Whitelist 3 tipos manuais via Zod enum + defesa em profundidade no service (INVALID_TIPO)"
    - "Sinal DERIVADO do tipo no service — body com sinal é ignorado"
    - "Re-fetch pós-create para incluir cpm_brl (coluna GENERATED pelo Postgres)"
    - "meta saldo+CPM via queryViewSaldosByContaIds (single source of truth — v_saldo_conta)"
    - "Prova matemática por inspeção de código fonte (LC-07 isolamento cross-conta)"
key_files:
  created:
    - apps/api/src/services/movimentacoes.ts
    - apps/api/src/routes/movimentacoes.ts
    - apps/api/src/lib/serialize-movimentacao.ts
    - packages/shared/src/schemas/movimentacoes.ts
    - packages/shared/src/types/movimentacoes.ts
    - apps/api/test/integration/movimentacao-create.test.ts
    - apps/api/test/integration/movimentacao-soft-delete.test.ts
    - apps/api/test/integration/movimentacao-extrato.test.ts
    - apps/api/test/integration/movimentacao-saldo-view.test.ts
    - apps/api/test/integration/movimentacao-cpm-medio.test.ts
  modified:
    - apps/api/src/routes/index.ts
    - packages/shared/src/index.ts
decisions:
  - "POST manual com Zod enum restrito aos 3 tipos (D-04) + defesa em profundidade no service (INVALID_TIPO) — duas barreiras independentes"
  - "Extrato filtro `tipo` aceita TODOS os 10 valores (não só os 3 manuais) — gestor precisará filtrar saida_emissao quando Fase 4 chegar"
  - "POST re-fetch após create — necessário para retornar cpm_brl GENERATED pelo Postgres no response"
  - "Quantidade BIGINT serializada como number — limite operacional ≪ MAX_SAFE_INTEGER (2^53); revisitar se algum tenant chegar a milhões de bilhões"
  - "DELETE retorna 200 com {archived, movimentacao_id, motivo} — coerente com archive de conta (03-02)"
  - "ServiceError mapping: INVALID_TIPO/CONTA_INATIVA → 400; NOT_FOUND → 404 (cross-tenant idem para não vazar existência)"
  - "LC-07 enforced por inspeção de fonte: testes grep `SUM(...cliente_id`/`saldo_total` em services/contas.ts e services/movimentacoes.ts"
metrics:
  duration: "~20 min"
  completed: "2026-06-13"
  tasks: 3
  files_changed: 12
---

# Phase 3 Plan 03: Movimentações API Summary

**One-liner:** 3 endpoints REST do livro-caixa (`POST /contas/:id/movimentacoes` whitelist 3 tipos manuais + `DELETE /movimentacoes/:id` com motivo ≥10 chars + `GET /contas/:id/extrato` paginado/filtrável com meta saldo+CPM derivado de `v_saldo_conta`) + sinal sempre derivado do tipo no service + cpm_brl GENERATED pelo Postgres + provas matemáticas saldo/CPM (incluindo dilução por bônus, isolamento LC-07, soft-delete recalcula); 43 novos testes (205/205 verde).

## What Shipped

### Endpoints

| Endpoint | Códigos | Notas |
|----------|---------|-------|
| `POST /contas/:id/movimentacoes` | 201 / 400 Zod (CUSTO_REQUIRED, DESCRICAO_REQUIRED_FOR_AJUSTE, tipo fora whitelist) / 400 CONTA_INATIVA / 401 / 404 conta / 404 cross-tenant | Whitelist 3 tipos: `entrada_compra`, `ajuste_positivo`, `ajuste_negativo`. Sinal derivado do tipo no service. Re-fetch após create para incluir `cpm_brl` GENERATED no payload. Audit `movimentacao_created` com payload completo (tipo, quantidade, sinal, custo). |
| `DELETE /movimentacoes/:id` | 200 / 400 MOTIVO_REQUIRED (< 10 chars) / 401 / 404 mov / 404 cross-tenant | Body `{ motivo: string min 10 chars }`. Soft-delete (`deleted_at + motivo_exclusao`). Audit `movimentacao_archived` com motivo + estado original (quantidade, sinal, tipo). |
| `GET /contas/:id/extrato` | 200 / 400 Zod (pageSize>100) / 401 / 404 conta / 404 cross-tenant | Query: `tipo` (qualquer dos 10 valores), `from`, `to` (ISO date), `page` (default 1), `pageSize` (default 20, max 100). Ordenação `data_movimento DESC, created_at DESC`. Envelope `{ items[], meta: { total, page, pageSize, saldo, cpm_medio_brl, custo_acumulado_entradas_brl, milhas_acumuladas_entradas } }`. Meta saldo/CPM SEMPRE da view `v_saldo_conta` (não do filtro). |

### Tipos manuais (D-04)

```typescript
export const TIPOS_MOV_MANUAIS = ['entrada_compra', 'ajuste_positivo', 'ajuste_negativo'] as const;
```

Phase 4 (`saida_emissao`) e Phase 5 (`entrada_transferencia`/`saida_transferencia`/`entrada_compra_carrinho`/`entrada_clube`/`entrada_bonus`/`saida_expiracao`) ficam reservados — entram pelo service layer interno, não pelo endpoint manual.

### Validações Zod

- **CUSTO_REQUIRED** — `entrada_compra` exige `custo_total_brl > 0` (D-12).
- **DESCRICAO_REQUIRED_FOR_AJUSTE** — `ajuste_positivo/negativo` exigem descrição (rastreabilidade D-13).
- **MOTIVO_REQUIRED** — `motivo` mínimo 10 chars no DELETE (D-15, LC-04).
- **Tipo whitelist** — Zod `enum(TIPOS_MOV_MANUAIS)` recusa `saida_emissao`, `entrada_transferencia`, etc. com 400 antes de chegar no service.

### Defesa em profundidade no service

- `TIPOS_MANUAIS_SET` re-valida no service mesmo após Zod (INVALID_TIPO 400) — duas barreiras independentes.
- `SINAL_BY_TIPO` mapeia os 10 tipos do enum Postgres — service deriva o sinal e ignora qualquer `sinal` enviado no body.
- `CONTA_INATIVA` (status=inativa) bloqueia POST mas NÃO bloqueia leitura/DELETE (D-17).
- Cross-tenant → 404 (não 403) — não vaza existência.

### Provas matemáticas (4 + 8 = 12 casos)

**`movimentacao-saldo-view.test.ts`** (4 casos):
1. 5 entradas + 2 saídas → saldo = SUM(quantidade × sinal) = 3650 − 500 = 3150.
2. Soft-delete de entrada de 2000 → saldo cai de 3500 para 1500 (view recalcula automaticamente).
3. **LC-07 isolamento:** 2 contas do mesmo cliente (Smiles + Livelo) → saldos 3000 vs 5000; `GET /clientes/:id/contas` retorna 2 items sem nenhum campo `saldo_total`/`saldo_consolidado`; auditoria estática de `services/contas.ts` + `services/movimentacoes.ts` confirma ausência de SUM cross-conta.
4. `quantidade=0` (via raw bypass) → `cpm_brl=NULL` (NULLIF defesa contra divisão por zero).

**`movimentacao-cpm-medio.test.ts`** (8 casos):
1. Ponderação clássica: `(1000@R$100, 2000@R$200, 5000@R$500)` → CPM = `800/8000*1000 = 100` BRL/1000 milhas.
2. Saída (`saida_emissao` via raw) NÃO altera CPM (CASE WHEN sinal=1 ignora saídas).
3. Entrada com custo=0 (`entrada_bonus` via raw) DILUI CPM de 100 para 50.
4. `ajuste_negativo` (sinal=-1) NÃO altera CPM.
5. `ajuste_positivo` com custo=0 DILUI CPM de 100 para 50.
6. Soft-delete recalcula CPM: `(100+600)/3000=233.33` → após delete da entrada 1000@100 → `600/2000=300`.
7. `cpm_brl` por linha (coluna GENERATED) = `(custo/quantidade)*1000`.
8. INSERT explícito em `cpm_brl` → Postgres 428C9 (`cannot insert into generated column`) — fonte de verdade inegociável.

### Tests (+43 vs baseline 162 → 205/205)

| Arquivo | Casos | Foco |
|---------|-------|------|
| movimentacao-create.test.ts | 14 | Happy path 3 tipos, sinal derivado, CUSTO_REQUIRED, DESCRICAO_REQUIRED_FOR_AJUSTE, tipos reservados, CONTA_INATIVA, 404, cross-tenant, cpm_brl, audit |
| movimentacao-soft-delete.test.ts | 7 | Happy, MOTIVO_REQUIRED (3 variantes), dupla deleção, cross-tenant, saldo recalcula |
| movimentacao-extrato.test.ts | 10 | Vazio, ordenação DESC, paginação, max pageSize, filtros tipo (manual + reservado), filtros from/to, meta bate matemática, 404, cross-tenant |
| movimentacao-saldo-view.test.ts | 4 | Prova soma básica, prova soft-delete, prova LC-07 isolamento, prova NULLIF div-by-zero |
| movimentacao-cpm-medio.test.ts | 8 | CPM ponderado, saída inalterada, bônus diluição (raw), ajuste_negativo inalterado, ajuste_positivo dilui, soft-delete recalcula, cpm_brl GENERATED, rejeição INSERT explícito |

## Verification commands run

- `pnpm --filter @gestormilhas/shared build` → green.
- `pnpm --filter @gestormilhas/api typecheck` → green.
- `pnpm --filter @gestormilhas/api lint` → 0 errors, 6 warnings (pre-existentes).
- `pnpm --filter @gestormilhas/api test` → 205/205 verde (Tests 205 passed (205)).
- 43 novos casos: 14 (create) + 7 (soft-delete) + 10 (extrato) + 4 (saldo-view) + 8 (cpm-medio).

## REQ-IDs cobertos

- **LC-01** (livro-caixa append-only com sinal derivado) — POST/DELETE manuais; sinal sempre derivado pelo service.
- **LC-02** (cpm_brl por linha GENERATED) — coluna do Postgres; cpm-medio test 7+8.
- **LC-03** (saldo derivado de view) — meta do extrato sempre vem de `queryViewSaldosByContaIds`.
- **LC-04** (soft-delete com motivo obrigatório + audit) — DELETE com MOTIVO_REQUIRED + payload motivo no audit log.
- **LC-05** (CPM médio ponderado por entradas) — 8 casos de prova matemática.
- **LC-06** (extrato paginado/filtrável por tipo/período) — 10 casos cobrindo paginação + filtros.
- **LC-07** (isolamento cross-conta) — saldo-view test 3 + auditoria estática do source.

## Deviations from Plan

### Auto-fixed Issues

Nenhuma. Plan executado fielmente.

### Pequenas adições defensivas (não-deviation)

- **Re-fetch pós-create** (POST): necessário para incluir `cpm_brl` GENERATED no payload. Sem isso, `create()` retorna a row antes do trigger STORED do Postgres preencher a coluna.
- **`extratoQuerySchema.tipo` aceita TODOS os 10 valores** (não só os 3 manuais) — gestor vai precisar filtrar `saida_emissao` no extrato quando Fase 4 chegar. Plan original já antecipava isso na NOTA.
- **Meta do extrato inclui `custo_acumulado_entradas_brl` + `milhas_acumuladas_entradas`** além de `saldo` + `cpm_medio_brl` — front pode mostrar breakdown sem chamar outro endpoint.
- **`descricao` trim+empty-string → null** no service: evita lixo no banco quando frontend envia string vazia em vez de ausência.

## Known Stubs

Nenhum.

## Threat Flags

Nenhum. Padrão tenant-safe Phase 3 mantido:

- POST/DELETE/GET passam por `authPreHandler + withTenantContext`.
- Service usa `prismaBase` com `tenant_id` no `where` (multi-tenant manual + `findFirst`).
- Meta do extrato reusa `queryViewSaldosByContaIds` (single source of truth do JOIN tenant-safe).
- Nenhum `$queryRaw` novo em `services/movimentacoes.ts` — não precisa de allowlist ESLint adicional.

## Self-Check: PASSED

- `apps/api/src/services/movimentacoes.ts` existe — FOUND (TIPOS_MANUAIS + SINAL_BY_TIPO + lancar/softDelete/listarExtrato).
- `apps/api/src/routes/movimentacoes.ts` existe + registrado em `routes/index.ts` após `contasRoutes` — FOUND.
- `apps/api/src/lib/serialize-movimentacao.ts` existe — FOUND.
- `packages/shared/src/schemas/movimentacoes.ts` + `types/movimentacoes.ts` existem + re-exportados em `src/index.ts` — FOUND.
- 5 arquivos de teste (`movimentacao-create/soft-delete/extrato/saldo-view/cpm-medio`) existem — FOUND.
- Commit 2284a2f (Task 1 — schemas/types/service) — FOUND.
- Commit 72384bc (Task 2 — routes + 31 testes CRUD) — FOUND.
- Commit e1d0474 (Task 3 — 12 testes prova matemática) — FOUND.
- 205/205 tests passing — VERIFIED.

## Link para próximo plan

- **03-04** (Atualizar-saldo) consumirá `queryViewSaldosByContaIds` para comparar `saldo_informado` vs saldo derivado; quando divergir, instruirá cliente a chamar `POST /contas/:id/movimentacoes` com `ajuste_positivo`/`ajuste_negativo` (já implementados aqui). O contrato de `descricao obrigatória` para ajustes garante rastreabilidade da divergência no audit log.
