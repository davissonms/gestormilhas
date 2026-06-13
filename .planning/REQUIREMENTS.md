# Requirements — GestorMilhas (v1)

Derivado de [PRD_Gestor_de_Milhas.md](../PRD_Gestor_de_Milhas.md) §2.1. Cada REQ é específico, testável, centrado no usuário e atômico. v1 = Fase 1 MVP (M1..M10). v2 = Fase 2. Out of Scope = explicitamente fora.

---

## v1 Requirements (MVP)

### Infra & Multi-tenancy

- [x] **CORE-01**: Gestor (admin do tenant) pode se autenticar e ver apenas dados do seu tenant — isolamento por `tenant_id` em todas as queries e middleware
- [x] **CORE-02**: Operador autenticado pode executar ações CRUD limitadas por role; tentativas cross-tenant são bloqueadas com 403 e log de auditoria
- [x] **CORE-03**: Toda entidade persistida tem `tenant_id`, UUID PK, `created_at/by`, `updated_at/by`, `deleted_at/by` (soft-delete); timestamps em `TIMESTAMPTZ` exibidos no fuso default `America/Sao_Paulo`

### M1 — Clientes

- [x] **CLI-01**: Gestor pode criar um cliente com nome, sobrenome, CPF (único por tenant, com dígito verificador), data de nascimento, e-mail, telefone, passaporte (nº + validade), data de adesão, data de renovação, origem de indicação, status (ativo/inativo/pausado), observações
- [x] **CLI-02**: Sistema exibe idade do cliente calculada automaticamente a partir de `data_nascimento` (nunca armazenada)
- [x] **CLI-03**: Gestor pode editar e arquivar (soft-delete) um cliente
- [x] **CLI-04**: Gestor pode ver a timeline/histórico de um cliente agregando emissões, transferências, demandas concluídas, atualizações de saldo em ordem cronológica (PRD §6.8)
- [x] **CLI-05**: Gestor pode gerar link público de formulário de onboarding; o cliente acessa sem login, preenche dados pessoais + passaporte + passageiros + programas que possui; respostas ficam em fila de revisão
- [x] **CLI-06**: Gestor pode revisar respostas de onboarding e clicar "Importar" para criar/atualizar cliente + passageiros + contas_programa (nada entra sem revisão)

### M2 — Passageiros

- [x] **PAX-01**: Ao criar um cliente, sistema cria automaticamente um passageiro `is_titular = true` espelhando os dados do cliente
- [x] **PAX-02**: Gestor pode adicionar passageiros adicionais ao cliente (frequentes/familiares) com nome, sobrenome, data de nascimento, CPF, passaporte, parentesco
- [x] **PAX-03**: Em qualquer fluxo de emissão, passageiros são selecionados a partir da lista do cliente (nunca redigitados)

### M3 — Programas & Saldos

- [x] **PROG-01**: Gestor pode cadastrar uma conta de programa (Smiles, LATAM Pass, TudoAzul, Livelo, Esfera, etc.) para um cliente, com `tipo_programa` (aereo/banco/coalizao), número da conta, status
- [x] **PROG-02**: Sistema exibe saldo da conta sempre calculado a partir do livro-caixa (view `v_saldo_conta`); não é coluna editável
- [x] **PROG-03**: Gestor pode registrar conferência manual de saldo via `POST /contas/:id/atualizar-saldo`; se valor conferido divergir do calculado, sistema exige `ajuste_positivo/negativo` com descrição obrigatória (auditável)
- [x] **PROG-04**: Sistema renova lembrete `saldo_mensal` (+1 mês) a cada conferência registrada; dashboard destaca contas com `saldo_atualizado_em > 30 dias`
- [ ] **PROG-05**: Gestor pode registrar lotes de pontos a expirar em uma conta (quantidade, `data_expiracao`); sistema cria lembretes D-60/D-30/D-7 automaticamente
- [ ] **PROG-06**: Job diário marca expirações vencidas não utilizadas como `expirado` e cria `saida_expiracao` no livro-caixa

### M4 — Livro-caixa de milhas

- [x] **LC-01**: Cada movimentação é registrada com `tipo` (entrada_transferencia, entrada_compra, entrada_compra_carrinho, entrada_clube, entrada_bonus, saida_emissao, saida_transferencia, saida_expiracao, ajuste_positivo, ajuste_negativo), quantidade, sinal (+/-), custo_total_brl, referência (tipo + id) e descrição
- [x] **LC-02**: Sistema calcula CPM por movimentação (`custo_total_brl / quantidade × 1000`) como coluna gerada
- [x] **LC-03**: Gestor pode lançar movimentação manual via `POST /contas/:id/movimentacoes` com validação de campos obrigatórios
- [x] **LC-04**: Gestor pode excluir (soft) uma movimentação com motivo obrigatório registrado em auditoria
- [x] **LC-05**: Sistema calcula CPM médio da conta (média ponderada das entradas; saídas não alteram CPM; entradas sem custo diluem CPM — comportamento desejado)
- [x] **LC-06**: Gestor pode ver extrato paginado da conta filtrável por tipo e período via `GET /contas/:id/extrato`
- [x] **LC-07**: Saldo é calculado por conta_programa individual — nunca consolidado entre programas (regra do Flávio)

### M5 — Emissões (core)

- [ ] **EMI-01**: Gestor pode registrar emissão com cliente, passageiros selecionados, forma_emissao (milhas/dinheiro), trechos (origem IATA, destino IATA, data_voo TZ, nº voo, cia, cabine, bagagem), localizador, cia_operadora, data_emissao, valor_cia_brl, observações
- [ ] **EMI-02**: Para emissão com milhas, sistema toma snapshot do CPM da conta (`cpm_aplicado_brl`), calcula `custo_milhas_brl = (milhas_utilizadas/1000) × cpm_aplicado` e registra `saida_emissao` no livro-caixa em transação única
- [ ] **EMI-03**: Sistema valida e bloqueia emissão quando `milhas_utilizadas + taxa_embarque_milhas > saldo`; admin pode forçar com `forcar: true` + log de auditoria
- [ ] **EMI-04**: Sistema calcula `economia_brl` automaticamente conforme PRD §6.1 (com milhas: `valor_cia − (custo_milhas + custo_taxa)`; com dinheiro: `valor_cia − valor_pago`) e exibe na tela da emissão, no consolidado do cliente e no portal
- [ ] **EMI-05**: Para cada trecho, sistema cria lembrete `checkin` em `data_voo − 48h` (regra do Flávio — margem de fuso); inclui cliente, passageiros, trecho, localizador, cia
- [ ] **EMI-06**: Gestor pode cancelar emissão via `POST /emissoes/:id/cancelar`; sistema cria estorno (`ajuste_positivo` com referência à emissão e descrição "Estorno emissão {localizador}"), remove emissão do cálculo de economia, resolve lembretes de check-in pendentes
- [ ] **EMI-07**: Sistema permite taxa de embarque em BRL e/ou milhas; quando em milhas, valoriza pelo CPM e inclui no custo total

### M6 — Transferências

- [ ] **TRF-01**: Gestor pode registrar transferência com conta_origem, conta_destino, data, pontos_enviados, paridade_origem, paridade_destino, bonus_pct
- [ ] **TRF-02**: Sistema calcula `milhas_base = floor(pontos_enviados × paridade_destino / paridade_origem)`, `milhas_bonus = floor(milhas_base × bonus_pct / 100)`, `milhas_total = base + bonus` (PRD §6.3)
- [ ] **TRF-03**: Gestor pode adicionar compra no carrinho (pontos extra comprados com `custo_compra_brl`) e custos adicionais (`custo_outros_brl`) à transferência
- [ ] **TRF-04**: Na criação da transferência, sistema lança em transação: `saida_transferencia` na origem (sem custo) e `entrada_transferencia` no destino com `custo_total_brl = custo_da_operacao + custo_proporcional_origem` (carrega custo embutido fim-a-fim)
- [ ] **TRF-05**: Sistema exibe CPM efetivo da operação (incluindo bônus previsto) na tela da transferência para o gestor avaliar se valeu a pena
- [ ] **TRF-06**: Sistema cria lembrete `bonus_transferencia` em `data_prevista_bonus`; gestor confirma com `POST /transferencias/:id/confirmar-bonus` (lança `entrada_bonus` de `milhas_bonus` com custo 0)
- [ ] **TRF-07**: Sistema impede `conta_origem == conta_destino`

### M7 — Clube (básico)

- [ ] **CLB-01**: Gestor pode cadastrar assinatura de clube em uma conta_programa com nome, milhas_mensais, periodicidade (mensal/anual), valor_brl, dia_credito (1-28), data_assinatura, data_renovacao, data_cancelamento_planejada, benefícios
- [ ] **CLB-02**: Job diário às 06:00 lança `entrada_clube` em `dia_credito` para cada assinatura ativa, com `quantidade = milhas_mensais` e `custo_total_brl = valor_brl` (mensal) ou `valor_brl/12` (anual) — entra na média do CPM da conta
- [ ] **CLB-03**: Sistema cria lembrete `cancelar_clube` em `data_cancelamento_planejada − 3 dias`
- [ ] **CLB-04**: Gestor pode cancelar assinatura via `POST /clubes/:id/cancelar`; job para de creditar a partir do cancelamento

### M8 — Demandas (simplificado)

- [ ] **DEM-01**: Gestor pode criar demanda com tipo (lista extensível — tenant cria novos tipos), título, descrição, cliente (opcional), responsável, urgência (baixa/normal/alta), `data_conclusao_prevista`, `lembrete_ativo`
- [ ] **DEM-02**: Sistema mantém seed inicial de tipos: cotacao_passagem, cotacao_hospedagem, cotacao_seguro, outras_cotacoes, atualizacao_saldo, transferencia_bonificada, milhas_a_expirar, consultoria_cartao, canva_call_alinhamento, marcar_call, call_alinhamento
- [ ] **DEM-03**: Gestor pode mudar status da demanda: aberta → em_andamento → aguardando_cliente → concluida → arquivada
- [ ] **DEM-04**: Sistema cria lembrete `demanda` em `data_conclusao_prevista` quando `lembrete_ativo = true`
- [ ] **DEM-05**: Dashboard exibe fila de demandas filtrável por status, responsável, urgência, ordenada por prazo

### M9 — Portal do cliente

- [ ] **PRT-01**: Gestor pode gerar token de portal para um cliente (`POST /clientes/:id/portal-token`) — 64 chars aleatórios, revogável
- [ ] **PRT-02**: Gestor pode revogar token via `DELETE /portal-tokens/:id`
- [ ] **PRT-03**: Cliente acessa portal somente-leitura via `app.{dominio}/portal/{token}` sem login
- [ ] **PRT-04**: Portal exibe Resumo: saldo consolidado por programa (sem misturar custo), economia acumulada no ano e total
- [ ] **PRT-05**: Portal exibe Saldos: card por programa com saldo, última atualização, pontos a expirar
- [ ] **PRT-06**: Portal exibe Extrato: livro-caixa filtrável por programa/período — exibição de custo/CPM configurável por tenant, default oculto
- [ ] **PRT-07**: Portal exibe Emissões/Viagens: lista de emissões com trechos, datas, localizador e economia de cada emissão
- [ ] **PRT-08**: Portal exibe Economia: gráfico mensal + total acumulado
- [ ] **PRT-09**: Endpoints públicos do portal têm rate-limit por IP

### M10 — Lembretes (motor básico)

- [ ] **LEM-01**: Sistema mantém entidade polimórfica `lembretes` com tipo, entidade_tipo + entidade_id, cliente_id, disparar_em, canal (painel/email/whatsapp — só painel no MVP), status
- [ ] **LEM-02**: Job `job_gerar_lembretes` diário materializa lembretes: saldo mensal, expirações (D-60/30/7), renovação contrato (D-30), aniversário, passaporte (D-180), bônus de transferência, clube a cancelar (D-3)
- [ ] **LEM-03**: Job `job_disparar_lembretes` a cada 15 min marca `pendente → disparado` quando `disparar_em <= now()`
- [ ] **LEM-04**: Dashboard do gestor exibe lembretes do dia, demandas abertas, próximos check-ins, pontos a expirar 30d, saldos desatualizados
- [ ] **LEM-05**: Gestor pode resolver/ignorar lembrete via `PATCH /lembretes/:id/resolver`

### UX & Branding

- [x] **UX-01**: Frontend usa o sistema visual [Huashu Design](https://github.com/alchaincyf/huashu-design) — tokens (cores, tipografia, espaçamento) e componentes consistentes em todas as páginas
- [x] **UX-02**: Interface é responsiva (web cobre mobile — PRD §1.3 exclui app nativo)

### Segurança & LGPD

- [x] **SEC-01**: Roles implementam matriz da PRD §9.1 (admin / operador / cliente-portal)
- [x] **SEC-02**: CPF, passaporte e data_nascimento são mascarados em logs e criptografados at-rest
- [ ] **SEC-03**: Senhas de programas de fidelidade NÃO são armazenadas em nenhum formato no MVP
- [x] **SEC-04**: Aceite LGPD no formulário de onboarding é registrado com timestamp + IP
- [x] **SEC-05**: `audit_logs` registra criação/edição/exclusão de movimentações, emissões e ajustes

---

## v2 Requirements (Fase 2 — PRD §2.2)

- Viagens/Hotsite com link fixo e abas (Passageiros, Destino, Datas, Aéreo, Hospedagem, Outros transportes, Experiências, Suporte, Imigração, Seguro, Day-by-Day, Extras)
- Cartões de crédito do cliente (emissor, bandeira, salas VIP, fast-pass, anuidade, gastos)
- Status na companhia (cortesias Diamante, upgrades, lembretes com data-limite)
- Gestão de acessos (status, flag 2FA, observações — sem senhas)
- Demandas completas (Canva da call, métricas de fila)
- Notificações por e-mail/WhatsApp (motor externo)
- Relatório trimestral por cliente (PDF/HTML)
- Anexos em emissões e viagens

## Out of Scope (PRD §1.3 + §2.3)

- Integração automática com programas de fidelidade — inviável por 2FA
- Scraping de promoções / radar de mercado — módulo futuro PRD §14.4
- Cofre criptografado de credenciais — Fase 3
- Contrato pré-preenchido + assinatura eletrônica — Fase 3
- Integração de dados de voo (lookup por cia+nº) — Fase 3
- App mobile nativo — web responsivo cobre
- Emissão automática de passagens
- Pagamentos/split na plataforma
- API pública / colaboração multi-gestor avançada — Fase 3

---

## Traceability

Mapeamento REQ-ID → Phase. Cada REQ aparece em exatamente uma fase. Coverage: 69/69.

| REQ-ID | Phase | Status |
|--------|-------|--------|
| CORE-01 | Phase 1 | Complete |
| CORE-02 | Phase 1 | Complete |
| CORE-03 | Phase 1 | Complete |
| CLI-01  | Phase 2 | Complete |
| CLI-02  | Phase 2 | Complete |
| CLI-03  | Phase 2 | Complete |
| CLI-04  | Phase 2 | Complete |
| CLI-05  | Phase 2 | Complete |
| CLI-06  | Phase 2 | Complete |
| PAX-01  | Phase 2 | Complete |
| PAX-02  | Phase 2 | Complete |
| PAX-03  | Phase 2 | Complete |
| PROG-01 | Phase 3 | Complete (03-01 + 03-02 + 03-05 + smoke 03-06) |
| PROG-02 | Phase 3 | Complete (03-01 + 03-02 + smoke 03-06) |
| PROG-03 | Phase 3 | Complete (03-04 + smoke 03-06) |
| PROG-04 | Phase 3 | Complete (03-04 + smoke 03-06) |
| PROG-05 | Phase 5 | Pending |
| PROG-06 | Phase 5 | Pending |
| LC-01   | Phase 3 | Complete (03-01 + 03-03 + smoke 03-06) |
| LC-02   | Phase 3 | Complete (03-01 + 03-03 + smoke 03-06) |
| LC-03   | Phase 3 | Complete (03-03 + smoke 03-06) |
| LC-04   | Phase 3 | Complete (03-03 + smoke 03-06) |
| LC-05   | Phase 3 | Complete (03-01 + 03-03 + smoke 03-06) |
| LC-06   | Phase 3 | Complete (03-03 + 03-05 + smoke 03-06) |
| LC-07   | Phase 3 | Complete (03-01 + 03-02 + ESLint + smoke 03-06) |
| EMI-01  | Phase 4 | Pending |
| EMI-02  | Phase 4 | Pending |
| EMI-03  | Phase 4 | Pending |
| EMI-04  | Phase 4 | Pending |
| EMI-05  | Phase 4 | Pending |
| EMI-06  | Phase 4 | Pending |
| EMI-07  | Phase 4 | Pending |
| TRF-01  | Phase 5 | Pending |
| TRF-02  | Phase 5 | Pending |
| TRF-03  | Phase 5 | Pending |
| TRF-04  | Phase 5 | Pending |
| TRF-05  | Phase 5 | Pending |
| TRF-06  | Phase 5 | Pending |
| TRF-07  | Phase 5 | Pending |
| CLB-01  | Phase 5 | Pending |
| CLB-02  | Phase 5 | Pending |
| CLB-03  | Phase 5 | Pending |
| CLB-04  | Phase 5 | Pending |
| DEM-01  | Phase 6 | Pending |
| DEM-02  | Phase 6 | Pending |
| DEM-03  | Phase 6 | Pending |
| DEM-04  | Phase 6 | Pending |
| DEM-05  | Phase 6 | Pending |
| PRT-01  | Phase 6 | Pending |
| PRT-02  | Phase 6 | Pending |
| PRT-03  | Phase 6 | Pending |
| PRT-04  | Phase 6 | Pending |
| PRT-05  | Phase 6 | Pending |
| PRT-06  | Phase 6 | Pending |
| PRT-07  | Phase 6 | Pending |
| PRT-08  | Phase 6 | Pending |
| PRT-09  | Phase 6 | Pending |
| LEM-01  | Phase 6 | Pending |
| LEM-02  | Phase 6 | Pending |
| LEM-03  | Phase 6 | Pending |
| LEM-04  | Phase 6 | Pending |
| LEM-05  | Phase 6 | Pending |
| UX-01   | Phase 1 | Complete |
| UX-02   | Phase 1 | Complete |
| SEC-01  | Phase 1 | Complete |
| SEC-02  | Phase 1 | Complete |
| SEC-03  | Phase 6 | Pending |
| SEC-04  | Phase 2 | Complete |
| SEC-05  | Phase 1 | Complete |

### Coverage por Fase

| Phase | REQs | Count |
|-------|------|-------|
| Phase 1 | CORE-01..03, UX-01, UX-02, SEC-01, SEC-02, SEC-05 | 8 |
| Phase 2 | CLI-01..06, PAX-01..03, SEC-04 | 10 |
| Phase 3 | PROG-01..04, LC-01..07 | 11 |
| Phase 4 | EMI-01..07 | 7 |
| Phase 5 | TRF-01..07, CLB-01..04, PROG-05, PROG-06 | 13 |
| Phase 6 | DEM-01..05, LEM-01..05, PRT-01..09, SEC-03 | 20 |
| **Total** |  | **69** |

---

## Plan References (Phase 1)

Each Phase 1 requirement is addressed by one or more PLAN files. Plans live at `.planning/phases/01-foundation-auth-slice/`.

| REQ-ID | Plan(s) | Specific Tasks |
|--------|---------|----------------|
| CORE-01 | 01-03-PLAN, 01-04-PLAN, 01-05-PLAN | 01-03 Task 2 (JWT with tenant_id, login route); 01-03 Task 3 (auth-login.test.ts); 01-04 Task 2 (LoginPage flow); 01-05 Task 3 (smoke proves JWT contains tenant_id) |
| CORE-02 | 01-03-PLAN, 01-05-PLAN | 01-03 Task 2 (tenant middleware + tenantGuard); 01-03 Task 3 (cross-tenant-block.test.ts); 01-05 Task 3 (smoke step 10) |
| CORE-03 | 01-01-PLAN, 01-03-PLAN | 01-01 Task 1 (init-db.sql + pgcrypto); 01-03 Task 1 (Prisma schema with UUID PK, TIMESTAMPTZ, audit + soft-delete columns); 01-03 Task 2 (BLOCKING migrate) |
| UX-01   | 01-02-PLAN, 01-04-PLAN | 01-02 Task 2 (Huashu tokens extracted); 01-02 Task 3 (7 UI primitives); 01-04 Task 2 (LoginPage + ClientesPage consume @gestormilhas/ui) |
| UX-02   | 01-02-PLAN, 01-04-PLAN | 01-02 Task 3 (AppShell drawer test for responsive); 01-04 Task 2 (responsive verified at 375px) |
| SEC-01  | 01-03-PLAN | 01-03 Task 1 (Role enum admin/operador); 01-03 Task 2 (auth middleware + JWT with role); 01-03 Task 3 (auth-login + cross-tenant tests) |
| SEC-02  | 01-03-PLAN | 01-03 Task 1 (logger with redact + encryption helpers); 01-03 Task 3 (log-redaction.test.ts + encryption.test.ts) |
| SEC-05  | 01-03-PLAN, 01-05-PLAN | 01-03 Task 1 (AuditLog model append-only); 01-03 Task 2 (audit() helper, called on login/logout/refresh/cross-tenant); 01-05 Task 3 (smoke step 9 asserts audit rows) |

**Coverage assertion:** All 8 Phase 1 REQ-IDs are covered by at least one PLAN task with a verification command. None are deferred. None are simplified.


---

## Plan References (Phase 2)

Each Phase 2 requirement is addressed by one or more PLAN files. Plans live at `.planning/phases/02-clientes-passageiros-onboarding/`.

| REQ-ID | Plan(s) | Specific Tasks |
|--------|---------|----------------|
| CLI-01 | 02-01-PLAN, 02-02-PLAN, 02-05-PLAN | 02-01 Task 2 (schema Cliente + migrate); 02-02 Task 3 (POST /clientes + integration tests); 02-05 Task 3 (ClienteFormPage + form validation) |
| CLI-02 | 02-02-PLAN, 02-05-PLAN | 02-02 Task 1 (idade() lib + age.test.ts); 02-02 Task 3 (serializeCliente includes idade, NOT persisted); 02-05 Task 3 (ClienteDetailPage exibe idade) |
| CLI-03 | 02-02-PLAN, 02-05-PLAN | 02-02 Task 2 (archiveCliente + restoreCliente services with cascade); 02-02 Task 3 (clientes-soft-delete.test.ts admin-only DELETE); 02-05 Task 3 (Modal confirmação archive/restore) |
| CLI-04 | 02-02-PLAN, 02-05-PLAN | 02-02 Task 1 (TimelineEvent type discriminated union); 02-02 Task 3 (GET /clientes/:id/historico empty response); 02-05 Task 3 (TimelineTab EmptyState) |
| CLI-05 | 02-04-PLAN, 02-06-PLAN | 02-04 Task 1 (token + QR + state machine); 02-04 Task 2 (POST /onboarding/links + onboarding-link.test.ts); 02-04 Task 3 (GET /public/onboarding/:token); 02-06 Task 2 (OnboardingPublicPage); 02-06 Task 3 (OnboardingLinkPage) |
| CLI-06 | 02-04-PLAN, 02-06-PLAN | 02-04 Task 1 (importOnboarding transactional upsert by cpf_hash); 02-04 Task 2 (onboarding-import.test.ts idempotência); 02-06 Task 3 (OnboardingReviewPage import action) |
| PAX-01 | 02-01-PLAN, 02-02-PLAN | 02-01 Task 2 (partial unique passageiro_titular_unique); 02-02 Task 2 (createClienteWithTitular transactional); 02-02 Task 3 (clientes-titular-autocreate.test.ts) |
| PAX-02 | 02-03-PLAN, 02-05-PLAN | 02-03 Task 1 (createPassageiro service); 02-03 Task 2 (POST /clientes/:id/passageiros + integration tests); 02-05 Task 3 (PassageirosTab + PassageiroFormModal) |
| PAX-03 | 02-03-PLAN | 02-03 Task 2 (GET /clientes/:id/passageiros estabelece contrato de listagem canônica consumida por emissões em Phase 4) |
| SEC-04 | 02-04-PLAN, 02-06-PLAN, 02-07-PLAN | 02-04 Task 1 (submitOnboarding captura lgpd_aceite_em/ip/ua server-side); 02-04 Task 3 (onboarding-public-submit.test.ts anti-forgery + LGPD_REQUIRED); 02-06 Task 2 (LgpdCheckbox obrigatório); 02-07 Task 1 (phase2-smoke step 15 valida row LGPD não-null) |

**Coverage assertion:** All 10 Phase 2 REQ-IDs are covered by at least one PLAN task with a verification command. None are deferred. None are simplified.


---

## Plan References (Phase 3)

Each Phase 3 requirement is addressed by one or more PLAN files. Plans live at `.planning/phases/03-contas-programa-livro-caixa/`.

| REQ-ID | Plan(s) | Specific Tasks |
|--------|---------|----------------|
| PROG-01 | 03-01-PLAN, 03-02-PLAN, 03-05-PLAN | 03-01 Task 1+2 (schema ContaPrograma + migrate); 03-02 Task 3 (POST /clientes/:id/contas + contas-crud.test.ts); 03-05 Task 1 (ProgramaFormModal + autocomplete SEED_PROGRAMAS) |
| PROG-02 | 03-01-PLAN, 03-02-PLAN, 03-03-PLAN | 03-01 Task 2 (CREATE VIEW v_saldo_conta no migration SQL); 03-02 Task 2 (queryViewSaldosByContaIds JOIN tenant-safe); 03-03 Task 3 (movimentacao-saldo-view.test.ts prova matemática); enforce: NO `saldo` column in `conta_programa` |
| PROG-03 | 03-04-PLAN, 03-05-PLAN | 03-04 Task 1+2 (conferirSaldoManual + POST /contas/:id/atualizar-saldo + atualizar-saldo.test.ts); 03-05 Task 3 (AtualizarSaldoModal fluxo 2 passos com ajuste explícito) |
| PROG-04 | 03-04-PLAN | 03-04 Task 1 (upsertLembreteSaldoMensal idempotente + addMonths); 03-04 Task 2 (atualizar-saldo.test.ts step "idempotência do upsert" e "lembrete row criada com disparar_em +1 mês") |
| LC-01  | 03-01-PLAN, 03-03-PLAN | 03-01 Task 1 (enum MovimentacaoTipo 10 valores); 03-03 Task 1 (TIPOS_MANUAIS + SINAL_BY_TIPO derivado); 03-03 Task 2 (movimentacao-create.test.ts cobre tipos brancos-listados + bloqueio reservados) |
| LC-02  | 03-01-PLAN, 03-03-PLAN | 03-01 Task 2 (cpm_brl GENERATED ALWAYS AS ... STORED no migration); 03-03 Task 3 (movimentacao-cpm-medio.test.ts assert cpm_brl por linha + Postgres rejeita INSERT explícito) |
| LC-03  | 03-03-PLAN | 03-03 Task 1 (createMovimentacaoSchema com refines CUSTO_REQUIRED + DESCRICAO_REQUIRED_FOR_AJUSTE); 03-03 Task 2 (POST /contas/:id/movimentacoes + movimentacao-create.test.ts cobre validações) |
| LC-04  | 03-03-PLAN | 03-03 Task 1 (deleteMovimentacaoSchema motivo min 10 chars); 03-03 Task 2 (DELETE /movimentacoes/:id + audit MOVIMENTACAO_ARCHIVED com motivo no payload); 03-03 Task 2 (movimentacao-soft-delete.test.ts) |
| LC-05  | 03-01-PLAN, 03-03-PLAN | 03-01 Task 2 (view v_saldo_conta agrega custo_acumulado_entradas + milhas_acumuladas_entradas separados); 03-02 Task 1 (serializeSaldo computa CPM médio = custo/milhas*1000); 03-03 Task 3 (movimentacao-cpm-medio.test.ts saídas não alteram + entradas sem custo diluem) |
| LC-06  | 03-03-PLAN, 03-05-PLAN | 03-03 Task 1 (extratoQuerySchema com tipo/from/to/page/pageSize); 03-03 Task 2 (GET /contas/:id/extrato + meta {saldo, cpm_medio_brl}); 03-03 Task 2 (movimentacao-extrato.test.ts); 03-05 Task 2 (ExtratoTab DataTable filtrável + paginado) |
| LC-07  | 03-02-PLAN, 03-03-PLAN, 03-05-PLAN, 03-06-PLAN | 03-02 (NENHUM endpoint agrega cross-conta); 03-03 Task 3 (movimentacao-saldo-view.test.ts caso 3 — 2 contas, saldos isolados); 03-05 Task 1 (ProgramasTab lista lado a lado sem soma); 03-06 Task 1 (smoke step 18 grep no JSON contra `saldo_total`/`saldo_consolidado`) |

**Coverage assertion:** All 11 Phase 3 REQ-IDs are covered by at least one PLAN task with a verification command. None are deferred. None are simplified. View `v_saldo_conta` materialization (D-06) and gráfico de saldo no tempo (Deferred Ideas, 03-CONTEXT) are not requirements — they are explicitly out of scope for v1.
