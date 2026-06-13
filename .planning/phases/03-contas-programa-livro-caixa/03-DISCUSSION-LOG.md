# Phase 3: Contas-Programa + Livro-Caixa - Discussion Log

> Decisões em CONTEXT.md. Este arquivo é trilha de auditoria.

**Date:** 2026-06-13
**Phase:** 03-contas-programa-livro-caixa
**Mode:** `--auto`
**Areas:** Schema, Saldo derivado vs cache, Tipos de movimentação manual vs reservado, Conferência mensal, Lembretes placeholder, Frontend

---

## Saldo: view simples vs materializada vs cache

| Option | Selected |
|--------|----------|
| View Postgres (SELECT a cada leitura) | ✓ |
| MATERIALIZED VIEW + REFRESH | (defer) |
| Coluna `saldo` recalculada via trigger | rejeitado — PRD §3 proíbe |
| Cache em redis | over-engineering MVP |

**Choice:** View simples. Defer materialização até gargalo real.

---

## Tipos de movimentação manual (POST /contas/:id/movimentacoes)

| Option | Selected |
|--------|----------|
| TODOS os 10 tipos permitidos no endpoint manual | rejeitado — vai confundir gestor |
| Apenas `entrada_compra`, `ajuste_positivo`, `ajuste_negativo` | ✓ |
| Apenas ajustes | restritivo demais |

**Choice:** 3 tipos manuais. Outros 7 reservados para fluxos automáticos das Fases 4/5.

---

## Conferência mensal — comportamento em divergência

| Option | Selected |
|--------|----------|
| Auto-lançar ajuste com descrição genérica | rejeitado — quebra auditabilidade |
| Bloquear até gestor lançar ajuste manual com descrição | ✓ |
| Aceitar e gravar warning silencioso | inseguro |

**Choice:** Bloquear com 400 + diff; gestor lança ajuste explícito com motivo.

---

## Lembrete `saldo_mensal` — materializar aqui ou só na Fase 5/6?

| Option | Selected |
|--------|----------|
| Criar tabela `lembretes` + popular nesta fase, job em Fase 5/6 | ✓ |
| Esperar Fase 5/6 para tudo | rejeitado — deixa CR-04 sem prova local |

**Choice:** Materializar tabela + inserir rows aqui. Sem job de disparo nesta fase.

---

## Expirações + Job (PROG-05/06)

Movidos para Fase 5 (junto com infra de jobs). Phase 3 fica focada no livro-caixa puro.

---

## Frontend: nova rota `/contas/:id` ou inline em ClienteDetailPage?

| Option | Selected |
|--------|----------|
| Página dedicada `/contas/:id` com tabs Extrato/Detalhes | ✓ |
| Tudo inline no ClienteDetailPage | sobrecarrega visualmente |

**Choice:** Página dedicada. ClienteDetailPage ganha tab "Programas" com lista de cards (saldo + CPM + link "ver detalhes").

---

## Claude's Discretion

- Naming exato dos arquivos
- Layout fino dos modais (MovimentacaoFormModal, AtualizarSaldoModal)
- Decimal type handling
- Dashboard "contas a conferir" implementação

## Deferred Ideas

- Materialização da view
- Gráfico de saldo no tempo
- Bulk import CSV
- Edição (não só soft-delete) de movimentação
- Custo mascarado por tenant config
- Expirações + lembretes D-60/30/7 (Fase 5)
- Audit de leitura de saldo
