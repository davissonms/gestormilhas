---
phase: 03-contas-programa-livro-caixa
plan: 04
subsystem: api
tags: [conferencia-saldo, lembretes, livro-caixa, audit]
requires: [03-01, 03-02, 03-03]
provides: [POST /contas/:id/atualizar-saldo, GET /lembretes, addMonths helper]
affects: [services/contas, services/movimentacoes, AtualizarSaldoModal (03-05)]
tech-stack:
  added: []
  patterns: [endpoint envelope manual para SALDO_DIVERGENTE com data populado, $transaction abraçando update + upsert idempotente]
key-files:
  created:
    - packages/shared/src/dates.ts
    - packages/shared/src/__tests__/dates.test.ts
    - packages/shared/src/schemas/atualizar-saldo.ts
    - packages/shared/src/schemas/lembretes.ts
    - packages/shared/src/types/lembretes.ts
    - apps/api/src/services/atualizar-saldo.ts
    - apps/api/src/services/lembretes.ts
    - apps/api/src/routes/atualizar-saldo.ts
    - apps/api/src/routes/lembretes.ts
    - apps/api/test/integration/atualizar-saldo.test.ts
    - apps/api/test/integration/lembretes-list.test.ts
  modified:
    - packages/shared/src/index.ts
    - apps/api/src/routes/index.ts
decisions:
  - Envelope SALDO_DIVERGENTE quebra padrão (success:false + data populado) — registrado como Tech Debt da Phase 6 (M-#4 do plan-check); frontend (03-05) precisa do diff em `data`.
  - addMonths mora em @gestormilhas/shared (não date-fns) — também será usado em Phase 4/5 (renovação contrato, lembrete clube); clamp para último dia do mês destino.
  - upsertLembreteSaldoMensal sem unique constraint no banco — semântica polimórfica do campo `lembretes.tipo` torna unique inviável; idempotência via findFirst + update OR create, testada explicitamente.
metrics:
  duration: "~25 min"
  completed: "2026-06-13"
---

# Phase 03 Plan 04: Conferência Mensal de Saldo + Lembretes — Summary

Conferência manual mensal do saldo derivado (PROG-03) + materialização da tabela `lembretes` (PROG-04). Endpoint `POST /contas/:id/atualizar-saldo` compara saldo informado vs `v_saldo_conta`; igual atualiza conta+lembrete em `$transaction`, divergente registra audit sem alterar estado. Reconciliação exige ajuste explícito via `POST /movimentacoes` (03-03) para preservar trilha de auditoria limpa.

## What Shipped

**Endpoints (2 novos):**
- `POST /api/v1/contas/:id/atualizar-saldo` — body `{ saldo_informado: int, data: ISO date }`
  - 200 `{ status:'igual', saldo_calculado, saldo_informado, saldo_atualizado_em, proximo_lembrete_saldo }` quando bate
  - 400 `SALDO_DIVERGENTE` com `data: { saldo_calculado, saldo_informado, diferenca, sugestao_ajuste:{tipo,quantidade} }`
  - 400 `CONTA_INATIVA` quando conta status=inativa
  - 404 `NOT_FOUND` para conta inexistente / cross-tenant
- `GET /api/v1/lembretes?status&page&pageSize` — ordenado por `disparar_em ASC`

**Services:**
- `conferirSaldoManual` em `services/atualizar-saldo.ts` — orquestra view-read + comparação + $transaction
- `upsertLembreteSaldoMensal` + `listLembretes` em `services/lembretes.ts` — aceita `tx` opcional para participar de transação maior

**Shared:**
- `addMonths(date, n)` com clamp para último dia do mês destino
- `atualizarSaldoSchema`, `listLembretesQuerySchema`, `LembreteItem`

## Test Delta

Antes: 205 API tests + 42 shared = 247
Depois: **223 API tests + 51 shared = 274** (+27, sendo 18 API + 9 shared)

| Suite | Casos | O que prova |
|---|---|---|
| `apps/api/test/integration/atualizar-saldo.test.ts` | 12 | 200 igual + audit + lembrete; 400 divergente positivo/negativo com sugestão; pós-ajuste manual reconcilia; idempotência (2x → 1 lembrete); clamp 31/jan→28/fev; vazio; cross-tenant 404; CONTA_INATIVA; body inválido Zod |
| `apps/api/test/integration/lembretes-list.test.ts` | 6 | vazio; cross-tenant isolamento; filtro status=pendente + ordem ASC; paginação pageSize=1&page=2; 400 status inválido |
| `packages/shared/src/__tests__/dates.test.ts` | 9 | 31/jan→28/fev (2026); 31/jan→29/fev (2024 bissexto); 31/mar→30/abr; 30/dez→30/jan; 31/dez→31/jan (sem clamp); 15/jan→15/fev; preserva hora UTC; n negativo; overflow 12m |

Total green: 223 API tests, 51 shared tests.

## Key Decisions

1. **Envelope manual em SALDO_DIVERGENTE** — `success:false` + `data` populado quebra ligeiramente o padrão Phase 1/2 (envelope usual zera `data` quando errors!=null). Aceito porque o frontend 03-05 precisa ler diff direto de `err.data.{saldo_calculado, diferenca, sugestao_ajuste}` para abrir o modal de ajuste pré-populado. Plan-check M-#4 já registrou como Tech Debt da Phase 6.
2. **`addMonths` em shared (não date-fns)** — implementação ~50 linhas, sem dep nova, com clamp para fim de mês. Usado em Phase 3 e será reusado em Phase 4 (lembrete check-in) / Phase 5 (renovação clube). UTC-only para evitar DST drift.
3. **Lembrete upsert sem unique no banco** — `lembretes.tipo` é polimórfico (saldo_mensal, renovacao_clube, etc. terão semântica diferente em Fases 4-6). Idempotência via `findFirst + update OR create` no service; teste de idempotência cobre.
4. **`upsertLembreteSaldoMensal` aceita `tx`** — para participar do `$transaction` do `conferirSaldoManual` (atomicidade: update conta + upsert lembrete commit/rollback juntos). Audit fica fora da `$transaction` (D-20: audit nunca rola back).
5. **Service usa `prismaBase`** — bypass do `$extends` para writes (padrão `services/contas.ts`); filtragem tenant_id explícita no findFirst (defesa em profundidade T-03-15).

## Mi-#3 (plan-check 03-04) — Clamp Fim de Mês

Caso de borda do `addMonths` adicionado conforme nota do plan-check. Teste integrado em `atualizar-saldo.test.ts` (linha "clamp fim de mês") prova que conferência feita em `2026-01-31` produz `proximo_lembrete_saldo = 2026-02-28` (não NaN, não 03/03). 9 testes unitários em `packages/shared/src/__tests__/dates.test.ts` cobrem 31/jan→28/29 fev (não-bissexto + bissexto), 31/mar→30/abr, 31/dez→31/jan (sem clamp), n negativo, overflow de ano, preservação de hora UTC.

## Deviations from Plan

Nenhuma. Plano executado conforme escrito. Adições:
- **[Rule 2 — addMonths em shared]** O plan sugeria implementação inline com comentário. Movemos para `@gestormilhas/shared/dates.ts` porque (a) plan-check Mi-#3 pedia teste explícito do clamp e (b) o helper será reusado nas Fases 4-5. Sem ônus adicional.
- **[Rule 2 — `saldo_calculado` no payload de 200 igual]** Plan-check M-#4 menciona envelope inconsistente em 400; alinhamos o 200 retornando também `saldo_calculado` + `saldo_informado` para uniformidade do contrato; web UI 03-05 ficará livre para usar o mesmo shape em ambos os casos.

## Threat Coverage

| Threat | Status | Evidência |
|---|---|---|
| T-03-09 Tampering saldo_informado | mitigate ✓ | Confirmação só se `===`; nenhum estado muda em divergente |
| T-03-10 Repudiation divergência | mitigate ✓ | 400 + audit `saldo_divergencia_detectada`; estado intacto (testado) |
| T-03-11 Duplicação de lembrete | mitigate ✓ | Teste idempotência: 2x → COUNT=1 |
| T-03-12 ID disclosure cross-tenant | mitigate ✓ | Tenant A não vê lembretes de B (testado) |
| T-03-13 DoS paginação | mitigate ✓ | `pageSize.max(100)` no Zod |
| T-03-14 Bypass de POST /movimentacoes | mitigate ✓ | atualizar-saldo NUNCA insere mov; reconciliação testada via fluxo de 2 passos |
| T-03-15 Spoofing tenant em lembrete | mitigate ✓ | `tenantId` do contexto autenticado; filtrado em findFirst e injetado em create |

## Commits

- `960f0b7` feat(03-04): shared schemas + addMonths helper
- `30a36b0` feat(03-04): conferência mensal de saldo + GET /lembretes

## Next

03-05 — Web UI: tab Programas + ContaDetailPage + 3 modais (Programa, Movimentacao, AtualizarSaldo fluxo 2 passos consumindo o envelope de divergência desta plan). Checkpoint humano Huashu/375px.

## Self-Check: PASSED

Files verified:
- packages/shared/src/dates.ts ✓
- packages/shared/src/schemas/atualizar-saldo.ts ✓
- packages/shared/src/schemas/lembretes.ts ✓
- packages/shared/src/types/lembretes.ts ✓
- apps/api/src/services/atualizar-saldo.ts ✓
- apps/api/src/services/lembretes.ts ✓
- apps/api/src/routes/atualizar-saldo.ts ✓
- apps/api/src/routes/lembretes.ts ✓
- apps/api/test/integration/atualizar-saldo.test.ts ✓ (12 tests green)
- apps/api/test/integration/lembretes-list.test.ts ✓ (6 tests green)
- packages/shared/src/__tests__/dates.test.ts ✓ (9 tests green)

Commits verified: 960f0b7 ✓, 30a36b0 ✓.
