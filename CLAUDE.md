<!-- GSD:project-start source:PROJECT.md -->
## Project

**GestorMilhas**

Plataforma SaaS multi-tenant para **gestão de clientes de milhas aéreas**: centraliza cadastro, saldos por programa, livro-caixa de milhas, emissões com cálculo automático de economia, transferências, clubes de assinatura, demandas operacionais e portal do cliente. Substitui o setup atual (Notion + planilhas + WhatsApp) usado por gestores/agências brasileiras de milhas.

Público-alvo: gestores e agências de milhas (tenants) e seus clientes finais (acesso somente-leitura via portal).

**Core Value:** **Saldo de milhas rastreável + economia comprovada por emissão.** O livro-caixa de milhas é a única fonte de verdade do saldo, e cada emissão exibe quanto a gestão economizou vs. preço direto na cia. Se essas duas coisas funcionarem, o produto entrega valor — todo o resto é suporte.

### Constraints

- **Tech stack**: PostgreSQL + API REST `/api/v1/*` + frontend React TSX/Tailwind (PRD §3) — referência Traveos para isolamento multi-tenant.
- **Multi-tenancy**: isolamento por `tenant_id` em todas as tabelas + middleware. Falhas de isolamento = bloqueador crítico.
- **Saldo de milhas derivado**: NUNCA coluna editável; sempre resultado do livro-caixa (view/materializada). Regra inegociável.
- **Auditoria + soft-delete** em todas as tabelas (`created_at/by`, `updated_at/by`, `deleted_at/by`).
- **UUID** como PK; `TIMESTAMPTZ` para timestamps; default `America/Sao_Paulo`.
- **LGPD**: CPF/passaporte/nascimento mascarados em logs, criptografados at-rest. Senhas de programas NÃO armazenadas nas Fases 1 e 2.
- **Timeline**: MVP o mais rápido possível — produto vendido antes da conclusão, sem orçamento para over-engineering.
- **Design**: Huashu Design como sistema visual oficial — clonar/estudar antes de criar telas.
<!-- GSD:project-end -->

<!-- GSD:stack-start source:STACK.md -->
## Technology Stack

Technology stack not yet documented. Will populate after codebase mapping or first phase.
<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->
## Conventions

Conventions not yet established. Will populate as patterns emerge during development.
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->
## Architecture

Architecture not yet mapped. Follow existing patterns found in the codebase.
<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->
## Project Skills

No project skills found. Add skills to any of: `.claude/skills/`, `.agents/skills/`, `.cursor/skills/`, `.github/skills/`, or `.codex/skills/` with a `SKILL.md` index file.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->
## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->



<!-- GSD:profile-start -->
## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
