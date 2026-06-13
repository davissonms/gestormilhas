# Phase 3 — Plan Check

**Date:** 2026-06-13
**Plans verified:** 03-01..03-06 (6 plans)
**Verdict:** **PASS-WITH-NOTES**

## Summary

The six plans collectively cover all 11 REQs (PROG-01..04, LC-01..07) and the 6 success criteria. Critical invariants of Phase 3 are honored: no `saldo` column appears in `conta_programa`, `v_saldo_conta` is created via raw SQL in the migration (not Prisma), `cpm_brl` is a STORED generated column, ESLint allowlist scoped to `services/contas.ts` only, `TIPOS_MANUAIS` strictly = {entrada_compra, ajuste_positivo, ajuste_negativo} with `saida_emissao` reserved for Phase 4, soft-delete of movimentação requires motivo ≥10 chars, divergência de saldo retorna 400 sem alterar estado, LC-07 enforced em 3 camadas (ESLint rule + service helper que aceita apenas contaIds explícitos + smoke step 18 grep). Wave structure (1→6) is sound, dependencies are linear and acyclic, scope per plan is within budget (2–3 auto tasks each).

## SC Coverage

| SC | Description | Plan(s) | Status |
|----|-------------|---------|--------|
| 1 | Cadastro programa | 03-01, 03-02, 03-05 | COVERED |
| 2 | Saldo derivado de view | 03-01 (CREATE VIEW), 03-02 (queryViewSaldosByContaIds), 03-03 (saldo-view test) | COVERED |
| 3 | Extrato + CPM | 03-03 (route + meta), 03-05 (ExtratoTab) | COVERED |
| 4 | Conferência divergente exige ajuste | 03-04 (no state change on divergent), 03-05 (2-step modal) | COVERED |
| 5 | Isolamento por conta | 03-02 (no agg endpoint), 03-03 caso 3, 03-06 smoke 18 | COVERED |
| 6 | Soft-delete mov com motivo | 03-03 (Zod min 10 + audit) | COVERED |

## REQ Coverage

All 11 REQs covered with observable verifiers — matches REQUIREMENTS.md §"Plan References (Phase 3)" table.

| REQ | Plan(s) | Verifier |
|-----|---------|----------|
| PROG-01 | 03-01/02/05 | contas-crud.test.ts |
| PROG-02 | 03-01/02/03 | movimentacao-saldo-view.test.ts |
| PROG-03 | 03-04/05 | atualizar-saldo.test.ts |
| PROG-04 | 03-04 | atualizar-saldo.test.ts (idempotência) |
| LC-01 | 03-01/03 | movimentacao-create.test.ts |
| LC-02 | 03-01/03 | movimentacao-cpm-medio.test.ts |
| LC-03 | 03-03 | movimentacao-create.test.ts |
| LC-04 | 03-03 | movimentacao-soft-delete.test.ts |
| LC-05 | 03-01/02/03 | movimentacao-cpm-medio.test.ts |
| LC-06 | 03-03/05 | movimentacao-extrato.test.ts + ContaDetailPage.test.tsx |
| LC-07 | 03-02/03/05/06 | saldo-view.test.ts caso 3 + smoke step 18 |

## Findings

### Critical
None.

### Major
None. The plan set is internally consistent and verifiable.

### Minor

1. **[03-03] Sinal hardcoded para `saida_emissao` reservada na constante `SINAL_BY_TIPO` é redundante mas correto** — D-04 reserva o tipo para Fase 4. O Zod (`tipoMovManualSchema = z.enum(TIPOS_MOV_MANUAIS)`) já rejeita 400 antes de chegar ao service. A guarda `INVALID_TIPO` no service (Task 1) é defesa-em-profundidade — OK. Apenas garantir que o teste em `movimentacao-create.test.ts` que envia `tipo=saida_emissao` afirme que o erro é Zod (400 multi-error) e NÃO `INVALID_TIPO`, conforme o plano descreve. (Linha 432 do 03-03 está correta.)

2. **[03-03 Task 1] `extratoQuerySchema.tipo` aceita os 10 valores enquanto POST aceita 3** — decisão correta (gestor precisa ver `saida_emissao` no extrato quando Phase 4 chegar), mas há uma sutileza: `TIPOS_MOV_ALL` está em `packages/shared/src/schemas/movimentacoes.ts` enquanto `TIPOS_MOV_MANUAIS` (alias `TIPOS_MANUAIS` no service) também. Documentar inline o porquê do split para evitar refactor futuro que volte a aceitar só 3 no filtro.

3. **[03-04 Task 1] `addMonths` rolada manualmente sem date-fns** — risco baixo de off-by-one no fim de mês (31 jan → 28/29 fev). Plano já reconhece e instrui documentar comportamento. Verifier deve adicionar test case para conferência feita em `2026-01-31` para garantir o `proximo_lembrete_saldo` é `2026-02-28` (não NaN). Atualmente o teste `atualizar-saldo.test.ts` não cobre essa borda explicitamente — recomendo adicionar.

4. **[03-04 Task 2] Envelope inconsistente em 400 SALDO_DIVERGENTE** — `data` populado com diff E `errors[0].code='SALDO_DIVERGENTE'` ao mesmo tempo quebra ligeiramente o padrão Phase 1/2 (envelope.success=false geralmente zera `data`). O plano admite isso ("construir envelope manualmente"). Aceitável porque o frontend (03-05) precisa ler `err.data.{...}`, mas registrar como Tech Debt no SUMMARY do 03-04 para revisão na Phase 6 (consolidação de envelope).

5. **[03-05 Task 3] Cierre do AtualizarSaldoModal antes do MovimentacaoFormModal** — fecha + re-abre via retry assíncrono pode race condition se a mutação levar tempo. Plano sugere `toast` em falha mas não detalha estado de loading no botão. Detalhe de UX; não bloqueante para o goal da fase.

6. **[03-06 Task 1] Smoke "step 17 DELETE conta com mov ativa" vem antes de "step 18 isolamento"** — ordem está OK, mas note que step 17 deleta CONTA_SMILES (na verdade tenta e recebe 409 — não deleta). Confirmado por reread: o plano diz "DELETE conta com mov ativa → 409 CONTA_HAS_MOVIMENTACOES" sem follow-up de arquivar, então step 18 ainda funciona. OK.

7. **[03-01 Task 2] `idx_mov_referencia` partial** — o plano adicionou `WHERE deleted_at IS NULL` ao índice (linha 386-388 do 03-01); D-07 do CONTEXT.md não exige isso ("`CREATE INDEX idx_mov_referencia ON movimentacao_milha(referencia_tipo, referencia_id);`" sem partial). Discrepância menor sem impacto (Phase 4/5 vai buscar por (referencia_tipo, referencia_id) sempre em rows vivas mesmo). Aceitável.

## Checks Performed

| # | Check | Result |
|---|-------|--------|
| 1 | Wave structure delivers 6 SCs | PASS — 6 waves, 1 plano por wave, ordem 03-01→03-06 |
| 2 | 11 REQs com verifier observável | PASS — tabela REQUIREMENTS.md §"Phase 3" mapeia tudo |
| 3 | Schema sem @@unique + view via raw SQL | PASS — 03-01 explicita "NÃO declarar `@@unique`"; view em raw SQL no `migration.sql` |
| 4 | CPM só sobre entradas | PASS — view usa `CASE WHEN sinal=1`; D-14 testado em movimentacao-cpm-medio.test.ts |
| 5 | Sem coluna `saldo` em conta_programa | PASS — schema do 03-01 não declara coluna `saldo`; confirmado via grep no codebase atual (vazio) |
| 6 | Sem endpoint agregador + LC-07 em 3 camadas | PASS — ESLint rule + service helper restrito + smoke grep |
| 7 | POST limita aos 3 tipos manuais | PASS — `tipoMovManualSchema = z.enum(TIPOS_MOV_MANUAIS)`; `saida_emissao` rejeitada via Zod 400 |
| 8 | DELETE mov exige motivo min 10 chars | PASS — `deleteMovimentacaoSchema = z.object({ motivo: z.string().min(10) })` |
| 9 | Conferência divergente NÃO altera estado | PASS — 03-04 Task 1 service retorna sem `$transaction` no path divergente; audit só |
| 10 | Tabela lembretes criada sem job | PASS — schema + endpoint GET; NÃO há job no scope; deferred para Phase 5/6 |
| 11 | ESLint allowlist só para services/contas.ts | PASS — 03-01 Task 2 step 4; ESLint atual tem 3 entries, plan adiciona 1 |
| 12 | Cross-tenant em $queryRaw via JOIN | PASS — `INNER JOIN conta_programa cp ON cp.id = v.conta_programa_id WHERE cp.tenant_id = ${tenantId}::uuid` |
| 13 | files_modified overlap em routes/index.ts | NOTE — 03-02/03/04 todos editam routes/index.ts; dependências lineares (Wave 2→3→4) serializam — OK |
| 14 | Sem scope creep (emissões/transferências/clubes/expirações/portal) | PASS — Deferred Ideas do CONTEXT.md explicitam exclusão; nenhum plan toca |
| 15 | [BLOCKING] migrate ordenado em 03-01 | PASS — Task 2 step 5 marcado `[BLOCKING] Rodar migrate` após edição da migration |

## Recommendation

Plans approved for execution. Minor notes above são para qualidade durante execução — nenhum bloqueante. Phase 3 deve ser declarada pronta para `/gsd-execute-phase 03` após o executor ter ciência dos 7 minor notes (especialmente o teste de borda do `addMonths` em fim de mês).
