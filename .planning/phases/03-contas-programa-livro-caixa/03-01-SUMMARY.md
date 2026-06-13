---
phase: 03
plan: 01
subsystem: schema + foundation
tags: [prisma, postgres, view, generated-column, partial-unique, tenant-isolation, audit]
requires:
  - Phase 1 + 2 schema + tenant middleware + audit + logger
provides:
  - models.ContaPrograma
  - models.MovimentacaoMilha
  - models.Lembrete
  - view.v_saldo_conta
  - generated.cpm_brl
  - partial_unique.conta_tenant_programa_numero_unique_alive
  - audit.AUDIT_ACTIONS (7 new)
  - shared.SEED_PROGRAMAS
  - eslint.allowlist apps/api/src/services/contas.ts
affects:
  - apps/api/src/middleware/tenant.ts (TENANT_SCOPED_MODELS extended)
  - apps/api/src/lib/audit.ts (constants exported)
  - apps/api/src/lib/logger.ts (numero_conta + saldo_informado redact)
  - eslint.config.mjs (allowFiles)
  - apps/api/test/helpers/test-db.ts (resetDb extended)
tech_stack:
  added: []
  patterns:
    - "GENERATED ALWAYS AS ... STORED for derived columns (cpm_brl)"
    - "Partial unique index via raw SQL (M-1 from Phase 2)"
    - "View aggregation filtering deleted_at IS NULL (saldo derivado)"
key_files:
  created:
    - apps/api/prisma/migrations/20260613000000_phase3_contas_programa_livro_caixa/migration.sql
    - apps/api/test/integration/schema-phase3.test.ts
    - packages/shared/src/programas.ts
  modified:
    - apps/api/prisma/schema.prisma
    - apps/api/src/middleware/tenant.ts
    - apps/api/src/lib/audit.ts
    - apps/api/src/lib/logger.ts
    - eslint.config.mjs
    - packages/shared/src/index.ts
    - apps/api/test/helpers/test-db.ts
decisions:
  - "cpm_brl: declarado nullable no schema.prisma + DROP/ADD GENERATED na migration raw SQL (Prisma não suporta GENERATED ALWAYS no DSL)"
  - "Partial unique COALESCE(numero_conta, '') — duas contas SEM numero_conta no mesmo (cliente, programa) colidem por design"
  - "Spurious user_tenant_email_unique recreation from migrate diff removed (Phase 1 partial functional index preserved)"
  - "Lembrete sem soft-delete: máquina-criada, status pendente|disparado|resolvido|ignorado é o ciclo de vida"
metrics:
  duration: "~12 min"
  completed: "2026-06-13"
  tasks: 2
  files_changed: 10
---

# Phase 3 Plan 01: Schema + Foundation Summary

**One-liner:** Phase 3 foundation — 3 Prisma models (ContaPrograma, MovimentacaoMilha, Lembrete) + CREATE VIEW v_saldo_conta + cpm_brl GENERATED STORED + partial unique + 5 partial indexes + tenant middleware/audit/logger/ESLint extensions + seed list de programas, sem regredir Phase 1+2 (137/137 testes verdes).

## What Shipped

### Schema (apps/api/prisma/schema.prisma)

- **5 enums:** TipoPrograma (aereo|banco|coalizao), StatusContaPrograma (ativa|inativa), MovimentacaoTipo (10 valores D-04), LembreteCanal (painel|email|whatsapp), LembreteStatus (pendente|disparado|resolvido|ignorado).
- **3 modelos:** ContaPrograma, MovimentacaoMilha, Lembrete — padrão UUID PK + tenant_id + TIMESTAMPTZ + auditoria + soft-delete (Lembrete sem updated_by; máquina-criado).
- **Back-relations** adicionadas em Tenant (contas_programa, movimentacoes, lembretes) e Cliente (contas_programa).
- **Comentário inline** explicita que partial unique está APENAS na migration raw SQL (padrão M-1).

### Migration (20260613000000_phase3_contas_programa_livro_caixa)

Gerada via `prisma migrate diff --from-url ... --to-schema-datamodel ... --script`, depois editada manualmente para:

1. **cpm_brl GENERATED STORED** — DROP da coluna nullable que Prisma criou + ADD `GENERATED ALWAYS AS ((custo_total_brl / NULLIF(quantidade, 0)) * 1000) STORED`.
2. **Partial unique** `conta_tenant_programa_numero_unique_alive` ON (tenant_id, cliente_id, programa, COALESCE(numero_conta, '')) WHERE deleted_at IS NULL. **Trade-off**: COALESCE força que duas contas SEM numero_conta no mesmo (cliente, programa) colidam — decisão MVP (gestor não deveria duplicar contas idênticas sem distinguir). Reentrância pós soft-delete preservada (test cobre).
3. **5 partial indexes D-07:** idx_mov_conta_data, idx_mov_referencia, idx_conta_cliente, idx_conta_lembrete, idx_lembretes_tenant_status_disparar.
4. **CREATE VIEW v_saldo_conta** com 5 colunas: conta_programa_id, saldo (BIGINT), custo_acumulado_entradas (DECIMAL 14,2), milhas_acumuladas_entradas (BIGINT), data_ultima_movimentacao (DATE). Filtra `deleted_at IS NULL`. CPM médio é computado no service via `(custo_acumulado_entradas / NULLIF(milhas_acumuladas_entradas, 0)) * 1000` (D-14).
5. **Removido o `CREATE UNIQUE INDEX "user_tenant_email_unique" ON "users"("tenant_id", "email")` proposto pelo diff** — era spurious; Phase 1's partial functional index `(tenant_id, LOWER(email)) WHERE deleted_at IS NULL` já cobre. Comentário explicativo deixado no SQL.

**`prisma migrate deploy` rodou idempotentemente; `prisma migrate status` indicaria `Database schema is up to date`.**

### Tenant middleware (apps/api/src/middleware/tenant.ts)

`TENANT_SCOPED_MODELS` estendido com `'ContaPrograma'`, `'MovimentacaoMilha'`, `'Lembrete'`. Cross-tenant `prisma.contaPrograma.findFirst()` em contexto de outro tenant agora retorna null automaticamente sem código de service.

### Audit (apps/api/src/lib/audit.ts)

`AUDIT_ACTIONS` exporta 7 constantes (D-24): CONTA_PROGRAMA_CREATED, CONTA_PROGRAMA_UPDATED, CONTA_PROGRAMA_ARCHIVED, MOVIMENTACAO_CREATED, MOVIMENTACAO_ARCHIVED, SALDO_CONFIRMADO, SALDO_DIVERGENCIA_DETECTADA. Função `audit()` intocada.

### Logger (apps/api/src/lib/logger.ts)

`REDACTED_FIELDS` ampliado: `numero_conta`, `*.numero_conta`, `saldo_informado`, `*.saldo_informado`. Defensivo contra leaks em POST /contas e POST /contas/:id/atualizar-saldo (Phase 03-02/04 vão usar).

### ESLint (eslint.config.mjs)

`@gestormilhas/no-prisma-raw-without-tenant-filter` allowFiles agora inclui `apps/api/src/services/contas.ts` com comentário inline explicando o JOIN tenant-safe contra `v_saldo_conta` que será implementado em Phase 03-02.

### Shared (packages/shared/src/programas.ts)

`SEED_PROGRAMAS: readonly SeedPrograma[]` com 14 programas D-21 (9 aéreos + 4 bancos + 1 coalizão) + tipo `TipoPrograma`. Reusável por web (form de criar conta) e onboarding (Phase 2 já captura lista).

## Tests

- **Antes:** 130 tests (Phase 1+2 baseline).
- **Depois:** 137 tests (+7 em schema-phase3.test.ts).
- **Coverage adicionada:**
  - cpm_brl rejeita INSERT explícito (Postgres "generated column").
  - cpm_brl auto-derived correto (25 BRL / 1000 milhas → 25 BRL/milheiro).
  - v_saldo_conta agrega 2 entradas + 1 saída corretamente (saldo=1200, custo=35).
  - v_saldo_conta filtra soft-delete (mov deletada não conta).
  - Partial unique bloqueia duplicação entre rows vivas.
  - Partial unique permite re-cadastro pós soft-delete.
  - 6 indexes parciais Phase 3 presentes em pg_indexes.

## Verification commands run

- `prisma validate` → schema valid.
- `prisma format` → no changes (formatted).
- `prisma migrate deploy` → 1 migration applied; idempotente em re-run.
- `prisma generate` → client gerado com 3 novos models acessíveis.
- `docker exec gestormilhas-db psql ... \dt` → 3 tabelas presentes.
- `docker exec gestormilhas-db psql ... \dv` → v_saldo_conta presente.
- `information_schema.columns.is_generated = 'ALWAYS'` para cpm_brl.
- `SELECT * FROM v_saldo_conta LIMIT 1` → retorna 0 rows (sem erro).
- `pnpm -r typecheck` → green.
- `pnpm -r lint` → 0 errors (6 warnings pre-existentes).
- `pnpm --filter @gestormilhas/api test` → 137/137 verde.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocker] Migration diff incluiu `user_tenant_email_unique` spurious**

- **Found during:** Task 2 — leitura do output `prisma migrate diff`.
- **Issue:** Prisma diff entre URL e schema propõe `CREATE UNIQUE INDEX "user_tenant_email_unique" ON "users"("tenant_id", "email")` porque o schema Phase 1 declara `@@unique([tenant_id, email])` que foi DROP'ado e substituído por partial functional em `20260612000001_lower_email_index`. Aplicar criaria índice duplicado (e regrediria a versão case-insensitive partial).
- **Fix:** Removida a linha da migration + comentário explicativo deixado.
- **Files:** apps/api/prisma/migrations/20260613000000_phase3_contas_programa_livro_caixa/migration.sql.
- **Commit:** 1c89efe.

**2. [Rule 3 - Blocker] resetDb não truncava tabelas Phase 3**

- **Found during:** Task 2 — primeira execução do schema-phase3.test.ts.
- **Issue:** TRUNCATE de `tenants CASCADE` cobriria, mas a ordem explicita o set de tables — adicionar Phase 3 antecipadamente evita inconsistências quando testes futuros não usarem CASCADE.
- **Fix:** `lembretes, movimentacao_milha, conta_programa` adicionados ao TRUNCATE.
- **Files:** apps/api/test/helpers/test-db.ts.
- **Commit:** 1c89efe.

**3. [Rule 1 - Bug] Test assertion strict demais em Decimal.toString()**

- **Found during:** Task 2 — schema-phase3.test.ts.
- **Issue:** Prisma Decimal stringifica '35' (não '35.00'). Assertion `.toBe('35.00')` falhou.
- **Fix:** Trocado para `Number(...) === 35`.
- **Files:** apps/api/test/integration/schema-phase3.test.ts.

Sem deviations de tipo Rule 4 (arquitetural). Plan executado essencialmente como escrito.

## Threat Flags

Nenhum.

## Self-Check: PASSED

- apps/api/prisma/schema.prisma exists, includes models — FOUND.
- apps/api/prisma/migrations/20260613000000_phase3_contas_programa_livro_caixa/migration.sql exists — FOUND.
- packages/shared/src/programas.ts exists — FOUND.
- apps/api/test/integration/schema-phase3.test.ts exists — FOUND.
- Commit b45c63e (Task 1) exists in git log — FOUND.
- Commit 1c89efe (Task 2) exists in git log — FOUND.
- v_saldo_conta visible in pg `\dv` — FOUND.
- cpm_brl `is_generated=ALWAYS` em information_schema — FOUND.
- 6 indexes parciais Phase 3 em pg_indexes — FOUND.
- 137/137 tests passing — VERIFIED.

## Trade-off Notes

- **Partial unique com COALESCE(numero_conta, '')**: força colisão entre duas contas SEM numero_conta no mesmo (cliente, programa). Decisão MVP (D-02 implícito). Se gestor precisar de 2 contas idênticas no mesmo programa sem distinguir, deve atribuir numero_conta. Re-avaliação possível pós-piloto.
- **View NÃO materializada (D-06)**: performance OK até dezenas de milhares de movs/conta. Re-avaliação quando benchmarks mostrarem gargalo.
