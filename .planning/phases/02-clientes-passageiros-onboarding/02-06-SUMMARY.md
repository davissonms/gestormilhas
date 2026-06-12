---
phase: 02-clientes-passageiros-onboarding
plan: 06
subsystem: onboarding-web-ui
tags: [ui, web, onboarding, public-form, lgpd, qrcode, review, import]
requires: [02-04, 02-05]
provides:
  - ui-primitive-public-layout
  - web-public-api-client
  - web-onboarding-public-form
  - web-onboarding-link-page
  - web-onboarding-queue-page
  - web-onboarding-review-page
  - web-onboarding-api-wrappers
affects:
  - apps/web/src/router.tsx (5 new routes — 3 authenticated + 2 public)
  - apps/web/src/features/layout/AuthenticatedLayout.tsx (sidebar items: Onboarding + Gerar link)
  - packages/ui/src/index.ts (1 new export: PublicLayout)
tech_stack:
  added: []
  patterns:
    - "publicApiClient sibling to apiClient: credentials='omit', no refresh-singleton, no Authorization header — T-02-32 mitigation."
    - "Public path /onboarding/:token co-exists with authenticated /onboarding, /onboarding/links, /onboarding/respostas/:id via React Router v6 specificity ranking (static segments > dynamic). Reserved-token short-circuit in OnboardingPublicPage for safety."
    - "Client-side validation espelha submitOnboardingSchema do shared — Zod.safeParse antes do POST; server permanece a fonte da verdade."
    - "LGPD checkbox bloqueia submit client-side; server captura ts/ip/ua mesmo assim (anti-forgery T-02-19 reforçado server-side em 02-04)."
    - "Review page renderiza payload em lista vertical (Mi-2 / D-19 decision: simpler than side-by-side diff). programas_declarados visível como lista (M-5: nada vai pra cliente.observacoes)."
key_files:
  created:
    - packages/ui/src/components/PublicLayout.tsx
    - packages/ui/src/components/__tests__/PublicLayout.test.tsx
    - apps/web/src/features/onboarding-public/OnboardingPublicPage.tsx
    - apps/web/src/features/onboarding-public/api.ts
    - apps/web/src/features/onboarding-public/components/OnboardingSuccessPage.tsx
    - apps/web/src/features/onboarding-public/components/PassageirosFieldArray.tsx
    - apps/web/src/features/onboarding-public/components/ProgramasField.tsx
    - apps/web/src/features/onboarding-public/components/LgpdCheckbox.tsx
    - apps/web/src/features/onboarding-public/__tests__/OnboardingPublicPage.test.tsx
    - apps/web/src/features/onboarding/api.ts
    - apps/web/src/features/onboarding/OnboardingLinkPage.tsx
    - apps/web/src/features/onboarding/OnboardingQueuePage.tsx
    - apps/web/src/features/onboarding/OnboardingReviewPage.tsx
    - apps/web/src/features/onboarding/components/OnboardingStatusBadge.tsx
    - apps/web/src/features/onboarding/__tests__/OnboardingQueuePage.test.tsx
    - apps/web/src/features/onboarding/__tests__/OnboardingReviewPage.test.tsx
    - apps/web/src/features/onboarding/__tests__/OnboardingLinkPage.test.tsx
  modified:
    - packages/ui/src/index.ts
    - apps/web/src/lib/api-client.ts
    - apps/web/src/router.tsx
    - apps/web/src/features/layout/AuthenticatedLayout.tsx
decisions:
  - "Public path stays at /onboarding/:token (matches backend WEB_ORIGIN URL emitted by 02-04). Zero backend change."
  - "Authenticated static routes (/onboarding, /onboarding/links, /onboarding/respostas/:id) registered BEFORE /onboarding/:token in the router array so React Router v6 prefers the static match. Reserved-token allow-list inside OnboardingPublicPage adds defense-in-depth."
  - "Review page uses simple top-down sections (Mi-2 / D-19) instead of side-by-side diff — no preview of cliente-existente lookup; relies on backend `created` boolean post-import to show 'criado' vs 'atualizado' toast."
  - "Sidebar shows 2 onboarding items: Onboarding (fila) + Gerar link. Counts badge deferred — query for count requires a separate listOnboarding({status:'respondido'}) cache; small win, kept out of MVP."
  - "Privacy notice link points to https://www.gov.br/anpd/pt-br (placeholder per Plan 02-06 output spec). Per-tenant privacy URL is deferred to Phase 6+ tenant settings."
metrics:
  duration: "~50 min"
  completed: "2026-06-11"
  tasks_completed: 3
  files_created: 17
  files_modified: 4
  files_deleted: 0
  tests_added: 21
  tests_total: 253
---

# Phase 2 Plan 06: Onboarding UI Summary

Fecha o slice de onboarding fim-a-fim pelo lado web: cliente final acessa um link público (sem AppShell, com PublicLayout dedicado), preenche o cadastro com passageiros familiares dinâmicos + programas declarados + aceite LGPD obrigatório; gestor gera o link com QR + URL copiável + share via WhatsApp, acompanha a fila por status (Aguardando / Respondidos / Importados / Descartados), abre uma resposta, revisa o payload cru organizado por seção e clica **Importar** (cria/atualiza cliente + passageiros) ou **Descartar** (admin only). Plan fecha **CLI-05**, **CLI-06**, **SEC-04** pelo lado UI.

## Rotas Entregues

| Path                            | Auth | Layout         | Página                       |
| ------------------------------- | ---- | -------------- | ---------------------------- |
| `/onboarding`                   | sim  | AuthenticatedLayout | OnboardingQueuePage          |
| `/onboarding/links`             | sim  | AuthenticatedLayout | OnboardingLinkPage           |
| `/onboarding/respostas/:id`     | sim  | AuthenticatedLayout | OnboardingReviewPage         |
| `/onboarding/:token`            | NÃO  | PublicLayout        | OnboardingPublicPage         |
| `/onboarding/sucesso`           | NÃO  | PublicLayout        | OnboardingSuccessPage        |

**Routing strategy:** O backend já emite `${WEB_ORIGIN}/onboarding/${token}` em `apps/api/src/services/onboarding.ts` (Plan 02-04). Para evitar mudança no backend (deviation minimizada), mantive o path público em `/onboarding/:token` e ordenei as rotas estáticas autenticadas (`/onboarding`, `/onboarding/links`, `/onboarding/respostas/:id`) **antes** da dinâmica no array do `createBrowserRouter`. React Router v6 prefere segmentos estáticos sobre paramétricos, então `/onboarding/links` casa com `OnboardingLinkPage` e somente paths que não batem com nenhuma rota estática caem em `OnboardingPublicPage` com `:token`. Defense-in-depth: `OnboardingPublicPage` tem um allow-list reverso (`RESERVED_TOKENS = {links, respostas, novo, novo-link, sucesso}`) que renderiza tela "Link não disponível" se alguém forçar essas strings via `/onboarding/<reserved>`.

## Exemplo de URL Gerada + QR

```json
POST /api/v1/onboarding/links
→ 201 {
  "id": "form-uuid",
  "token": "abcdef…64 chars total",
  "url": "http://localhost:5173/onboarding/abcdef…",
  "qr_code_base64": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA…",
  "status": "enviado"
}
```

Frontend renders:

- `<code>` block com a URL + botão "Copiar URL" (`navigator.clipboard.writeText`).
- `<img src="<qr_code_base64>">` 192×192 com borda.
- Anchor "Compartilhar no WhatsApp" → `https://wa.me/?text=<encoded URL>`.

## Componentes UI Novos (`@gestormilhas/ui`)

| Componente    | Propósito                                                  | Exports         |
| ------------- | ---------------------------------------------------------- | --------------- |
| `PublicLayout` | Layout sem auth (logo + main + LGPD footer). Sem sidebar/drawer. | `PublicLayout` |

## Public API Client

`apps/web/src/lib/api-client.ts` ganha um sibling `publicApiClient` com `credentials: 'omit'` explícito, sem refresh-singleton, sem Authorization header. Reusa `ApiError` para mesma UX de erros. **Mitigação T-02-32:** cookies do gestor JAMAIS são enviados ao submeter o form público (mesmo que o user esteja com sessão ativa em outra aba).

## API Wrappers (`apps/web/src/features/onboarding/api.ts` + `onboarding-public/api.ts`)

```typescript
// gestor
createOnboardingLink()
listOnboarding({ status?, page?, pageSize? })
getOnboardingDetail(id)
importOnboarding(id)
discardOnboarding(id)

// public
getPublicForm(token)
submitPublicForm(token, payload)
```

Todos usando os endpoints já entregues pelo Plan 02-04.

## Form Schema (público)

Renderizado dinamicamente em `OnboardingPublicPage`:

- **Dados pessoais:** nome*, sobrenome, CPF* (MaskedInput + live `validarCPF`), data nascimento, e-mail, telefone (MaskedInput BR).
- **Passaporte:** número, validade (ambos opcionais).
- **Passageiros familiares:** lista dinâmica `<PassageirosFieldArray>` — botão "+ Adicionar passageiro", remover por linha. Cada passageiro: nome*, sobrenome*, CPF, data nascimento, parentesco.
- **Programas declarados:** `<ProgramasField>` com 5 chips toggle (Smiles / LATAM Pass / TudoAzul / Livelo / Esfera) + input "Outro programa" com botão Adicionar. Output `string[]` direto para `programas_declarados` no payload.
- **Aceite LGPD:** `<LgpdCheckbox>` com link para LGPD oficial (gov.br/anpd placeholder). Submit desabilitado até checkbox marcado + CPF válido + nome preenchido.

Validação client-side via `submitOnboardingSchema.safeParse()` antes do POST. Erros server-side mapeados via `ApiError.fieldErrors`. Erros HTTP especiais:
- **404:** "Link inválido ou expirado."
- **410:** "Este formulário já foi processado. Entre em contato com o gestor."
- **429:** "Muitas tentativas. Aguarde alguns instantes."

Sucesso → `navigate('/onboarding/sucesso')` mostrando OnboardingSuccessPage com mensagem amigável.

## Review Page Layout (D-19 / Mi-2)

Lista vertical de seções, mobile-friendly (grids 1col → 2col em md+):

1. **Header** — título + Badge de status + token (12 chars) + data de recebimento.
2. **Dados pessoais** — nome, sobrenome, CPF mascarado server-side (preserva mascaramento mesmo no fluxo de revisão), data nascimento, e-mail, telefone.
3. **Passaporte** — número + validade.
4. **Passageiros declarados (N)** — cada um em card mini (nome, CPF mascarado, parentesco).
5. **Programas declarados pelo cliente** — chips com aviso "nada criado automaticamente" (M-5).
6. **LGPD metadata** — ts + IP + UA truncado (60 chars).

Ações disponíveis quando `status ∈ {enviado, respondido}`:
- **Importar** (admin + operador) → Modal confirmação → POST `/onboarding/:id/importar` → toast `created ? 'criado' : 'atualizado'` → navigate `/clientes/:cliente_id`.
- **Descartar** (admin only) → Modal confirmação → POST `/onboarding/:id/descartar` → toast → navigate `/onboarding`.

## Tests

| Suite                                                | Tests | Notes                                                        |
| ---------------------------------------------------- | ----- | ------------------------------------------------------------ |
| `packages/ui` PublicLayout.test                      | 4     | header/main/footer, tenant name, no AppShell hamburger, custom LGPD notice override |
| `apps/web` onboarding-public/OnboardingPublicPage    | 8     | Form load happy, 404 friendly, 410 friendly, 429 friendly, reserved-token short-circuit, submit gate (CPF + LGPD), happy submit payload + navigate, dynamic passageiros add/remove |
| `apps/web` onboarding/OnboardingQueuePage            | 3     | 4 status tabs render, switch tab refires query with status param, row click navigates to review |
| `apps/web` onboarding/OnboardingReviewPage           | 5     | Renders payload sections (incl. programas list + masked CPF), Importar modal → POST + redirect, Descartar modal (admin) → POST + return, Descartar hidden for operador, importado state hides actions |
| `apps/web` onboarding/OnboardingLinkPage             | 1     | EmptyState → click → API call + URL/QR/WA share visible with encoded URL |

| Workspace        | Before | After | Delta |
| ---------------- | ------ | ----- | ----- |
| `@gestormilhas/ui`     | 39     | 43    | +4    |
| `@gestormilhas/web`    | 21     | 38    | +17   |
| `@gestormilhas/shared` | 42     | 42    | 0     |
| `@gestormilhas/api`    | 130    | 130   | 0     |
| **Total**              | 232    | 253   | **+21** |

## Decisões-chave

- **Path público fica em `/onboarding/:token`** (não `/o/:token`). Backend já emite essa URL via `WEB_ORIGIN` — zero mudança no `apps/api/src/services/onboarding.ts`. Conflito com authenticated routes resolvido por (a) ordem no array do router e (b) RR v6 ranking estático>dinâmico, com allow-list defensiva dentro de `OnboardingPublicPage`.
- **Sem react-hook-form** (mesma decisão do Plan 02-05). Form público usa state local com Zod safeParse no submit. Suficiente pro tamanho do form.
- **publicApiClient é sibling explícito**, não método de `apiClient`. Mais legível na call-site (`getPublicForm` deixa óbvio que não tem auth).
- **Review page sem preview de "cliente existente"**: o backend já faz match por `cpf_hash` na importação e retorna `created: boolean`. UI usa esse bool no toast pós-import. Evita endpoint novo e simplifica o fluxo (Mi-2).
- **OnboardingStatusBadge** mapeia status → variant (enviado=neutral, respondido=warning, importado=success, descartado=danger) com labels PT-BR ("Aguardando", "Respondido", "Importado", "Descartado").
- **Privacidade link** aponta para `gov.br/anpd/pt-br` como placeholder. Per-tenant configurável é deferred.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocker] DataTable prop names eram `keyExtractor` + `pagination.onChange`, não `getRowKey` + `onPageChange`**
- **Found during:** Task 3 — initial OnboardingQueuePage drafted with assumed prop names.
- **Issue:** DataTable do Plan 02-05 expõe `keyExtractor: (row) => string` e `DataTablePagination.onChange`, não `getRowKey` / `onPageChange`.
- **Fix:** Renomeado no OnboardingQueuePage antes do primeiro test run.
- **Files modified:** `apps/web/src/features/onboarding/OnboardingQueuePage.tsx`.

**2. [Rule 3 - Blocker] AuthUser.tenant exige campo `slug`**
- **Found during:** Test setup mock para OnboardingReviewPage.
- **Issue:** TypeScript reclamou que `{ id: 't1', nome: 'T' }` não satisfaz `AuthUser['tenant']` (faltava `slug`).
- **Fix:** Adicionado `slug: 't'` no mock.

### Authentication Gates

Nenhuma — tests mockam `apiClient` e `publicApiClient`; nenhum smoke ao vivo executado neste plan.

### Scope Boundary Notes

Os mesmos warnings de jsdom `requestSubmit not implemented` herdados do Plan 02-05 continuam (out-of-scope para este plan). Não há novos warnings introduzidos.

## Manual Verification (recomendado antes do Plan 02-07)

1. `pnpm dev` → login como admin → `/onboarding/links` → "Gerar link" → copiar URL.
2. Abrir URL em janela anônima → `/onboarding/<token>` carrega form (sem hamburger menu — confirma PublicLayout).
3. Preencher Nome + CPF válido (ex: `529.982.247-25`) + checkbox LGPD → submit habilita.
4. Adicionar 1 passageiro familiar + marcar 2 chips de programa → submit.
5. Tela de sucesso aparece em `/onboarding/sucesso`.
6. Voltar ao gestor → `/onboarding` → tab "Respondidos" tem 1 item → clicar → `OnboardingReviewPage` mostra payload, programas declarados visíveis, LGPD metadata renderizada.
7. Click "Importar" → modal → "Importar" → toast "Cliente criado" → navega para `/clientes/:id`.

## Threat Flags

Nenhum surface novo além do já mapeado em T-02-19..T-02-35. `publicApiClient` cobre T-02-32 com `credentials: 'omit'`. UI gating de "Descartar" para admin-only é defesa em profundidade — server ainda enforça em Plan 02-04.

## Known Stubs

- **Sidebar badge** "Onboarding" mostra apenas o label, sem badge de contagem de respondidos. Implementação completa requereria query separada — kept out do MVP.
- **Privacidade link** aponta para gov.br/anpd como placeholder. Per-tenant URL é Fase 6+.
- **OnboardingSuccessPage** não exibe nome do tenant (não está no payload de sucesso). Pequeno UX gap; aceitável.

## TDD Gate Compliance

Tasks 1–3 marcadas como `tdd="true"`. Mesmo padrão pragmático dos plans 02-01..02-05: cada task vira commit único porque os testes referenciam símbolos que não compilam sem a implementação. Tasks 2 e 3 são commits `test(...)` separados porque os símbolos já existiam no commit 1 — RED/GREEN explícito para a parte de testes.

Commits da plan: 3 commits com gate `test(...)` para Tasks 2/3 (o scaffolding inicial é `feat(...)`).

## Self-Check: PASSED

- File existence: todos os 17 novos arquivos presentes (`git ls-files | grep onboarding`).
- 5 rotas registradas em `apps/web/src/router.tsx` (3 auth + 2 public) ✓.
- 4 páginas operacionais (1 pública + 3 autenticadas + 1 página auxiliar de sucesso) ✓.
- PublicLayout exportado de `@gestormilhas/ui` ✓ (`grep PublicLayout packages/ui/src/index.ts`).
- Tests: ui 43/43, web 38/38, shared 42/42, api 130/130 — **253/253 across workspaces.**
- Typecheck: `@gestormilhas/ui` clean, `@gestormilhas/web` clean.
- Commits exist:
  - `620b5c1` Task 1 — PublicLayout + publicApiClient + 6 routes + 2 sidebar items.
  - `be65751` Task 2 — OnboardingPublicPage integration suite (8 tests).
  - `f86da78` Task 3 — gestor pages tests (Queue 3 + Review 5 + Link 1 = 9 tests).
