# GestorMilhas

## What This Is

Plataforma SaaS multi-tenant para **gestão de clientes de milhas aéreas**: centraliza cadastro, saldos por programa, livro-caixa de milhas, emissões com cálculo automático de economia, transferências, clubes de assinatura, demandas operacionais e portal do cliente. Substitui o setup atual (Notion + planilhas + WhatsApp) usado por gestores/agências brasileiras de milhas.

Público-alvo: gestores e agências de milhas (tenants) e seus clientes finais (acesso somente-leitura via portal).

## Core Value

**Saldo de milhas rastreável + economia comprovada por emissão.** O livro-caixa de milhas é a única fonte de verdade do saldo, e cada emissão exibe quanto a gestão economizou vs. preço direto na cia. Se essas duas coisas funcionarem, o produto entrega valor — todo o resto é suporte.

## Requirements

### Validated

(Nenhuma ainda — entregar para validar)

### Active (Fase 1 — MVP, do PRD §2.1)

- [ ] **M1** — Clientes: cadastro completo, idade automática, histórico, formulário público de onboarding com pré-preenchimento
- [ ] **M2** — Passageiros: frequentes/familiares vinculados, reaproveitamento em emissões
- [ ] **M3** — Programas & Saldos: programas por cliente, saldo derivado, data da última atualização + lembrete mensal, pontos a expirar
- [ ] **M4** — Livro-caixa de milhas: toda movimentação registrada; saldo = soma do histórico (coração do sistema)
- [ ] **M5** — Emissões (core): registro completo, custo via CPM do lote, economia automática, localizador, lembrete de check-in 48h
- [ ] **M6** — Transferências: banco→cia e programa→programa com paridade, deságio, bônus %, previsão/confirmação de bônus, compra no carrinho
- [ ] **M7** — Clube (básico): cadastro, valor, mensal/anual, datas de renovação/cancelamento com lembrete, crédito mensal automático
- [ ] **M8** — Demandas (simplificado): tipos configuráveis, responsável, prazo, status (aberta/aguardando cliente/concluída/arquivada)
- [ ] **M9** — Portal do cliente: link de acesso, saldo consolidado e por programa, extrato, emissões, economia acumulada
- [ ] **M10** — Lembretes (motor básico): check-in 48h, atualização mensal de saldo, pontos a expirar, cancelamento de clube, aniversário, renovação — exibidos no painel

### Out of Scope (PRD §1.3)

- Integração automática com programas de fidelidade (leitura de saldo) — inviável por 2FA; entrada manual auditável é premissa do produto
- Scraping de promoções / radar de mercado — módulo futuro (PRD §14.4)
- Armazenamento de senhas em texto; cofre criptografado é Fase 3
- App mobile nativo — web responsivo cobre
- Emissão automática de passagens / busca de disponibilidade
- Pagamentos/split dentro da plataforma
- Notificações por e-mail/WhatsApp — Fase 2 (painel apenas no MVP)
- Viagens/hotsite, Cartões, Status na cia, Acessos, Relatório trimestral — Fase 2
- Cofre de credenciais, assinatura eletrônica, lookup de voo, API pública — Fase 3

## Context

- **Operação atual:** gestores usam Notion + planilhas + WhatsApp; gera retrabalho, saldo sem rastreabilidade, impossibilidade de provar economia, risco operacional (esquecimento de check-in, expirações).
- **Modelo comercial (não é requisito de software no MVP):** taxa de adesão ~R$ 10k + mensalidade ~R$ 1k por gestor assinante; meta de 10 clientes iniciais financiando o desenvolvimento. Venda antes da conclusão reforça MVP enxuto.
- **PRD:** [PRD_Gestor_de_Milhas.md](../PRD_Gestor_de_Milhas.md) v1.0 (Jun/2026), autores Davisson (produto) e Flávio Stephan (regras de negócio).
- **Design system:** [Huashu Design](https://github.com/alchaincyf/huashu-design) — estética opinativa, manter consistência visual em todas as páginas do produto.

## Constraints

- **Tech stack**: PostgreSQL + API REST `/api/v1/*` + frontend React TSX/Tailwind (PRD §3) — referência Traveos para isolamento multi-tenant.
- **Multi-tenancy**: isolamento por `tenant_id` em todas as tabelas + middleware. Falhas de isolamento = bloqueador crítico.
- **Saldo de milhas derivado**: NUNCA coluna editável; sempre resultado do livro-caixa (view/materializada). Regra inegociável.
- **Auditoria + soft-delete** em todas as tabelas (`created_at/by`, `updated_at/by`, `deleted_at/by`).
- **UUID** como PK; `TIMESTAMPTZ` para timestamps; default `America/Sao_Paulo`.
- **LGPD**: CPF/passaporte/nascimento mascarados em logs, criptografados at-rest. Senhas de programas NÃO armazenadas nas Fases 1 e 2.
- **Timeline**: MVP o mais rápido possível — produto vendido antes da conclusão, sem orçamento para over-engineering.
- **Design**: Huashu Design como sistema visual oficial — clonar/estudar antes de criar telas.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Livro-caixa como fonte de verdade do saldo | Rastreabilidade auditável; saldo nunca editável direto | — Pending |
| Multi-tenant por `tenant_id` + middleware (não schema-per-tenant) | Simplicidade operacional para gestores pequenos | — Pending |
| CPM por conta_programa, nunca consolidado entre programas | Regra de negócio do Flávio — cada programa tem custo próprio | — Pending |
| Check-in 48h (não 24h) | Margem para erro de conversão de fuso pela equipe | — Pending |
| Portal do cliente via token revogável (não login com senha) | MVP simples; opt-in de senha vira Fase 2 | — Pending |
| CPM/custo no portal configurável por tenant, default oculto | Alguns gestores lucram na compra; expor custo é decisão comercial | — Pending |
| Sem notificação externa no MVP (só painel) | E-mail/WhatsApp = Fase 2, fora do core MVP | — Pending |
| Huashu Design como design system | Definição do usuário; consistência visual em todo o produto | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-06-11 after initialization from PRD v1.0*
