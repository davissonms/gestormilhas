# Phase 2: Clientes + Passageiros + Onboarding - Context

**Gathered:** 2026-06-12
**Status:** Ready for planning
**Mode:** --auto (recommended defaults selected; rationale auditable in DISCUSSION-LOG.md)

<domain>
## Phase Boundary

Entrega o módulo de **clientes** + **passageiros** + **formulário público de onboarding**. CRUD completo de cliente (com idade derivada, soft-delete, timeline cronológica vazia), passageiro titular auto-criado + familiares vinculados, formulário público gerado por link revogável + fila de revisão + ação "Importar" que cria/atualiza atomicamente cliente + passageiros + (opcional) contas_programa.

**Fora do escopo:** programas/contas de milhas e livro-caixa (Fase 3); emissões/economia/lembretes (Fase 4+); portal do cliente (Fase 6). Onboarding pode coletar lista de programas que o cliente diz possuir, mas as `contas_programa` reais entram só na Fase 3 — Phase 2 grava o cru no `respostas` JSONB do `formularios_onboarding` e a importação cria placeholders desabilitados ou skipa essa parte (decisão D-19 abaixo).

</domain>

<decisions>
## Implementation Decisions

### Esquema de banco (estende Phase 1)
- **D-01:** Adicionar tabelas Prisma conforme PRD §4.2, §4.3, §4.14: `Cliente`, `Passageiro`, `FormularioOnboarding`. Manter padrão Phase 1 (UUID/TIMESTAMPTZ/soft-delete/auditoria/tenant_id). `Phase1PiiSmoke` é **removida** nesta fase — substituída por `Cliente` como tabela real consumindo `encryptPII`.
- **D-02:** Campos PII criptografados via `encryptPII()` (helper já existente de Phase 1): `cpf`, `passaporte_numero`, `data_nascimento`. Armazenados como `bytea`. Decriptografados sob demanda nas leituras autenticadas via `decryptPII()`. Listagens podem retornar a versão **mascarada** (`***.***.***-XX`) para reduzir custo + risco — campo opcional `include=pii` no GET pra trazer plaintext quando necessário.
- **D-03:** Idade é coluna **derivada via Prisma virtual field** ou computed property no serviço (`floor((today - data_nascimento) / 365.25)`); jamais persistida (PRD §4.2). Calculada no payload de resposta.
- **D-04:** `Cliente` tem `UNIQUE (tenant_id, cpf)` (PRD §4.2). CPF criptografado complica unique index — solução: armazenar `cpf_hash` (HMAC-SHA256 com `CPF_HASH_KEY` env) ao lado do `cpf` criptografado; unique no `cpf_hash`. Validação de dígito verificador antes de hashear.
- **D-05:** `Passageiro` tem `cliente_id` FK, `is_titular bool`, `parentesco varchar`. Mesmo padrão PII (cpf/passaporte criptografados + hash quando necessário). Sem unique cross-passageiros (familiares podem ter o mesmo CPF inválido por engano; deixar a UX cuidar).
- **D-06:** `FormularioOnboarding` (PRD §4.14): `token` único (64 chars random), `respostas JSONB` (cru), `status` (enviado/respondido/importado/descartado), `cliente_id` (preenchido pós-importação), `tenant_id`, `lgpd_aceite_em TIMESTAMPTZ`, `lgpd_aceite_ip INET`, `lgpd_aceite_user_agent VARCHAR`. Sem decriptografia do JSONB no banco — payload é "in-flight"; quando importado, os campos certos vão pro Cliente criptografados.

### Regras de negócio
- **D-07:** Ao criar Cliente em transação única, o backend cria automaticamente um `Passageiro { is_titular: true, ...mesmos dados }`. PAX-01.
- **D-08:** Soft-delete de Cliente = `deleted_at` + `deleted_by`. Listagens já filtram por `deleted_at IS NULL` (padrão Phase 1). Cliente "arquivado" não impede consultar histórico via `?include_archived=true` (admin only).
- **D-09:** Timeline (`GET /clientes/:id/historico`) — Phase 2 retorna **array vazio + estrutura tipada pronta**. Eventos futuros (emissões, transferências, movimentações, demandas concluídas) preenchem em Fases 4+. Define o contrato agora pra não retrabalhar.
- **D-10:** Validação de CPF: dígito verificador no backend via util `validarCPF(cpf)` em `apps/api/src/lib/cpf.ts`. Erro 400 com `errors: [{code: 'INVALID_CPF', field: 'cpf'}]` no envelope padrão. Frontend valida em tempo real com a mesma função (extraída para `packages/shared`).

### Onboarding público
- **D-11:** Endpoint público `POST /api/v1/public/onboarding/:token` — sem auth. Token é validado, status do form não pode ser `importado`/`descartado`. Rate-limit 10 req/min/IP (mais restritivo que o global). Recaptcha **fora do escopo** no MVP (registrar como deferred).
- **D-12:** Endpoint `GET /api/v1/public/onboarding/:token` — devolve schema do form (campos, validações, tenant nome/logo opcional) pra o frontend renderizar.
- **D-13:** Schema do formulário é **fixo** no MVP (não configurável por tenant). Campos: dados pessoais (nome, sobrenome, CPF, nascimento, e-mail, telefone), passaporte (número, validade), passageiros (lista dinâmica), programas que possui (lista de strings/checkboxes — não cria conta ainda), aceite LGPD.
- **D-14:** Após submissão, status muda `enviado → respondido`. Gestor vê na fila com `GET /api/v1/onboarding/respostas?status=respondido`. Ao clicar "Importar" (`POST /api/v1/onboarding/:id/importar`), backend roda transação: cria/upserta Cliente (match por `cpf_hash` no tenant), cria/upserta Passageiros, salva referências de programas em `cliente.observacoes` ou tabela `cliente_programas_pendentes` (decisão D-19).
- **D-15:** Geração de link: `POST /api/v1/onboarding/links` retorna URL completa `${WEB_ORIGIN}/onboarding/${token}` + QR code base64. Validade default 30 dias (não enforced no MVP — token só é revogado ao mudar status pra `descartado` ou após importação).
- **D-16:** Aceite LGPD obrigatório: checkbox + timestamp + IP + user-agent persistidos. PRD §9.2.

### Permissões
- **D-17:** `admin` e `operador` podem CRUD clientes/passageiros/onboarding (matriz PRD §9.1). Apenas `admin` pode arquivar/restaurar clientes.

### Frontend
- **D-18:** Páginas autenticadas (Huashu): `/clientes` (lista — substitui o EmptyState atual), `/clientes/novo`, `/clientes/:id` (detalhes + tabs Dados / Passageiros / Timeline), `/clientes/:id/editar`, `/onboarding` (fila de respostas). Páginas públicas: `/onboarding/:token` (form sem AppShell, com layout dedicado tipo `<PublicLayout>`).
- **D-19:** "Programas que o cliente possui" no onboarding — captura como **lista livre de strings** no JSONB cru, exibida na tela de revisão como "Programas declarados pelo cliente: Smiles, LATAM Pass, …" pra o gestor cadastrar manualmente na Fase 3. Não cria `contas_programa` automaticamente nesta fase.

### Tabelas Phase 1 a ajustar
- **D-20:** **Remover `Phase1PiiSmoke`** e a rota `/_test/user-by-id-bypass/:id` (rotuladas pra deleção em Phase 1). Migration drop + remoção dos testes obsoletos. Substituir validação de encryptPII pelos novos testes em `Cliente`.
- **D-21:** **Adicionar ESLint guard** `no-prisma-raw-without-tenant-filter` (F-2 do plan-check Phase 1) ANTES de novos endpoints que usem `$queryRaw`. Implementação: ESLint custom rule simples que falha em `prisma.$queryRaw\`SELECT … FROM <não-pgcrypto-helper>\`` sem WHERE tenant_id. Lista de allowlist (`encryption.ts`, etc.) configurável.

### Componentes UI novos (em `@gestormilhas/ui`)
- **D-22:** Novos primitivos: `<DataTable>` (lista de clientes paginada + sortable básico), `<Form>` + `<FormField>` (wrapper sobre TextField com mensagens de erro), `<Tabs>` (para detalhes do cliente), `<Modal>` (confirmações de arquivamento), `<Badge>` (status enviado/respondido/importado), `<DatePicker>` (data de nascimento, passaporte), `<MaskedInput>` (CPF, telefone). Implementar progressivamente, só os necessários.
- **D-23:** Tabela de clientes: paginada (default 25/página), colunas Nome, CPF mascarado, E-mail, Adesão, Status. Busca por nome/e-mail (filtro client-side ou query param simples — preferência por query param pra escalar).
- **D-24:** Layout responsivo: tabela vira lista de cards em mobile (<768px). Forms quebram em colunas única em mobile, duas em desktop.

### Testing
- **D-25:** Testes API: CRUD cliente happy/sad (CPF inválido, CPF duplicado no tenant, soft-delete), criação automática de passageiro titular, fluxo onboarding completo (gerar link → submeter público → importar). Testes web: ClientesPage lista + criação, OnboardingPublicPage submit, ImportReviewPage upsert.
- **D-26:** Smoke script Phase 2 (`scripts/phase2-smoke.sh`): cria cliente via API, lê de volta, edita, soft-delete, gera link onboarding, submete público, importa, verifica passageiro titular criado, audit_logs rows pertinentes. Pluga no walking-skeleton smoke como sucessor.

### Cross-cutting (mantém Phase 1)
- **D-27:** Tenant middleware, envelope `ApiResponse<T>`, pino redact, encryptPII/maskCpf, audit helper, JWT — **reutilizados sem modificação**. Adicionar à allowlist do pino redact os campos novos: `data_nascimento`, `passaporte_validade` (este último é OK ficar plaintext em logs? Não — masquerá pra `****-**-**`).
- **D-28:** Novas chaves de auditoria: `client_created`, `client_updated`, `client_archived`, `client_restored`, `onboarding_link_created`, `onboarding_submitted` (público — `user_id` null), `onboarding_imported`, `onboarding_discarded`.

### Claude's Discretion
- Naming exato de arquivos/handlers/serviços.
- Layout fino da tela de revisão de onboarding (diff side-by-side vs lista simples — escolher o mais simples que entrega valor).
- Implementação detalhada do `<DataTable>` (custom vs adapter de @tanstack/react-table — sugestão: @tanstack/react-table headless por consistência com TanStack Query).
- Implementação ESLint custom rule (em ts ou js).
- Pagination strategy (offset OK no MVP, cursor depois).
- Format do QR code (lib `qrcode` no backend ou no front).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Produto & Requisitos
- `PRD_Gestor_de_Milhas.md` §4.2 (clientes), §4.3 (passageiros), §4.14 (formularios_onboarding), §5 (endpoints), §6.8 (timeline), §9 (segurança/LGPD)
- `.planning/PROJECT.md` — Core Value, Constraints, Key Decisions
- `.planning/REQUIREMENTS.md` — REQs cobertos: CLI-01..06, PAX-01..03, SEC-04
- `.planning/ROADMAP.md` §"Phase 2" + §"Cross-Cutting Contracts"

### Fase 1 (consumida por Fase 2 — NÃO MODIFICAR)
- `.planning/phases/01-foundation-auth-slice/01-CONTEXT.md` (D-01..D-33 — base de decisões)
- `.planning/phases/01-foundation-auth-slice/01-SKELETON.md` (cross-cutting files locked)
- `apps/api/src/middleware/tenant.ts` (tenant `$extends` + `tenantGuard`)
- `apps/api/src/lib/encryption.ts` (encryptPII/decryptPII/maskCpf)
- `apps/api/src/lib/audit.ts` (helper de auditoria)
- `apps/api/src/lib/logger.ts` (pino redact)
- `apps/api/src/lib/prisma.ts` (cliente base + $extends)
- `apps/api/prisma/schema.prisma` (estender; não recriar)
- `packages/shared/src/api-envelope.ts` (envelope `ApiResponse<T>`)
- `packages/ui/src/components/*` (Button, TextField, AppShell, EmptyState, Toast — reaproveitar)
- `apps/web/src/lib/api-client.ts` (refresh-singleton — apenas adicionar handlers)

### Design System
- `https://github.com/alchaincyf/huashu-design` (commit pinado `55ff7cc0` — ver `packages/ui/src/tokens.ts`)
- `packages/ui/src/tokens.ts` (tokens vivos)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets (Phase 1)
- **Tenant middleware**: já injeta `tenant_id` no requestContext via JWT. Toda query Prisma é auto-filtrada. Não precisa replicar lógica.
- **encryptPII/decryptPII/maskCpf**: helpers prontos pra uso direto em Cliente/Passageiro. `PII_ENCRYPTION_KEY` já está nos envs.
- **audit() helper**: chama sem se preocupar com tenant/user defaults (vêm do contexto). Phase 2 só adiciona novas constantes de `action`.
- **ApiResponse envelope + helpers `ok`/`fail`/`failMany`**: usar em todos os endpoints novos.
- **UI primitives**: Button, TextField, Logo, AuthLayout, AppShell, EmptyState, Toast. Form mais complexo (`Modal`, `Tabs`, `DataTable`) será adicionado em `packages/ui` nesta fase.
- **apiClient com refresh-singleton**: usar `apiClient.get/post/patch/delete` direto.

### Established Patterns
- Workspace monorepo: alterações em `packages/shared` precisam de bump de tipo + rebuild antes de `apps/web` consumir.
- Testes API: docker-compose test DB (porta 5433); migrations rodam via `prisma migrate deploy` no setup.
- Testes web: vitest + @testing-library/react.
- Schema Prisma usa `@@map`/`@map` para nomes snake_case no banco; código TS usa camelCase.
- Idempotência: seeds usam `upsert` por chave única.

### Integration Points
- Endpoints novos colam em `apps/api/src/app.ts` no mesmo prefix `/api/v1`. Endpoints públicos sob `/api/v1/public/*` — bypass de auth via configuração no plugin (não no middleware global).
- Frontend rotas públicas (`/onboarding/:token`) NÃO usam `<RequireAuth>` nem `<AuthenticatedLayout>` — usam `<PublicLayout>` novo (logo do tenant + form + footer LGPD).

</code_context>

<specifics>
## Specific Ideas

- Importação de onboarding **idempotente**: rodar duas vezes não deve duplicar cliente/passageiros (upsert por `cpf_hash`). PRD §15.2 ponto 4 indica que migração de Notion ainda precisa de importador CSV (deferido pra fase futura — captura aqui no deferred).
- Soft-delete de cliente com passageiros: passageiros são "arrastados" para soft-deleted também (cascading soft-delete via flag, não Prisma cascade hard delete). Decisão: SIM, manter consistência cliente↔passageiro arquivado.
- Mascaramento de CPF nas listagens: por padrão `***.***.***-XX`. Apenas o detalhe do cliente (autenticado, com `Authorization: Bearer …` válido) e exportações explícitas mostram CPF completo decriptografado.
- Validação no front: idealmente reusar o mesmo schema Zod do back via `@gestormilhas/shared` (já é o padrão Phase 1 para auth).
- O usuário mencionou em memória persistente: **verificação cruzada entre páginas/fluxos é mandatória**. Aplicar aqui significa: testes de integração que tracam o ciclo `criar cliente → criar passageiro titular → soft-delete → restaurar → upsert via onboarding` em uma única suite, garantindo que a tabela `Cliente` permanece a única fonte da verdade.

</specifics>

<deferred>
## Deferred Ideas

- **Recaptcha / proteção anti-spam no onboarding público** — adicionar antes de divulgar o link em massa. Provider: Cloudflare Turnstile (sem custo). Para MVP, rate-limit + token único basta.
- **Importador CSV do Notion** (PRD §15.2) — criar quando os primeiros gestores forem migrar; provavelmente após Fase 3 quando livro-caixa estiver pronto.
- **Configuração de schema do formulário por tenant** — Fase 2.5+. MVP usa schema fixo.
- **Audit trail de visualização de PII** (quem viu CPF de qual cliente quando) — Fase 3+ junto com cofre.
- **Validação de e-mail por confirmação no onboarding** — gera link, expira em 24h. Fase 2.5+ se houver demanda.
- **Bulk operations** (importar planilha de clientes, arquivar múltiplos) — pós-MVP.
- **Lembretes derivados do cadastro do cliente** (passaporte vencendo D-180, aniversário, renovação contrato D-30) — Fase 6 quando o motor de lembretes estiver completo. PRD §4.2 menciona isso; só registrar agora.

</deferred>

---

*Phase: 2-Clientes + Passageiros + Onboarding*
*Context gathered: 2026-06-12*
