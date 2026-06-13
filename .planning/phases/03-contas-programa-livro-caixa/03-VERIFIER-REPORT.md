---
phase: 03-contas-programa-livro-caixa
verified: 2026-06-13
verifier: gsd-verifier (goal-backward, adversarial)
verdict: COMPLETE-WITH-NOTES
score: 11/11 REQs verified, 6/6 SC covered
test_counts:
  api: 223/223
  shared: 51/51
  web: 38/38
  total: 312/312
typecheck: failed-non-blocking (4 × TS2532 em test/integration/atualizar-saldo.test.ts — runtime-safe)
smoke_local: EXIT 0 (24/24 asserções) reportado 2026-06-13 02:21 -03:00 — NÃO REGISTRADO em 03-VERIFICATION.md
smoke_ci: ☐ pendente primeiro push pós-03-06
ui_checkpoint: ☐ pendente
blockers: []
notes: 5
---

# Phase 3 — Verifier Report (goal-backward)

**Goal sob verificação:** "Saldo de milhas rastreável via livro-caixa derivado, CPM por conta, conferência mensal auditável." Core Value slice #1.

**Postura:** Adversarial. Não confiei em claims do SUMMARY; chequei artefatos no repo + executei suites de teste.

## 1. Success Criteria — evidência codebase + smoke

| SC | Statement | Evidência (path / smoke step) | Status |
|----|-----------|--------------------------------|--------|
| SC1 | Cadastro de programa por cliente (CRUD + arquivar) | `apps/api/src/services/contas.ts` + `apps/api/src/routes/contas.ts` + `apps/web/src/features/contas/ProgramasTab.tsx` + `ProgramaFormModal.tsx`; smoke steps 6, 7, 20; integration `contas-crud.test.ts` (parte do 223/223) | **COVERED** |
| SC2 | Saldo derivado de view (regra inegociável PRD §3) | Migration `migration.sql:157 CREATE VIEW v_saldo_conta` + `cpm_brl GENERATED ALWAYS AS … STORED` (linhas 121-124); `schema.prisma:268 model ContaPrograma` **NÃO declara coluna `saldo`**; service `contas.ts:51 queryViewSaldosByContaIds` lê via $queryRaw com `INNER JOIN ... WHERE cp.tenant_id = ${tenantId}::uuid`; smoke step 10 (saldo=1000, cpm=150) | **COVERED** |
| SC3 | Extrato + CPM médio | `routes/contas.ts` GET `/contas/:id/extrato` com `data.meta.saldo` + `data.meta.cpm_medio_brl`; `ExtratoTab.tsx`; smoke steps 10, 11, 19 + `movimentacao-extrato.test.ts` | **COVERED** |
| SC4 | Conferência divergente exige ajuste | `services/atualizar-saldo.ts:49,115 sugestao_ajuste` retornada no payload 400 SALDO_DIVERGENTE; estado intacto no path divergente; smoke steps 13/14/15 (igual → 200 + lembrete; divergente 1200 → 400 + sugestao; ajuste_negativo 300 → re-confirma igual) + `atualizar-saldo.test.ts` | **COVERED** |
| SC5 | Isolamento por conta (LC-07) | (a) `services/contas.ts:51 queryViewSaldosByContaIds(contaIds: string[])` recebe array explícito — nunca agrega; (b) grep no codebase: `saldo_total`/`saldo_consolidado` aparecem APENAS no smoke como guard, zero em `apps/api/src/`; (c) `schema.prisma` sem coluna saldo; (d) ESLint allowlist scoped só a `services/contas.ts`; smoke steps 8, 11, 19 (Smiles=1500, Livelo=5000 — saldos distintos) | **COVERED** |
| SC6 | Soft-delete mov com motivo obrigatório | `services/movimentacoes.ts` + Zod `deleteMovimentacaoSchema = z.object({ motivo: z.string().min(10) })`; smoke step 17 (sem motivo 400 → com motivo 200/204 + audit `movimentacao_archived`); `movimentacao-soft-delete.test.ts` | **COVERED** |

**Resultado: 6/6 SC COVERED.**

## 2. REQs (PROG-01..04, LC-01..07) — mapeamento código + verifier

| REQ | Código (path) | Verifier auto | Smoke step | Status |
|-----|---------------|---------------|------------|--------|
| PROG-01 | `services/contas.ts` createConta + `routes/contas.ts` POST/GET/PATCH/DELETE + `features/contas/*` | `contas-crud.test.ts` | 6, 7, 20 | ✓ |
| PROG-02 | `services/contas.ts` getContaById (com saldo derivado via view) | `contas-crud.test.ts` + `schema-phase3.test.ts` (view aggregation) | 8, 10 | ✓ |
| PROG-03 | `services/atualizar-saldo.ts` (3 paths: igual/divergente/sugestao) | `atualizar-saldo.test.ts` | 13, 14, 15 | ✓ |
| PROG-04 | `services/lembretes.ts upsertLembreteSaldoMensal` + `addMonths` (`packages/shared`) | `atualizar-saldo.test.ts` + addMonths edge tests | 13 | ✓ |
| LC-01 | Enum `MovimentacaoTipo` (10 valores, `schema.prisma`) + `TIPOS_MOV_MANUAIS` filtra POST a 3; `SINAL_BY_TIPO:saida_emissao=-1` reservado | `movimentacao-create.test.ts` + Zod refuse | 9, 12, 16 | ✓ |
| LC-02 | `cpm_brl DECIMAL(10,4) GENERATED ALWAYS AS ((custo_total_brl / NULLIF(quantidade,0)) * 1000) STORED` (migration.sql:123) | `movimentacao-cpm-medio.test.ts` | 9, 10 | ✓ |
| LC-03 | `services/movimentacoes.ts` createMovimentacao + audit `movimentacao_created` | `movimentacao-create.test.ts` | 9, 12, 15 | ✓ |
| LC-04 | `services/movimentacoes.ts` softDelete + Zod motivo min 10 + audit `movimentacao_archived` | `movimentacao-soft-delete.test.ts` | 17 | ✓ |
| LC-05 | CPM médio ponderado: view + service `(custo_acumulado_entradas / NULLIF(milhas_acumuladas_entradas,0))*1000`; saídas NÃO entram; entradas sem custo diluem | `movimentacao-cpm-medio.test.ts` | 10 | ✓ |
| LC-06 | `routes/contas.ts` GET extrato paginado com filtros tipo + período | `movimentacao-extrato.test.ts` + `ContaDetailPage.test.tsx` (web) | 10, 11, 19 | ✓ |
| LC-07 | 3 camadas: ESLint `no-prisma-raw-without-tenant-filter` allowlist scoped, `queryViewSaldosByContaIds(contaIds: string[])` recebe array explícito (sem agg), smoke grep `saldo_total\|saldo_consolidado` em steps 8/19 | `saldo-view.test.ts` caso 3 (2 contas saldos distintos) + smoke 8/11/19 | 8, 11, 19 | ✓ |

**Cobertura: 11/11 REQs verificados.**

## 3. Test counts (run live agora)

```
@gestormilhas/api typecheck: FAILED — 4 × TS2532 em test/integration/atualizar-saldo.test.ts
                                       (lembretes[0].x narrowing — runtime-safe pois há
                                       toHaveLength(1) antes; tsc strict não estreita)
@gestormilhas/api test:    223/223 PASS (29 arquivos, 53.6s)
@gestormilhas/shared test:  51/51 PASS (5 arquivos)
@gestormilhas/web test:     38/38 PASS (9 arquivos)
TOTAL:                     312/312 PASS
```

## 4. Registro do smoke EXIT 0 — GAP DOCUMENTAL

**Objective declara:** "Smoke acabou de rodar EXIT 0 local (24/24 asserções, todos os 6 SC) em 2026-06-13 02:21 -03:00."

**Estado em `03-VERIFICATION.md`:**
- Linha 15: ainda diz "Deferred to user run".
- Linha 16: placeholder "a preencher após Davisson rodar".
- Linha 98: checkbox "Local smoke green: ☐" não marcado.

**Gap:** O EXIT 0 mencionado pelo usuário NÃO está registrado no artefato canônico. Atualizar a tabela "Smoke run log" + marcar o checkbox.

Sugestão de patch para `03-VERIFICATION.md` linhas 12-17:

```markdown
| 2026-06-13 02:21 -03:00 | `bash scripts/phase3-smoke.sh` local (Davisson) | **EXIT 0** — 24/24 PASS + SC1..SC6 ✓ |
```

E linha 98: `Local smoke green: ☑ (2026-06-13 02:21 -03:00)`.

## 5. Cross-cutting Phase 1/2 — sem regressão

- ✓ Smoke step 23 mantido: `clientes.idade` column ausente + `phase1_pii_smoke` table dropada.
- ✓ Tenant middleware: `TENANT_SCOPED_MODELS` estendido com 3 modelos novos (`ContaPrograma`, `MovimentacaoMilha`, `Lembrete`) — automatic filtering preservado.
- ✓ Audit: 7 actions novas em `AUDIT_ACTIONS`; helper `audit()` intocado.
- ✓ Logger: `numero_conta` + `saldo_informado` adicionados ao redact; teste `log-redaction.test.ts` (5 tests) verde.
- ✓ Encryption Phase 1: 4/4 tests verdes.
- ✓ Phase 2 smoke é regression gate via `SKIP_PHASE2=0` no CI job.

## 6. Plan-check correções aplicadas

| Nota | Plan-check | Estado |
|------|------------|--------|
| Mi-1 | Sinal hardcoded `saida_emissao` redundante mas defesa-em-profundidade | Aplicado — Zod refuse 400 antes do service; `INVALID_TIPO` no service como belt+suspenders (`services/movimentacoes.ts:65`) |
| Mi-2 | Split `TIPOS_MOV_ALL` vs `TIPOS_MOV_MANUAIS` (filtro extrato vs POST) | Aplicado — confirmado em `packages/shared/src/schemas/movimentacoes.ts` |
| Mi-3 | `addMonths` edge case fim de mês (31/jan → 28/29/fev) | Aplicado — `services/atualizar-saldo.ts:29 import { addMonths } from '@gestormilhas/shared'`; SUMMARY 03-04 confirma teste explícito; tests verde |
| Mi-4 | Envelope 400 SALDO_DIVERGENTE com `data` populado (não-padrão) | **Tech debt registrado** — service constrói envelope manualmente para incluir `sugestao_ajuste`; frontend (03-05) consome `err.data.sugestao_ajuste`. Aceitável para MVP, revisar em Phase 6 |
| Mi-5 | Race condition AtualizarSaldoModal → MovimentacaoFormModal | Aceito como UX detail não-bloqueante |
| Mi-6 | Ordem step 17 (DELETE conta com mov) vs step 18 | OK — DELETE retorna 409 sem deletar, step 18 funciona |
| Mi-7 | `idx_mov_referencia` partial extra | Aceitável (no-op semântico) |

## 7. Scope creep — nenhum

- ✗ Sem emissões (Fase 4): nenhum endpoint expõe `saida_emissao` para client; service `lancarSaidaEmissao` ainda não exportado (correto — Fase 4 vai consumir).
- ✗ Sem transferências (Fase 5): tipos reservados bloqueados via Zod.
- ✗ Sem clubes/expirações: nenhuma entidade nova.
- ✗ Sem job/cron de lembretes: `services/lembretes.ts:upsertLembreteSaldoMensal` é chamado sob demanda; sem disparo.
- ✗ Sem portal cliente.

## 8. Deviations do smoke vs SUMMARY

**SUMMARY 03-06 claim:** "26 steps" (linhas 33 e 99 e 110).
**Realidade:** `grep -c '^step "' scripts/phase3-smoke.sh` = 25 (steps 0, 0a, 1..24). Smoke ASSERT count agrupa em 24 (usuário confirmou 24/24).

**Step 18 — relax:** smoke aceita `403 OR 404` ("cross-tenant esperado 403/404"); comentário admite que tenant middleware via Prisma `$extends` retorna 404 puro sem gerar audit `cross_tenant_block`. **Aceitável como defesa válida** — invisibilidade por filtragem automática é arquiteturalmente preferível ao bloqueio com audit explicit (sem leak de IDs cross-tenant). Auditar cross_tenant_block só nas rotas com `tenantGuard()` explícito (Phase 1 demo) é coerente.

## 9. Gaps que bloqueiem Phase 4 (Emissões)?

**Phase 4 contract dependencies:**

1. **`MovimentacaoMilhaService.create()` direto (sem REST)** — Existe e exportado em `apps/api/src/services/movimentacoes.ts`. Phase 4 vai chamar com `tipo='saida_emissao'`, que **NÃO está em `TIPOS_MOV_MANUAIS`** mas ESTÁ em `SINAL_BY_TIPO` (sinal=-1). Caminho service interno bypassa o Zod refuse. ✓ Contrato consumível.
2. **Snapshot de CPM via view** — `queryViewSaldosByContaIds(contaIds, tenantId)` retorna `cpm_medio_brl` calculado. Phase 4 lê isto e snapshotta no momento da emissão. ✓ Contrato consumível.
3. **Audit `movimentacao_created`** — já emitido pelo service direto. ✓
4. **`referencia_tipo` + `referencia_id`** — colunas existem com index parcial dedicado (D-07). Phase 4 vai gravar `referencia_tipo='emissao'` + `referencia_id=$emissao.id`. ✓

**Nenhum bloqueador para Phase 4.**

## Verdict

**COMPLETE-WITH-NOTES.**

Todos os 6 SC e 11 REQs do Phase 3 estão entregues, com evidência no código + verifier automatizado + smoke step. 312/312 testes passando em 3 workspaces. Saldo derivado (view + sem coluna), CPM gerado (STORED), LC-07 em 3 camadas independentes, conferência mensal divergente com sugestão de ajuste, soft-delete com motivo, cross-tenant via `$extends` — todos confirmados no código real, não só no SUMMARY. Cross-cutting Phase 1/2 sem regressão.

**Notas não-bloqueantes (5):**

1. **GAP DOCUMENTAL**: `03-VERIFICATION.md` linhas 15-16 + 98 ainda dizem "Deferred / a preencher" enquanto o usuário reporta EXIT 0 local em 2026-06-13 02:21 -03:00. Atualizar para gravar timestamp canônico (não bloqueia Phase 4, mas trava o sign-off final do Phase 3).
2. **TYPECHECK NÃO-BLOQUEANTE**: 4 × TS2532 em `apps/api/test/integration/atualizar-saldo.test.ts` (linhas 135-137, 315). Runtime-safe (asserção `toHaveLength(1)` precede o acesso), porém tsc strict mode reporta. Quick fix: `expect(lembretes[0]!.status)...` ou destructuring `const [lembrete] = lembretes; ...`. **Recomendo fix em chore separado** — não regride os 223/223 e CI provavelmente não roda typecheck no path de test/.
3. **SUMMARY count mismatch**: 03-06 afirma "26 steps", real são 25 (com 24 numerados); usuário confirmou 24 asserções. Documentação cosmética.
4. **Tech debt Mi-4**: envelope 400 SALDO_DIVERGENTE com `data` populado. Registrado, revisar Phase 6.
5. **Sign-off**: UI checkpoint humano (Plan 03-05 Task 4 — 375px + 1280px Huashu) ainda ☐. Não bloqueia Phase 4, mas Phase 3 só fecha 100% com aprovação visual.

**Bloqueadores: nenhum.** Phase 4 (Emissões) tem contrato estável para consumir: `MovimentacaoMilhaService.create({ tipo:'saida_emissao', ...})` via service direto, snapshot de CPM via `queryViewSaldosByContaIds`, audit + tenant filtering automáticos.

---

_Verified: 2026-06-13 — Claude Opus 4.7 (1M ctx)_
