# Phase 3: Contas-Programa + Livro-Caixa - Context

**Gathered:** 2026-06-13
**Status:** Ready for planning
**Mode:** --auto (recommended defaults; rationale em DISCUSSION-LOG.md)

<domain>
## Phase Boundary

**Core value slice #1 — saldo de milhas rastreável.** Entrega `ContaPrograma` (programa por cliente) + `MovimentacaoMilha` (livro-caixa imutável, append-only) + view materializada `v_saldo_conta` (saldo = soma sinal × quantidade) + cálculo de **CPM médio** por conta (média ponderada das entradas), extrato paginado + conferência mensal manual de saldo com lembrete `saldo_mensal` automático.

**Regra inegociável do PRD §3:** saldo **NUNCA** é coluna editável; sempre derivado do livro-caixa. **Regra do Flávio:** saldo e CPM **isolados por conta_programa** — nunca consolidado entre programas do mesmo cliente.

**Fora do escopo:**
- Emissões (Fase 4) — vão consumir esta API para débito automático + snapshot de CPM.
- Transferências (Fase 5) — vão lançar pares de saída/entrada simultâneos.
- Clubes (Fase 5) — vão criar entradas via job mensal.
- Pontos a expirar (Fase 5) — entidade `Expiracao` + job; **PROG-05/06 foram movidos para Fase 5** por dependerem de infra de jobs.
- Job de lembretes/disparo (Fase 5/6).
- Portal cliente (Fase 6) — vai expor extrato read-only.

**Lembrete `saldo_mensal`:** Phase 3 GERA a row em `lembretes` (com `disparar_em = saldo_atualizado_em + 1 mês`), mas o **disparo** acontece em Fase 5/6 quando o job ficar pronto. Aqui já materializamos o registro para que o dashboard da Fase 6 consiga listar.

</domain>

<decisions>
## Implementation Decisions

### Esquema (estende Phase 1+2)

- **D-01:** Tabelas Prisma novas (PRD §4.4, §4.5): `ContaPrograma` (chamarei `conta_programa` no banco — snake_case via `@map`) e `MovimentacaoMilha`. Padrão Phase 1+2 mantido: UUID PK, `tenant_id NOT NULL`, `TIMESTAMPTZ`, auditoria (`created_by/at`, `updated_by/at`), soft-delete (`deleted_at/by`). `MovimentacaoMilha` é **append-only do ponto de vista lógico**: edição não permitida; deleção é soft com motivo obrigatório (LC-04).
- **D-02:** `ContaPrograma` campos PRD §4.4: `tenant_id`, `cliente_id` (FK), `programa` (varchar — sem enum hardcoded para não bloquear novos programas, mas com **seed list** sugerida no front), `tipo_programa` (enum: `aereo|banco|coalizao`), `numero_conta` (varchar opcional), `saldo_atualizado_em DATE` (data da última conferência manual), `proximo_lembrete_saldo DATE`, `status` (enum: `ativa|inativa`), soft-delete. **Unique constraint** `(tenant_id, cliente_id, programa, numero_conta) WHERE deleted_at IS NULL` via partial index na migration (mesmo padrão Phase 2 M-1: SEM `@@unique` no modelo, partial unique no SQL).
- **D-03:** `MovimentacaoMilha` campos PRD §4.5: `tenant_id`, `conta_programa_id` (FK), `data_movimento DATE`, `tipo` (enum 10 valores — listados em D-04), `quantidade BIGINT > 0`, `sinal SMALLINT IN (-1, 1)`, `custo_total_brl DECIMAL(12,2)` (default 0), `cpm_brl DECIMAL(10,4) GENERATED ALWAYS AS ((custo_total_brl / NULLIF(quantidade,0)) * 1000) STORED`, `referencia_tipo VARCHAR(30)`, `referencia_id UUID`, `descricao VARCHAR(255)`, `motivo_exclusao TEXT` (preenchido no soft-delete), soft-delete.
- **D-04:** Enum `MovimentacaoTipo` com EXATAMENTE 10 valores (PRD §4.5):
  - **Entradas (sinal=+1):** `entrada_transferencia`, `entrada_compra`, `entrada_compra_carrinho`, `entrada_clube`, `entrada_bonus`
  - **Saídas (sinal=-1):** `saida_emissao`, `saida_transferencia`, `saida_expiracao`
  - **Ajustes:** `ajuste_positivo` (sinal=+1), `ajuste_negativo` (sinal=-1)
  - Phase 3 expõe via API manual **apenas** lançamentos do tipo `entrada_compra`, `ajuste_positivo`, `ajuste_negativo`. Os outros tipos são reservados para serem lançados por Fases 4/5 automaticamente (`saida_emissao` por Fase 4; `entrada_transferencia`/`saida_transferencia`/`entrada_compra_carrinho`/`entrada_clube`/`entrada_bonus`/`saida_expiracao` por Fase 5). Backend valida que POST manual só aceita esses 3 tipos.
- **D-05:** **View Postgres** `v_saldo_conta` (criada via migration SQL — não Prisma):
  ```sql
  CREATE VIEW v_saldo_conta AS
  SELECT conta_programa_id,
         SUM(quantidade * sinal)::BIGINT AS saldo,
         SUM(CASE WHEN sinal = 1 THEN custo_total_brl ELSE 0 END)::DECIMAL(14,2) AS custo_acumulado_entradas,
         SUM(CASE WHEN sinal = 1 THEN quantidade ELSE 0 END)::BIGINT AS milhas_acumuladas_entradas,
         MAX(data_movimento) AS data_ultima_movimentacao
  FROM movimentacao_milha
  WHERE deleted_at IS NULL
  GROUP BY conta_programa_id;
  ```
  Saldo + CPM médio (computado em SELECT: `(custo_acumulado_entradas / milhas_acumuladas_entradas) * 1000` quando milhas_acumuladas > 0, senão 0) — sempre derivado, nunca persistido.
- **D-06:** **NÃO materializar a view nesta fase.** Performance suficiente até dezenas de milhares de movimentações por conta (uso operacional típico). Materializar (mat-view ou tabela cache) só se algum benchmark mostrar gargalo — registrar como deferred.
- **D-07:** Indexes (PRD §4.5):
  - `CREATE INDEX idx_mov_conta_data ON movimentacao_milha(conta_programa_id, data_movimento DESC) WHERE deleted_at IS NULL;` (extrato eficiente)
  - `CREATE INDEX idx_mov_referencia ON movimentacao_milha(referencia_tipo, referencia_id);` (Fase 4/5 buscar movs de uma emissão/transferência)
  - `CREATE INDEX idx_conta_cliente ON conta_programa(cliente_id) WHERE deleted_at IS NULL;`
  - `CREATE INDEX idx_conta_lembrete ON conta_programa(proximo_lembrete_saldo) WHERE deleted_at IS NULL AND status='ativa';` (dashboard "saldo desatualizado")
- **D-08:** TENANT_SCOPED_MODELS estendido com `contaPrograma` e `movimentacaoMilha`. View `v_saldo_conta` é consultada via `prisma.$queryRaw\`SELECT ... FROM v_saldo_conta WHERE conta_programa_id IN (...)\`` + filtro tenant garantido via subquery `INNER JOIN conta_programa cp ON cp.id = v.conta_programa_id WHERE cp.tenant_id = $1` — **adicionar a ESLint rule allowlist** `apps/api/src/services/contas.ts` justamente para isso (tenant filter via JOIN, não WHERE direto no view).

### Endpoints (PRD §5)

- **D-09:** Rotas autenticadas:
  - `POST   /api/v1/clientes/:clienteId/contas` — cria conta_programa. Audit `conta_programa_created`.
  - `GET    /api/v1/clientes/:clienteId/contas` — lista (com saldo + CPM derivados via JOIN com v_saldo_conta). **Sem endpoint que agregue saldo cross-cliente cross-programa** (regra do Flávio).
  - `GET    /api/v1/contas/:id` — detail com saldo + CPM atuais + `saldo_atualizado_em` + flag `precisa_conferir` (true se `proximo_lembrete_saldo <= hoje`).
  - `PATCH  /api/v1/contas/:id` — partial update (programa, tipo_programa, numero_conta, status). NÃO permite alterar `saldo_atualizado_em` ou `proximo_lembrete_saldo` aqui.
  - `DELETE /api/v1/contas/:id` — soft-delete. Bloqueia se houver movimentações ativas (409 `CONTA_HAS_MOVIMENTACOES`). Admin pode forçar via `?force=true` (audit log especial). MVP: bloqueio direto, sem force (defere para Fase 5/6 se reclamarem).
  - `POST   /api/v1/contas/:id/movimentacoes` — lança movimentação manual. Body Zod: `data_movimento`, `tipo` (apenas `entrada_compra|ajuste_positivo|ajuste_negativo`), `quantidade`, `custo_total_brl` (opcional, default 0; obrigatório para `entrada_compra`), `descricao`. Sinal é derivado do tipo no service (não vem do client). Audit `movimentacao_created`.
  - `GET    /api/v1/contas/:id/extrato?tipo=&from=&to=&page=&pageSize=` — paginated, ordenado por `data_movimento DESC, created_at DESC`. Cada linha tem `cpm_brl` (linha) + envelope inclui `cpm_medio_brl` da conta no `meta`.
  - `DELETE /api/v1/movimentacoes/:id` — soft-delete. **Motivo obrigatório** no body `{ motivo: string (min 10 chars) }` — sem motivo retorna 400 `MOTIVO_REQUIRED`. Audit `movimentacao_archived` com motivo no payload. Saldo derivado atualizado automaticamente (próxima leitura da view).
  - `POST   /api/v1/contas/:id/atualizar-saldo` — conferência manual. Body: `{ saldo_informado: number, data: ISO date }`. Compara com saldo derivado:
    - **Igual** → atualiza `saldo_atualizado_em = data` e `proximo_lembrete_saldo = data + 1 month`. Audit `saldo_confirmado`. Cria/atualiza row em `lembretes` (entidade_tipo=`conta_programa`, tipo=`saldo_mensal`, disparar_em=proximo_lembrete_saldo). Retorna `{ status: 'igual' }`.
    - **Diferente** → retorna 400 `SALDO_DIVERGENTE` com `{ saldo_calculado, saldo_informado, diferenca }`. Cliente deve chamar `POST /contas/:id/movimentacoes` com tipo `ajuste_positivo` ou `ajuste_negativo` (quantidade = |diferenca|, descrição obrigatória). Depois pode retentar `atualizar-saldo` e dará igual. Audit `saldo_divergencia_detectada`.

### Tabela `lembretes` (placeholder Phase 3, motor em Fase 5/6)

- **D-10:** **Criar a tabela `lembretes`** nesta fase (PRD §4.12) — schema mínimo para receber rows de `saldo_mensal` agora e os outros tipos (checkin, pontos_expirar, etc.) em fases seguintes. Campos: `id UUID PK`, `tenant_id`, `tipo` (varchar, sem enum hardcoded — extensível por fases futuras), `entidade_tipo` (varchar), `entidade_id UUID`, `cliente_id UUID NULL`, `disparar_em TIMESTAMPTZ`, `canal` (enum: `painel|email|whatsapp`, default `painel`), `status` (enum: `pendente|disparado|resolvido|ignorado`, default `pendente`), `mensagem VARCHAR(255)`. Index `(tenant_id, status, disparar_em)`. **Sem job nesta fase** — só inserção pelo backend e leitura por endpoints futuros.
- **D-11:** Endpoint `GET /api/v1/lembretes?status=pendente` — preview MVP (dashboard Fase 6 vai consumir). Phase 3 já popula com rows de `saldo_mensal`. Outros tipos: vazios por enquanto.

### Regras de negócio

- **D-12:** Lançamento manual com `entrada_compra`: `custo_total_brl` obrigatório. Backend recusa `entrada_compra` sem custo (400 `CUSTO_REQUIRED`).
- **D-13:** Lançamento com `ajuste_positivo`/`ajuste_negativo`: `custo_total_brl` opcional (default 0 — ajustes geralmente são correção sem custo). Quando preenchido, entra no cálculo de CPM normalmente.
- **D-14:** **CPM médio da conta** (PRD §6.2): cálculo na view via SELECT, NÃO column generated. Saídas NÃO alteram CPM. Entradas sem custo (custo_total_brl=0) **diluem** o CPM — comportamento desejado por design (bônus barateia milheiro).
- **D-15:** Soft-delete de movimentação reflete imediatamente no saldo (view re-agrega). Audit log mantém referência ao motivo + valor original. Sem hard-delete jamais.
- **D-16:** Cross-tenant block via tenant middleware existente — confirma com test que `prisma.movimentacaoMilha.findFirst()` no contexto do tenant errado retorna null.
- **D-17:** Status da conta (`ativa|inativa`): inativa **não** bloqueia leitura, mas bloqueia POST `/movimentacoes` (400 `CONTA_INATIVA`). Útil para gestor parar fluxo sem deletar histórico.

### Frontend (Huashu)

- **D-18:** Páginas autenticadas novas em `apps/web/src/features/`:
  - `clientes/ClienteDetailPage.tsx` — **adicionar tab "Programas"** ao lado de Dados/Passageiros/Timeline. Tab lista contas_programa do cliente com saldo + CPM. Botão "Cadastrar programa" abre `<ProgramaFormModal>`.
  - `contas/ContaDetailPage.tsx` (rota `/contas/:id`) — cabeçalho com saldo + CPM médio + `precisa_conferir` badge. Tabs: **Extrato** (DataTable de movimentações filtravél por tipo + período), **Detalhes** (editar conta, ativar/inativar). Botões: "Lançar movimentação", "Atualizar saldo".
  - `<MovimentacaoFormModal>` — form que entende os 3 tipos manuais e valida campos correspondentes (entrada_compra requer custo).
  - `<AtualizarSaldoModal>` — fluxo 2 passos: 1) informa saldo, 2) se divergir, mostra diff e botão "Lançar ajuste" que abre MovimentacaoFormModal pré-preenchido com tipo + quantidade.
  - `<ProgramaFormModal>` — create/edit conta_programa.
- **D-19:** Reusar primitivos Fase 2 (DataTable, Form, FormField, Modal, Badge, MaskedInput). **NÃO criar primitivos novos nesta fase** — economizar tempo. Se faltar algo (ex: input numérico formatado pt-BR), criar inline na feature/.
- **D-20:** Dashboard sidebar (extensão): adicionar contador "Contas a conferir" (rows com `precisa_conferir=true` no tenant). Implementação simples: query `GET /contas?precisa_conferir=true&count_only=true`.

### Seed list de programas (front)

- **D-21:** Lista sugerida (dropdown autocomplete, mas free text permitido): **Aéreos** — Smiles, LATAM Pass, TudoAzul, TAP Miles&Go, AAdvantage, Connect Miles, LifeMiles, Iberia Plus, Flying Blue. **Banco** — Livelo, Esfera, MaxMilhas (carrinho), Iupp. **Coalizão** — Dotz. Lista em `packages/shared/src/programas.ts` para reuso em onboarding (Fase 2 já captura lista declarada — agora fechamos o loop). Free text aceito para programas exóticos.

### Cross-cutting (sem regressão Fase 1/2)

- **D-22:** Tenant middleware, envelope, audit, pino redact, encryptPII, JWT — reusar sem mudança.
- **D-23:** Logger redact: adicionar `*.numero_conta` à lista de redact (pode ser sensível em alguns programas; mascarar em logs por padrão).
- **D-24:** Novos audit actions: `conta_programa_created`, `conta_programa_updated`, `conta_programa_archived`, `movimentacao_created`, `movimentacao_archived`, `saldo_confirmado`, `saldo_divergencia_detectada`.

### Tests

- **D-25:** Integration:
  - `contas-crud.test.ts` — CRUD happy + soft-delete bloqueado com movs ativas.
  - `movimentacao-create.test.ts` — POST manual com cada tipo permitido, validação de campos, sinal derivado do tipo.
  - `movimentacao-soft-delete.test.ts` — motivo obrigatório, saldo recalcula.
  - `saldo-view.test.ts` — fundamento: cria 5 entradas + 2 saídas, view retorna soma correta; deleta uma movimentação, view atualiza; CPM ponderado correto; saldo isolado por conta_programa.
  - `cpm-medio.test.ts` — sequência de entradas com custos diferentes + entradas sem custo + saídas; assert CPM médio sempre = `sum(custo)/sum(quantidade)*1000` apenas das entradas.
  - `extrato.test.ts` — pagination + filtros por tipo + período.
  - `atualizar-saldo.test.ts` — saldo igual → OK + lembrete renovado; saldo diferente → 400 com diff; após ajuste → retentar OK.
  - `cross-tenant.test.ts` — tenant B não vê contas/movs do tenant A; 403 + audit.
- **D-26:** Smoke `scripts/phase3-smoke.sh` estende phase2:
  - cria cliente (ou usa existente do smoke phase 2)
  - cria 2 contas (Smiles + Livelo)
  - lança entrada_compra na Smiles
  - extrato lista 1 movimentação com CPM correto
  - lança ajuste_positivo
  - saldo recalculado
  - atualizar-saldo com valor errado → 400; lançar ajuste; retentar → OK + lembrete row criada
  - tentar lançar `saida_emissao` manual → 400 INVALID_TIPO (reservado para Fase 4)
  - cross-tenant block em /contas e /movimentacoes
  - audit_logs coverage das 7 actions novas
  - assert `idade` ainda NÃO existe + Phase1PiiSmoke ainda gone (não regredir)
- **D-27:** CI YAML: adicionar job `phase3-smoke` (depende de api-test).

### Claude's Discretion

- Naming exato de arquivos, layout fino dos modais.
- Implementação do query do dashboard "Contas a conferir" (count_only flag ou endpoint separado).
- Decimal arithmetic: usar Prisma Decimal type ou number cuidando de precisão? **Recomendado: Decimal** (Prisma usa decimal.js sob o capô).
- Cabeçalho do extrato: exibir saldo do início do período + saldo final + delta? MVP: só saldo atual + CPM médio + count total. Histórico de saldo no tempo fica para um gráfico futuro.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Produto & Requisitos
- `PRD_Gestor_de_Milhas.md` §4.4 (contas_programa), §4.5 (movimentacoes_milhas — coração), §4.12 (lembretes), §5 (endpoints), §6.2 (CPM médio), §6.5 (controle mensal de saldo)
- `.planning/PROJECT.md` — Core Value (livro-caixa + economia), Constraints (saldo derivado)
- `.planning/REQUIREMENTS.md` — REQs cobertos: PROG-01..04, LC-01..07
- `.planning/ROADMAP.md` §"Phase 3" + §"Cross-Cutting Contracts"

### Fases anteriores (reusar — NÃO MODIFICAR sem necessidade)
- `.planning/phases/01-foundation-auth-slice/01-SKELETON.md`
- `.planning/phases/02-clientes-passageiros-onboarding/02-VERIFICATION.md`
- `apps/api/prisma/schema.prisma` (estender; Cliente FK)
- `apps/api/src/middleware/tenant.ts` (TENANT_SCOPED_MODELS extend)
- `apps/api/src/lib/audit.ts` (novas actions)
- `apps/api/src/lib/encryption.ts`, `cpf-hash.ts`, `logger.ts`
- `apps/api/src/services/clientes.ts` (pattern reference)
- `apps/api/src/routes/clientes.ts` (route pattern)
- `packages/shared/src/api-envelope.ts`, `packages/shared/src/schemas/clientes.ts` (Zod patterns)
- `packages/ui/src/components/*` (Modal, DataTable, Form, FormField, Badge, MaskedInput, Tabs)
- `apps/web/src/features/clientes/ClienteDetailPage.tsx` (adicionar tab Programas)
- `scripts/phase2-smoke.sh` (pattern para phase3-smoke)
- `eslint.config.mjs` + `packages/eslint-plugin-gestormilhas/` (allowlist para services/contas.ts por causa do JOIN com view)

### Design system
- `packages/ui/src/tokens.ts` (Huashu pinned)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **Tenant middleware**: auto-filtra contas/movimentações por tenant_id sem código extra.
- **encryptPII**: NÃO usado nesta fase — `numero_conta` é mascarado em logs (pino redact) mas armazenado plaintext (não classifica como PII LGPD; é credencial operacional não-sensível). Decisão pode ser revisitada depois.
- **audit() helper**: adicionar 7 novas constantes em `apps/api/src/lib/audit.ts`.
- **ApiResponse envelope + helpers**: usar em todos os endpoints novos. Para extrato com `meta` (cpm_medio_brl + saldo): considerar tipo `ApiResponse<ExtratoData> & { meta?: ExtratoMeta }` ou aninhar dentro de `data`. Recomendado: aninhar em `data.meta` + `data.items` (mesmo padrão de paginação).
- **UI primitives Fase 2 (DataTable, Form, Modal, etc.)**: cobrir 100% das telas Phase 3.
- **apiClient + refresh singleton**: reusar para `contas-api.ts` e `movimentacoes-api.ts`.

### Established Patterns
- Workspace monorepo: alterações em `packages/shared` exigem rebuild antes do front consumir.
- Decimal type: Prisma + Postgres NUMERIC(12,2). Manipular em TS via `Decimal` (já em dependências indiretas via Prisma); evitar `number` para somas financeiras.
- Smoke scripts: usar `walking-skeleton-smoke.sh` + `phase2-smoke.sh` como base; `phase3-smoke.sh` reusa setup e foca em assertions específicos.
- ESLint rule `no-prisma-raw-without-tenant-filter`: adicionar `apps/api/src/services/contas.ts` à allowlist (porque vai usar `$queryRaw` para JOIN com view).

### Integration Points
- Endpoints novos sob `/api/v1/clientes/:clienteId/contas` e `/api/v1/contas/:id/*` e `/api/v1/movimentacoes/:id`. Registrar em `routes/index.ts` (atenção a serialização entre planos da fase).
- Frontend: rotas novas `/contas/:id`. ClienteDetailPage adiciona tab Programas.
- Cross-fase: Fase 4 (Emissões) consumirá `POST /contas/:id/movimentacoes` internamente para `saida_emissao` (mas não pelo endpoint manual — service layer direto via `movimentacoesService.lancarSaidaEmissao()`).

</code_context>

<specifics>
## Specific Ideas

- **Saldo SEMPRE derivado** é a regra do PRD §3 e o motivo de existir desta fase. Qualquer tentativa do executor de criar coluna `saldo` em `conta_programa` é um BUG e deve ser pego em code review / verifier.
- **Isolamento por conta_programa**: nenhum endpoint pode retornar `SELECT SUM(saldo) FROM v_saldo_conta WHERE cliente_id = ?`. Regra do Flávio: programas têm custos diferentes, somar não faz sentido. Front mostra cards lado a lado.
- **Lembrete `saldo_mensal`** já materializado aqui (entidade `lembretes` criada), mas job de disparo é Fase 5/6. Quando o dashboard da Fase 6 ler `GET /lembretes?status=pendente`, vai ver rows desta fase + outras.
- **Não criar `Expiracao`** nesta fase — está em PROG-05/06 e foi explicitamente reservado para Fase 5 (junto com infra de jobs). Manter foco no livro-caixa puro.
- O usuário pediu "verificação cruzada" — adicionar test que cria 2 contas do mesmo cliente, lança movs em ambas, e assert `saldo(A) ≠ saldo(B)` + nenhum endpoint somar.
- ESLint rule custom (`no-prisma-raw-without-tenant-filter`) precisa de allowlist pra o service de contas — documentar EXATAMENTE qual o JOIN seguro (`INNER JOIN conta_programa cp ON cp.id = ... WHERE cp.tenant_id = $tenant`).

</specifics>

<deferred>
## Deferred Ideas

- **Materializar `v_saldo_conta`** (MATERIALIZED VIEW + REFRESH agendado) — só quando benchmarks mostrarem gargalo. MVP roda direto.
- **Gráfico de saldo no tempo** — interessante para portal cliente; Phase 6 ou pós-MVP.
- **Bulk import de movimentações via CSV** — útil pra migração de Notion/planilha; pós-MVP (PRD §15.2 ponto 4).
- **Edição de movimentação** (hoje só soft-delete + relançar) — UX pode reclamar; defer até gestor piloto pedir.
- **Custo mascarado por tenant_config** (PRD §7 nota) — Phase 6 quando portal estiver pronto.
- **Expiração de pontos (`Expiracao` + lembretes D-60/30/7 + job)** — PROG-05/06 explicitamente movidos para Fase 5.
- **Audit trail de leitura de saldo/extrato** (quem viu o quê) — pós-MVP.
- **Reorganização da tab "Programas"** dentro do ClienteDetailPage como página dedicada `/clientes/:id/programas` — se sobrecarregar visualmente, mover; senão tab tá OK.
- **Endpoint público `/public/portal/:token/extrato`** (saldo + extrato sem CPM) — Phase 6 quando portal cliente entrar.

</deferred>

---

*Phase: 3-Contas-Programa + Livro-Caixa*
*Context gathered: 2026-06-13*
