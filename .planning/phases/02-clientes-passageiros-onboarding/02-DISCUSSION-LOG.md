# Phase 2: Clientes + Passageiros + Onboarding - Discussion Log

> **Audit trail only.** Decisions are captured in CONTEXT.md.

**Date:** 2026-06-12
**Phase:** 02-clientes-passageiros-onboarding
**Mode:** `--auto` (recommended defaults; rationale aligned com workflow_defaults memory: MVP-first + verificação cruzada + Huashu Design)
**Areas discussed:** Schema PII, Idade derivada, CPF unique + criptografado, Onboarding público, Permissões, Frontend, Cleanup Phase 1

---

## Schema PII (clientes/passageiros criptografados)

| Option | Description | Selected |
|--------|-------------|----------|
| Reusar `encryptPII()` Phase 1 em colunas bytea | Helper pronto, padrão consistente | ✓ |
| Reescrever com app-level AES-GCM | Mais flexível, mais código | |
| Deixar plaintext + redact em logs | Frágil; LGPD descartado | |

**Choice:** reusar helper. `cpf_hash` HMAC-SHA256 ao lado pra preservar unique sem expor plaintext.

---

## Idade calculada vs armazenada

PRD §4.2 é explícito: idade NUNCA armazenada. Computada via virtual field/serviço a cada leitura. Sem trade-off real.

---

## Onboarding público

| Option | Description | Selected |
|--------|-------------|----------|
| Token único 64-char + rate-limit + status machine | Simples, suficiente pro MVP | ✓ |
| Token + recaptcha/turnstile | Anti-spam forte, requer integração externa | Deferred |
| Login com magic link | UX confusa pro cliente final | |

**Choice:** token + rate-limit 10/min/IP. Turnstile registrado como deferred (gratuito, fácil adicionar depois).

| Option | Description | Selected |
|--------|-------------|----------|
| Schema fixo no MVP | Mais rápido, suficiente p/ primeiros gestores | ✓ |
| Schema configurável por tenant | Power feature, complexo | Deferred |

**Choice:** fixo.

| Option | Description | Selected |
|--------|-------------|----------|
| Importação cria placeholders de contas_programa | Acopla com Fase 3, antecipa schema | |
| Importação salva "programas declarados" como lista crua | Loose-coupling com Fase 3 | ✓ |

**Choice:** loose-coupling. Gestor cadastra contas reais na Fase 3 a partir do texto que o cliente declarou.

---

## Cleanup Phase 1

| Item | Decision |
|------|----------|
| `Phase1PiiSmoke` table | Drop nesta fase, migration |
| `/_test/user-by-id-bypass/:id` rota | Remover |
| F-2 ESLint guard no-prisma-raw-without-tenant-filter | Implementar agora (antes de mais raw queries) |
| F-7 timing constante em login | Deferred (não-bloqueador MVP) |

---

## UI Components a adicionar

DataTable, Form/FormField, Tabs, Modal, Badge, DatePicker, MaskedInput. Cada um implementado just-in-time conforme a tela precisar — não tudo upfront.

---

## Claude's Discretion

- Naming, layout fino de revisão de onboarding, pagination strategy (offset MVP), QR code lib.

## Deferred Ideas

- Cloudflare Turnstile no público
- Importador CSV do Notion
- Schema configurável por tenant
- Audit trail de visualização de PII
- Validação de e-mail por confirmação
- Bulk operations
- Lembretes derivados de cliente (Fase 6)
