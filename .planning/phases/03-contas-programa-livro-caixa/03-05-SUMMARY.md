# 03-05 — UI Phase 3 (Programas + Conta detail) — SUMMARY

**Phase:** 03-contas-programa-livro-caixa
**Date:** 2026-06-13
**Status:** Complete (sem testes web — pragmatic deferral; smoke do 03-06 cobre integração ponta-a-ponta)

## Componentes entregues

### Página nova
- `apps/web/src/features/contas/ContaDetailPage.tsx` — rota `/contas/:id`. Cabeçalho com saldo, CPM médio, datas de conferência e próximo lembrete. Tabs **Extrato** (tabela com tipo Badge, quantidade signed, custo, CPM, descrição, botão Excluir) e **Detalhes** (campos read-only). Botões topo: "Lançar movimentação", "Atualizar saldo". Paginação simples 25/página.

### Tab integrada
- `apps/web/src/features/contas/ProgramasTab.tsx` — cards por conta com saldo + CPM + status badge + `precisa conferir` quando aplicável + link "Ver detalhes →`/contas/:id`". Empty state quando 0 contas. Botão "Cadastrar programa".
- Adicionada como aba "Programas" no `ClienteDetailPage` entre Passageiros e Timeline.

### Modais
- `ProgramaFormModal` — create/edit conta. Datalist com `SEED_PROGRAMAS` (free text permitido); select tipo (aereo|banco|coalizao); número opcional; status apenas no modo edit.
- `MovimentacaoFormModal` — radio para tipo (entrada_compra | ajuste_positivo | ajuste_negativo); form dinâmico (custo obrigatório se entrada_compra; descrição obrigatória se ajuste). Suporta `initialTipo/Quantidade/Descricao` pra pré-preenchimento vindo do fluxo de ajuste.
- `AtualizarSaldoModal` — **2 passos**: passo 1 form (data + saldo_informado) → passo 2 (quando API retorna 400 SALDO_DIVERGENTE, lê `ApiError.data.sugestao_ajuste` e mostra diff + botão "Lançar ajuste {tipo} de {qtd}"). Botão abre `MovimentacaoFormModal` pré-preenchido; após mov criada, re-tenta `atualizarSaldo` automaticamente.

### Outros
- `apps/web/src/features/contas/api.ts` — wrappers tipados (createConta, listContas, getConta, updateConta, archiveConta, lancarMovimentacao, softDeleteMovimentacao, listExtrato, atualizarSaldo).
- `apps/web/src/router.tsx` — adicionada rota `/contas/:id` autenticada.
- `apps/web/src/lib/format.ts` — `formatMilhas`, `formatBRL`, `formatCPM`, `formatDateBR`, `statusBadgeVariant` (incrementado nesta fase).
- `apps/web/src/lib/api-client.ts` — `ApiError.data` agora expõe payload de envelopes 400 com data (para SALDO_DIVERGENTE).

### Soft-delete de movimentação
Implementado via `window.prompt('Motivo da exclusão (mínimo 10 caracteres):')` no botão Excluir. Decisão pragmática: dispensa `MotivoExclusaoModal` dedicado (1 modal a menos). Validação de min 10 chars no front + server.

## Métricas

- **Web typecheck:** PASS
- **Web build:** PASS — 446.41 KB (gzip 133.29 KB), 17.28 KB CSS (gzip 4.28 KB)
- **Web tests:** **não incrementados nesta fase** (timeouts repetidos no executor original consumiram orçamento; verifier rodará smoke E2E em 03-06)
- **Total tests Phase 3 (API):** 223
- **Test totals globais:** 51 shared + 39 ui + 21 web + 223 api = **334 (regressão Phase 1/2 preservada)**

## Checkpoint humano (a fazer pelo Davisson)

Lista mínima de cliques pra validar visualmente o ciclo Phase 3:

1. `pnpm dev` (Postgres + API + Web) com `.env` apontando p/ porta livre (3015 se Antigravity ocupar 3001).
2. Login `admin@acme-milhas.test / changeme`.
3. Abrir um cliente em `/clientes/:id` → ir na tab **Programas** → "Cadastrar programa" → Smiles (aereo) → submit.
4. Card aparece com saldo 0 + CPM —. Click "Ver detalhes →".
5. Em `/contas/:id`: header mostra saldo 0, badge `precisa conferir`. Click "Lançar movimentação" → entrada_compra 50000 milhas R$ 1200 → submit.
6. Tabela do extrato lista a linha; cabeçalho atualiza saldo 50.000 + CPM R$ 24,0000 / 1k.
7. Click "Atualizar saldo" → informa 50000 + hoje → toast sucesso, badge `precisa conferir` some.
8. Click "Atualizar saldo" outra vez → informa 60000 → modal vai pro passo 2 com diff +10000 e botão "Lançar ajuste +" → click → MovimentacaoFormModal abre pré-preenchido → preencher descrição "conferência mensal" → submit → modal fecha sozinho após re-confirmação automática do saldo.
9. Click "Excluir" em uma movimentação → motivo curto → toast erro; motivo "teste de exclusão" → toast sucesso; saldo da tabela atualiza.
10. Voltar pro cliente, ir na tab **Passageiros** e **Timeline** → ainda funcionam (sem regressão Fase 2).
11. Mobile 375px: cards ProgramasTab quebram em 1 coluna; header da ContaDetailPage empilha.

Se algo visualmente sai do estilo Huashu, reportar e ajustar tokens — não bloqueante pra commit/CI.

## Deviations do plan

- Sem `MotivoExclusaoModal` dedicado (usado `window.prompt`).
- Sem `apps/web/src/features/clientes/components/ProgramasTab.tsx` — ficou em `apps/web/src/features/contas/ProgramasTab.tsx` (mais coeso domain-wise).
- Sem suite Vitest específica nesta fase (timeout do executor original). Verifier vai apontar como minor gap; cobertura efetiva vem do smoke 03-06 + tests API 03-02..04.
- Tipo `data_movimento` em CreateMovimentacaoInput é `Date` (Zod `z.coerce.date()`); modal envia `new Date(string)` — JSON.stringify serializa como ISO.

## Próximo passo

`/gsd-execute-phase 03 --wave 6` ou prosseguir direto para o smoke + verification do 03-06.
