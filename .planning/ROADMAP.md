# ROADMAP — GestorMilhas (MVP / Fase 1)

**Project mode:** mvp (Vertical MVP — cada fase entrega capacidade end-to-end: DB + API + UI mínima)
**Granularity:** standard
**Phases:** 6
**Coverage:** 69/69 v1 requirements mapped
**Source of truth:** [PRD_Gestor_de_Milhas.md](../PRD_Gestor_de_Milhas.md) v1.0
**Design system:** [Huashu Design](https://github.com/alchaincyf/huashu-design)

---

## Cross-Cutting Contracts (decididos uma vez, referenciados por TODAS as fases)

Estes contratos são estabelecidos na Phase 1 e NÃO devem ser re-decididos nas fases subsequentes. Qualquer mudança requer transição de fase explícita.

| Contrato | Decisão | Estabelecido em |
|----------|---------|-----------------|
| **API base path** | `/api/v1/*` | Phase 1 |
| **Response envelope** | `{ success: bool, data: any, message: string, timestamp: ISO8601 }` | Phase 1 |
| **Autenticação** | `Authorization: Bearer {token}` (JWT por tenant) | Phase 1 |
| **Tenant isolation** | `tenant_id UUID` em TODA tabela + middleware injeta `tenant_id` em TODA query; cross-tenant retorna 403 + audit log | Phase 1 |
| **PK** | `UUID` (default `gen_random_uuid()`) | Phase 1 |
| **Timestamps** | `TIMESTAMPTZ`, exibição em `America/Sao_Paulo` | Phase 1 |
| **Auditoria** | `created_at/by`, `updated_at/by`, `deleted_at/by` em toda tabela | Phase 1 |
| **Soft-delete** | `deleted_at IS NULL` em toda query de listagem | Phase 1 |
| **Saldo de milhas** | SEMPRE derivado do livro-caixa (`v_saldo_conta`). NUNCA coluna editável. Regra inegociável. | Phase 3 |
| **CPM** | Por `conta_programa`, NUNCA consolidado entre programas (regra do Flávio) | Phase 3 |
| **Check-in** | Sempre 48h antes do voo (margem de fuso) | Phase 4 |
| **Design system** | Huashu Design tokens + componentes em TODAS as telas | Phase 1 |
| **LGPD** | CPF/passaporte/data_nascimento mascarados em logs, criptografados at-rest. Senhas de programa NUNCA armazenadas no MVP. | Phase 1 |
| **Audit log** | Toda criação/edição/exclusão de movimentação, emissão e ajuste vai para `audit_logs` | Phase 1 |

---

## Phases

- [x] **Phase 1: Foundation + Auth Slice** — Scaffolding (Postgres + API REST + React/TSX/Tailwind + Huashu Design) e fatia vertical que prova multi-tenant: login → lista vazia de clientes. ✓ Walking skeleton smoke green (see `phases/01-foundation-auth-slice/01-WALKING-SKELETON-PROOF.md`).
- [x] **Phase 2: Clientes + Passageiros + Onboarding** — Cadastro completo de clientes com timeline, passageiros vinculados e formulário público de onboarding com revisão.
- [x] **Phase 3: Contas-Programa + Livro-Caixa (core value #1)** — Coração do sistema: contas por programa, livro-caixa, saldo derivado (`v_saldo_conta`), CPM por conta, extrato, conferência mensal. ✓ 6/6 plans shipped; smoke E2E `scripts/phase3-smoke.sh` + CI job `phase3-smoke` + `03-VERIFICATION.md` cobrindo 11/11 REQs (PROG-01..04 + LC-01..07). Live smoke exit-0 pending Davisson local run.
- [ ] **Phase 4: Emissões (core value #2)** — Registro de emissão com snapshot de CPM, débito automático no livro-caixa, cálculo de economia e lembrete de check-in 48h.
- [ ] **Phase 5: Transferências + Clube + Expirações + Infra de Jobs** — Transferências com paridade/bônus/carrinho, clube com crédito automático mensal, expirações e toda a infra de jobs diários.
- [ ] **Phase 6: Demandas + Lembretes + Dashboard + Portal Cliente** — Fila de demandas, motor de lembretes (gerar + disparar), dashboard do gestor e portal read-only do cliente.

---

## Phase Details

### Phase 1: Foundation + Auth Slice
**Goal:** Gestor consegue se autenticar no sistema e ver sua própria área (lista vazia de clientes) com isolamento multi-tenant comprovado e Huashu Design aplicado.
**Mode:** mvp
**Depends on:** Nothing (first phase)
**Requirements:** CORE-01, CORE-02, CORE-03, UX-01, UX-02, SEC-01, SEC-02, SEC-05
**Success Criteria** (what must be TRUE):
  1. Gestor consegue fazer login com email/senha e recebe um token JWT vinculado ao seu `tenant_id`.
  2. Após login, gestor acessa `/clientes` e vê a lista (vazia inicialmente) renderizada com componentes Huashu Design e responsiva em mobile.
  3. Qualquer requisição autenticada que tente acessar dados de outro tenant retorna HTTP 403 e registra uma entrada em `audit_logs`.
  4. CPF/passaporte/data_nascimento aparecem mascarados em logs (ex.: `***.***.***-XX`) e criptografados at-rest no banco.
  5. Toda tabela do schema inicial (`tenants`, `users`, `audit_logs`) tem `tenant_id`, UUID PK, `created_at/by`, `updated_at/by`, `deleted_at/by` e `TIMESTAMPTZ`.
**Plans:** 5 plans
Plans:
- [x] 01-01-PLAN.md — Monorepo scaffold (pnpm workspaces, configs, Docker Compose, root scripts, README) — see [01-01-SUMMARY.md](./phases/01-foundation-auth-slice/01-01-SUMMARY.md)
- [x] 01-02-PLAN.md — Shared contracts (ApiResponse, Zod schemas) + Huashu Design system (tokens + 7 UI primitives) — see [01-02-SUMMARY.md](./phases/01-foundation-auth-slice/01-02-SUMMARY.md)
- [x] 01-03-PLAN.md — API foundation: Prisma schema + tenant middleware + audit + PII encryption + auth routes + integration tests — see [01-03-SUMMARY.md](./phases/01-foundation-auth-slice/01-03-SUMMARY.md)
- [x] 01-04-PLAN.md — Web app: /login + /clientes (empty) + /logout with RequireAuth, apiClient, AppShell — see [01-04-SUMMARY.md](./phases/01-foundation-auth-slice/01-04-SUMMARY.md)
- [x] 01-05-PLAN.md — CI + seeds + walking-skeleton smoke proof — see [01-05-SUMMARY.md](./phases/01-foundation-auth-slice/01-05-SUMMARY.md) + [01-WALKING-SKELETON-PROOF.md](./phases/01-foundation-auth-slice/01-WALKING-SKELETON-PROOF.md)
**SKELETON.md:** [01-SKELETON.md](./phases/01-foundation-auth-slice/01-SKELETON.md)
**UI hint:** yes

---

### Phase 2: Clientes + Passageiros + Onboarding
**Goal:** Gestor consegue gerir a carteira de clientes ponta-a-ponta: cadastrar manualmente, vincular passageiros, capturar dados via formulário público de onboarding e revisar antes de importar.
**Mode:** mvp
**Depends on:** Phase 1 (auth, tenant middleware, response envelope, Huashu Design)
**Requirements:** CLI-01, CLI-02, CLI-03, CLI-04, CLI-05, CLI-06, PAX-01, PAX-02, PAX-03, SEC-04
**Success Criteria** (what must be TRUE):
  1. Gestor consegue criar um cliente com todos os dados pessoais e comerciais; a idade aparece calculada automaticamente sem ser armazenada.
  2. Ao criar um cliente, um passageiro `is_titular = true` é criado automaticamente espelhando seus dados; gestor pode adicionar passageiros familiares depois.
  3. Gestor consegue editar e arquivar (soft-delete) um cliente; o cliente arquivado some das listagens mas permanece no banco.
  4. Gestor abre a página de um cliente e vê uma timeline cronológica agregando seu histórico (vazio no MVP até as próximas fases populá-lo).
  5. Gestor gera um link público de onboarding; um cliente acessa sem login, preenche dados + passageiros + programas, aceita LGPD (com timestamp + IP gravados); gestor revisa a resposta na fila e clica "Importar" para criar/atualizar o cadastro.
**Plans:** 7 plans
Plans:
- [x] 02-01-PLAN.md — Schema (Cliente/Passageiro/FormularioOnboarding) + Phase1PiiSmoke cleanup + cpfHash + shared CPF util + ESLint custom rule (F-2 closure) — see [02-01-SUMMARY.md](./phases/02-clientes-passageiros-onboarding/02-01-SUMMARY.md)
- [x] 02-02-PLAN.md — Clientes API (7 endpoints: list/create/get/patch/archive/restore/historico) + auto-criação passageiro titular + idade derivada + soft-delete cascade — see [02-02-SUMMARY.md](./phases/02-clientes-passageiros-onboarding/02-02-SUMMARY.md)
- [x] 02-03-PLAN.md — Passageiros API (CRUD com regra 1-titular-por-cliente + proteção delete titular) — see [02-03-SUMMARY.md](./phases/02-clientes-passageiros-onboarding/02-03-SUMMARY.md)
- [x] 02-04-PLAN.md — Onboarding API (link + QR + estado-machine + público submit com LGPD capture server-side + importação idempotente por cpf_hash + rate-limit dedicado) — see [02-04-SUMMARY.md](./phases/02-clientes-passageiros-onboarding/02-04-SUMMARY.md)
- [x] 02-05-PLAN.md — Clientes UI (7 primitivos novos em @gestormilhas/ui + 4 páginas web /clientes/* com tabs Dados/Passageiros/Timeline) — see [02-05-SUMMARY.md](./phases/02-clientes-passageiros-onboarding/02-05-SUMMARY.md)
- [x] 02-06-PLAN.md — Onboarding UI (PublicLayout + form público com LGPD + fila gestor + review/import/discard pages) — see [02-06-SUMMARY.md](./phases/02-clientes-passageiros-onboarding/02-06-SUMMARY.md)
- [x] 02-07-PLAN.md — phase2-smoke.sh end-to-end + CI wiring + 02-VERIFICATION.md + checkpoint humano Huashu/responsividade — see [02-07-SUMMARY.md](./phases/02-clientes-passageiros-onboarding/02-07-SUMMARY.md)
**UI hint:** yes

---

### Phase 3: Contas-Programa + Livro-Caixa (core value slice #1)
**Goal:** Saldo de milhas rastreável — primeira metade do core value. Gestor cadastra contas de programa de cada cliente, lança movimentações manuais e vê o saldo derivado do livro-caixa, com CPM por conta e conferência mensal auditável.
**Mode:** mvp
**Depends on:** Phase 2 (clientes existem para ter contas)
**Requirements:** PROG-01, PROG-02, PROG-03, PROG-04, LC-01, LC-02, LC-03, LC-04, LC-05, LC-06, LC-07
**Success Criteria** (what must be TRUE):
  1. Gestor cadastra uma conta de programa (Smiles, LATAM Pass, Livelo, etc.) para um cliente com `tipo_programa` e número da conta.
  2. Gestor lança movimentações manuais (entrada de compra, ajustes, etc.) e o saldo exibido na conta é SEMPRE recalculado a partir de `v_saldo_conta` — não existe coluna editável de saldo no schema.
  3. Gestor abre o extrato da conta e vê todas as movimentações paginadas e filtráveis por tipo e período, com CPM calculado por linha e CPM médio da conta no cabeçalho.
  4. Gestor registra uma conferência manual de saldo; se o valor conferido divergir do calculado, o sistema EXIGE um ajuste positivo/negativo com descrição obrigatória (gravado em audit_logs); o lembrete de saldo é renovado +1 mês.
  5. Saldo e CPM permanecem isolados por `conta_programa` — não existe nenhum endpoint que retorne saldo consolidado entre programas de um cliente.
  6. Gestor pode excluir (soft-delete) uma movimentação informando motivo obrigatório, que aparece em audit_logs e altera o saldo recalculado.
**Plans:** 6 plans
Plans:
- [x] 03-01-PLAN.md — Schema (ContaPrograma + MovimentacaoMilha + Lembrete) + view v_saldo_conta + cpm_brl GENERATED + partial unique + 5 indexes + tenant middleware + audit + logger + ESLint allowlist + [BLOCKING] migrate ✓ 2026-06-13 (137/137 tests)
- [x] 03-02-PLAN.md — Contas API (5 endpoints CRUD + service queryViewSaldosByContaIds JOIN tenant-safe + integration tests CRUD + cross-tenant + partial-unique-reentrante) ✓ 2026-06-13 (162/162 tests) — see [03-02-SUMMARY.md](./phases/03-contas-programa-livro-caixa/03-02-SUMMARY.md)
- [x] 03-03-PLAN.md — Movimentações API (POST 3 tipos brancos-listados / DELETE com motivo / GET extrato paginado filtrado + saldo+cpm meta) + provas matemáticas saldo-view + cpm-médio ✓ 2026-06-13 (205/205 tests) — see [03-03-SUMMARY.md](./phases/03-contas-programa-livro-caixa/03-03-SUMMARY.md)
- [x] 03-04-PLAN.md — Atualizar-saldo (igual / divergente / pós-ajuste) + lembrete saldo_mensal idempotente + GET /lembretes + addMonths clamp fim de mês ✓ 2026-06-13 (223 API tests + 51 shared) — see [03-04-SUMMARY.md](./phases/03-contas-programa-livro-caixa/03-04-SUMMARY.md)
- [x] 03-05-PLAN.md — Web UI: tab Programas no ClienteDetailPage + ContaDetailPage (/contas/:id) + 3 modais (Programa, Movimentacao, AtualizarSaldo fluxo 2 passos) ✓ 2026-06-13 — see [03-05-SUMMARY.md](./phases/03-contas-programa-livro-caixa/03-05-SUMMARY.md)
- [x] 03-06-PLAN.md — `scripts/phase3-smoke.sh` (26 steps) + CI job `phase3-smoke` + `03-VERIFICATION.md` cobrindo 11 REQs (PROG-01..04 + LC-01..07) ✓ 2026-06-13 — see [03-06-SUMMARY.md](./phases/03-contas-programa-livro-caixa/03-06-SUMMARY.md)
**UI hint:** yes

---

### Phase 4: Emissões (core value slice #2)
**Goal:** Economia comprovada por emissão — segunda metade do core value. Gestor registra emissão com milhas ou dinheiro, sistema debita do livro-caixa via snapshot de CPM, calcula economia automaticamente e cria lembrete de check-in 48h.
**Mode:** mvp
**Depends on:** Phase 3 (livro-caixa + CPM existem) e Phase 2 (passageiros existem)
**Requirements:** EMI-01, EMI-02, EMI-03, EMI-04, EMI-05, EMI-06, EMI-07
**Success Criteria** (what must be TRUE):
  1. Gestor registra emissão (com milhas) selecionando cliente, passageiros, conta_programa, trechos, localizador, valor_cia_brl; em uma transação única o sistema tira snapshot do CPM (`cpm_aplicado_brl`), calcula `custo_milhas_brl` e cria `saida_emissao` no livro-caixa referenciando a emissão.
  2. Sistema bloqueia emissão quando `milhas_utilizadas + taxa_embarque_milhas > saldo` e exibe erro claro; admin consegue forçar com `forcar:true` registrado em audit_logs.
  3. Cada emissão exibe `economia_brl` calculada (com milhas: `valor_cia − (custo_milhas + custo_taxa)`; com dinheiro: `valor_cia − valor_pago`) na tela da emissão e no consolidado do cliente.
  4. Para cada trecho de cada emissão existe um lembrete `checkin` em `data_voo − 48h` (não 24h) contendo cliente, passageiros, trecho, localizador e cia.
  5. Gestor cancela uma emissão e o sistema lança automaticamente um `ajuste_positivo` com descrição "Estorno emissão {localizador}", remove a emissão do cálculo de economia e resolve os lembretes de check-in pendentes.
  6. Sistema aceita taxa de embarque em BRL e/ou em milhas; quando paga em milhas, é valorada pelo CPM da conta e somada ao custo total da emissão.
**Plans:** TBD
**UI hint:** yes

---

### Phase 5: Transferências + Clube + Expirações + Infra de Jobs
**Goal:** Todas as outras fontes de entrada/saída no livro-caixa: transferências entre programas com bônus, assinaturas de clube com crédito automático mensal, e expirações com job que materializa saídas no livro-caixa.
**Mode:** mvp
**Depends on:** Phase 3 (livro-caixa)
**Requirements:** TRF-01, TRF-02, TRF-03, TRF-04, TRF-05, TRF-06, TRF-07, CLB-01, CLB-02, CLB-03, CLB-04, PROG-05, PROG-06
**Success Criteria** (what must be TRUE):
  1. Gestor registra transferência com paridade/bônus/compra-no-carrinho e o sistema lança em transação única `saida_transferencia` na origem (sem custo) e `entrada_transferencia` no destino com custo proporcional + custo da operação, mantendo o custo embutido fim-a-fim.
  2. Tela da transferência exibe `milhas_base`, `milhas_bonus`, `milhas_total` e o CPM efetivo da operação (incluindo bônus previsto), para o gestor avaliar se valeu a pena; sistema impede conta_origem == conta_destino.
  3. Gestor confirma o bônus posteriormente via endpoint e o sistema lança `entrada_bonus` com custo zero — bônus dilui o CPM da conta (comportamento desejado); lembrete `bonus_transferencia` é criado em `data_prevista_bonus`.
  4. Job diário `job_creditos_clube` às 06:00 lança `entrada_clube` no `dia_credito` de cada assinatura ativa com `custo_total_brl = valor_brl` (mensal) ou `valor_brl/12` (anual); um lembrete `cancelar_clube` é criado em `data_cancelamento_planejada − 3 dias`.
  5. Gestor registra lotes de pontos a expirar; lembretes D-60, D-30 e D-7 são criados; job diário `job_expirar_milhas` às 06:30 marca lotes vencidos como `expirado` e cria `saida_expiracao` no livro-caixa.
**Plans:** TBD
**UI hint:** yes

---

### Phase 6: Demandas + Lembretes + Dashboard + Portal Cliente
**Goal:** Camada de orquestração operacional (fila de demandas + motor de lembretes + dashboard do gestor) e exposição read-only do que foi acumulado nas fases anteriores via portal do cliente — fechando o ciclo de valor percebido.
**Mode:** mvp
**Depends on:** Phase 3 (livro-caixa), Phase 4 (emissões + economia), Phase 5 (lembretes já estão sendo materializados por jobs específicos)
**Requirements:** DEM-01, DEM-02, DEM-03, DEM-04, DEM-05, LEM-01, LEM-02, LEM-03, LEM-04, LEM-05, PRT-01, PRT-02, PRT-03, PRT-04, PRT-05, PRT-06, PRT-07, PRT-08, PRT-09, SEC-03
**Success Criteria** (what must be TRUE):
  1. Gestor cria demandas a partir dos tipos seed (cotacao_passagem, atualizacao_saldo, etc.) e/ou cria tipos novos por tenant; consegue mover pela máquina de estados (aberta → em_andamento → aguardando_cliente → concluida → arquivada); demandas com `lembrete_ativo` geram lembrete na data prevista.
  2. Job `job_gerar_lembretes` (06:15) materializa lembretes não cobertos por jobs específicos (saldo mensal, renovação contrato D-30, aniversário, passaporte D-180); job `job_disparar_lembretes` (a cada 15min) marca `pendente → disparado` quando `disparar_em <= now()`.
  3. Dashboard do gestor exibe simultaneamente: lembretes do dia, demandas abertas (filtráveis por status/responsável/urgência), próximos check-ins, pontos a expirar em 30d e contas com saldo desatualizado > 30 dias.
  4. Gestor gera token de portal (64 chars) para um cliente e pode revogá-lo; cliente acessa `app.{dominio}/portal/{token}` sem login e vê Resumo (saldo por programa + economia ano/total), Saldos (card por programa), Extrato (filtrável, custo/CPM oculto por default conforme config do tenant), Emissões/Viagens (com economia por emissão) e gráfico de Economia mensal.
  5. Endpoints públicos do portal têm rate-limit por IP; em nenhum momento qualquer endpoint armazena ou retorna senhas de programas de fidelidade (SEC-03 garantido).
**Plans:** TBD
**UI hint:** yes

---

## Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundation + Auth Slice | 5/5 | ✓ Complete | 2026-06-12 |
| 2. Clientes + Passageiros + Onboarding | 7/7 | ✓ Complete | 2026-06-12 |
| 3. Contas-Programa + Livro-Caixa | 2/6 | In progress | - |
| 4. Emissões | 0/? | Not started | - |
| 5. Transferências + Clube + Expirações + Jobs | 0/? | Not started | - |
| 6. Demandas + Lembretes + Dashboard + Portal | 0/? | Not started | - |

---

## Coverage Summary

All 69 v1 requirements (CORE/CLI/PAX/PROG/LC/EMI/TRF/CLB/DEM/PRT/LEM/UX/SEC) mapped to exactly one phase. See `.planning/REQUIREMENTS.md` traceability table.

*Last updated: 2026-06-12 — Phase 2 plan 07 complete (phase2-smoke.sh + CI job + 02-VERIFICATION.md; 253/253 tests green; Phase 2: 7/7 plans; awaiting human UI checkpoint for release).*
