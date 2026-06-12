# Phase 1 Plan-Check Report

**Date:** 2026-06-11
**Verdict:** PASS-WITH-NOTES
**Plans reviewed:** 5 (01-01 through 01-05)
**Mode:** Adversarial goal-backward verification

---

## Executive Summary

The five plans collectively deliver the Phase 1 walking-skeleton goal. The wave structure (1 → 2 [02, 03 parallel] → 3 → 4) is sound, the locked decisions D-01..D-33 are honored, the [BLOCKING] Prisma migrate is correctly placed inside 01-03 Task 2 step 0 before any integration code runs, and the cross-cutting contracts (tenant `$extends`, `audit()`, `encryptPII/decryptPII`, `ApiResponse<T>`, UI primitives, Tailwind tokens) are production-grade enough for Phases 2-6 to consume without rework. Threat model in 01-03 covers every high-severity item (cross-tenant, brute force, JWT theft, PII at-rest/in-logs, SQLi, CSRF, audit tamper, privilege escalation) with `mitigate` disposition. Smoke script in 01-05 is a credible end-to-end proof and reuses the cross-tenant integration test rather than reimplementing the attack in shell — pragmatic and defensible.

Notable findings below are MINOR — none block execution.

---

## Per-Success-Criterion Coverage

| SC | Description | Covered By | Verifier | Status |
|----|-------------|------------|----------|--------|
| SC1 | Login with email/senha → JWT with `tenant_id` | 01-03 Task 2 (login route + jwt.ts), 01-03 Task 3 (auth-login.test.ts), 01-04 Task 2 (LoginPage), 01-05 Task 3 (smoke step 4-5) | JWT payload decoded; tenant_id asserted | COVERED |
| SC2 | `/clientes` renderiza vazia com Huashu + responsiva | 01-02 Task 2 (tokens), 01-02 Task 3 (AppShell drawer test), 01-04 Task 2 (ClientesPage + EmptyState), 01-04 verification (375px DevTools) | AppShell.test.tsx + LoginPage smoke + manual viewport | COVERED |
| SC3 | Cross-tenant → 403 + audit_logs entry | 01-03 Task 2 (tenantGuard + audit()), 01-03 Task 3 (cross-tenant-block.test.ts), 01-05 Task 3 (smoke step 10 re-runs the integration test) | Integration test asserts tenant_id of attacker, entity_id of victim, action='cross_tenant_block' | COVERED |
| SC4 | CPF/passaporte/data_nascimento masked in logs + encrypted at-rest | 01-03 Task 1 (logger redact + encryption helpers), 01-03 Task 3 (log-redaction.test.ts + encryption.test.ts), 01-05 Task 3 (smoke steps 11-12) | Memory-stream pino capture + raw SQL bytes inspection | COVERED |
| SC5 | Tables with tenant_id, UUID PK, TIMESTAMPTZ, soft-delete, audit | 01-03 Task 1 (schema.prisma), 01-03 Task 2 (migrate), 01-03 verification step 3 (`\d "AuditLog"`) | `\dt` + `\d` inspection in 01-03 verification + 01-WALKING-SKELETON-PROOF mapping | COVERED |

All five SC have at least one passing automated assertion and one observable artifact.

---

## REQ-ID Coverage

| REQ-ID | Plan(s) (frontmatter) | Implementing Task | Verifier | Status |
|--------|------------------------|-------------------|----------|--------|
| CORE-01 | 01-03, 01-04 | 01-03 Task 2 (auth routes + JWT), 01-04 Task 2 (LoginPage flow) | auth-login.test.ts + LoginPage.test.tsx + smoke | COVERED |
| CORE-02 | 01-03 | 01-03 Task 2 (tenant `$extends` + tenantGuard), Task 3 (cross-tenant-block.test.ts) | Integration test + smoke step 10 | COVERED |
| CORE-03 | 01-01, 01-03 | 01-01 Task 1 (init-db.sql extensions), 01-03 Task 1 (Prisma schema), 01-03 Task 2 (migrate) | `prisma validate` + `\dt`/`\d` SQL inspection | COVERED |
| UX-01 | 01-02, 01-04 | 01-02 Task 2 (Huashu tokens extracted), 01-02 Task 3 (7 primitives), 01-04 Task 2 (pages consume `@gestormilhas/ui`) | UI component tests + LoginPage.test.tsx + manual visual | COVERED |
| UX-02 | 01-02, 01-04 | 01-02 Task 3 (AppShell drawer behavior test), 01-04 verification (375px DevTools) | AppShell.test.tsx + manual viewport | COVERED |
| SEC-01 | 01-03 | 01-03 Task 1 (Role enum admin/operador), Task 2 (JWT carries role + auth middleware) | auth-login.test.ts (role decoded in JWT payload) | COVERED |
| SEC-02 | 01-03 | 01-03 Task 1 (logger redact + encryption helpers), Task 3 (log-redaction.test.ts + encryption.test.ts) | Memory-stream pino + raw SQL bytes assertion | COVERED |
| SEC-05 | 01-03, 01-05 | 01-03 Task 1 (AuditLog append-only schema), Task 2 (audit() helper + call sites: login/logout/refresh/cross-tenant), 01-05 smoke step 9 | Integration tests assert rows; smoke counts >=2 login_success | COVERED |

**Coverage: 8/8 REQ-IDs.** Every REQ-ID appears in at least one plan's `requirements:` frontmatter and is delivered by a task with an automated verifier.

---

## Cross-Cutting Contract Quality (Phases 2-6 consumers)

| Contract | Established In | Production-Grade? | Notes |
|----------|----------------|-------------------|-------|
| `ApiResponse<T>` envelope | 01-02 Task 1 | YES | Exact D-26 shape; helpers `ok`/`fail`/`failMany`; tested |
| Tenant `$extends` middleware | 01-03 Task 2 | YES (with reservation) | Covers findUnique/findMany/findFirst/count/aggregate/update/updateMany/delete/deleteMany + soft-delete injection. Reservation noted in findings F-2. |
| `audit()` helper | 01-03 Task 2 | YES | Bypasses tenant extension (correct), never-throws contract, tenant/user defaults from context |
| `encryptPII`/`decryptPII` | 01-03 Task 1 | YES | pgcrypto round-trip proven; smoke table `Phase1PiiSmoke` is the right call (do not invent fake clientes table) |
| pino logger with redact | 01-03 Task 1 | YES | Covers password/token/cookie/authorization + custom CPF serializer; tested via in-memory stream capture |
| JWT lib (access + refresh + rotation) | 01-03 Task 2 | YES | TTLs from env; refresh stored as hash; revoked_at enforced; rotation on each refresh |
| argon2id password lib | 01-03 Task 2 | YES | Parameters explicit (memoryCost 19456, timeCost 2, parallelism 1) |
| Huashu tokens + Tailwind config | 01-02 Task 2 | YES (with reservation) | Strategy is clear: clone → extract → mirror in Tailwind. Reservation noted in findings F-3. |
| 7 UI primitives | 01-02 Task 3 | YES | Each with typed Props, ref forwarding, ARIA, tests |

---

## Wave Structure & Parallelism

```
Wave 1: 01-01 (scaffold)
Wave 2: 01-02 (shared + UI)   ||   01-03 (API + auth + tests)
Wave 3: 01-04 (web app)         [depends 02, 03]
Wave 4: 01-05 (CI + seeds + smoke proof)
```

**File overlap check (Wave 2 parallel: 01-02 vs 01-03):** Zero overlap.
- 01-02 writes only to `packages/shared/**`, `packages/ui/**`, `apps/web/tailwind.config.ts`, `apps/web/postcss.config.cjs`, `apps/web/src/styles/globals.css`, `scripts/clone-huashu.sh`.
- 01-03 writes only to `apps/api/**`.
- Intersection: empty. Safe to parallelize.

**Dependency graph:** Acyclic, no forward references, no missing references. Wave numbers consistent with `depends_on`.

---

## Findings

### Critical (BLOCKER)
None.

### Major (WARNING)
None.

### Minor (informational)

**F-1 — 01-04 RequireAuth silent refresh duplicates apiClient's auto-refresh logic**
- The plan has `apiClient.ts` doing a one-shot refresh on 401 (Task 1 step 5) AND `RequireAuth.tsx` doing a silent refresh on mount when no in-memory token exists (Task 2 behavior).
- These are two different code paths covering related cases (RequireAuth = page reload with valid cookie but empty memory; apiClient = mid-session expiry). Both are needed and correct, but the plan should make explicit that they coordinate via `authStorage` so a refresh in flight is not duplicated.
- **Recommendation (non-blocking):** During execution, add a `refreshInFlightPromise` singleton in `auth-storage.ts` or `api-client.ts` to deduplicate concurrent refresh calls. Note in 01-04-SUMMARY.md.

**F-2 — Tenant `$extends` raw-query bypass not addressed**
- Plan correctly notes login flow uses `prismaBase` (raw, unscoped) to find user across tenants. Plan also correctly states `audit()` writes via `prismaBase`. These are intentional.
- However: `$queryRaw` calls anywhere in future phases would bypass the tenant extension. Plan 01-03 does not mention adding an ESLint rule or runtime guard against `$queryRaw` in Phases 2-6 code.
- **Recommendation (non-blocking):** Add to 01-03-SUMMARY.md a "known gap" note + create a follow-up issue for Phase 2 to add an ESLint custom rule `no-prisma-raw-without-tenant-filter` or equivalent code review checklist.

**F-3 — Huashu Design token extraction is graceful-degrade (acceptable but document)**
- 01-02 Task 2 says: "If Huashu Design source structure differs from expectations, fall back to documenting what was found and extracting whatever is canonical." This is pragmatic for a third-party design system whose internal layout you cannot guarantee.
- D-21 specifies the strategy (clone, extract tokens, adapt to Tailwind). The plan implements D-21 faithfully. The fallback language is realistic — Huashu is a real repo with unknown internal organization.
- **Recommendation (non-blocking):** 01-02-SUMMARY.md must document exactly which tokens were extracted vs. interpreted "in the spirit of," and the pinned commit SHA. Plan already requires this in the `<output>` section — confirmed.

**F-4 — Smoke script step 10 delegates to integration test (pragmatic — accept)**
- The smoke script (01-05 Task 3 step 10) does NOT reimplement the cross-tenant attack in curl/shell. Instead it re-invokes `pnpm test -- cross-tenant-block`.
- This is correct: reimplementing the attack in shell would require either a test-only route to exist in production code (bad) or duplicating Prisma access from a script (worse). Using the integration test as the smoke evidence is honest and reproducible.
- The plan should make clear in 01-WALKING-SKELETON-PROOF.md that "smoke step 10 = integration test rerun" — already implied in the mapping table; confirmed.

**F-5 — Rate-limit on /auth/login is global+per-route but key not specified**
- 01-03 Task 1 says `@fastify/rate-limit` global `{ max: 100, timeWindow: '1 minute' }` + tighter limit per-route on `/auth/login` (10/min/IP).
- Per-route limit needs an explicit key (default is IP; explicit is safer). Plan does not specify `keyGenerator` — default IP-based is implied by "10/min/IP" but should be explicit during execution.
- **Recommendation (non-blocking):** Implement with `keyGenerator: (req) => req.ip` and document in 01-03-SUMMARY.md.

**F-6 — No scope creep detected**
- All work in 01-01..01-05 belongs to Phase 1. No Phase 2+ work (clientes CRUD, programs, emissions) bleeds in. `GET /clientes` is correctly a placeholder returning `[]` to exercise the auth+tenant chain. The `Phase1PiiSmoke` table is explicitly labeled as a smoke-only target to be repurposed in Phase 2 — correct.

**F-7 — Threat model coverage on T-01-C-12 (login enumeration timing)**
- 01-03 threat model accepts identical 401 responses for unknown email vs wrong password but NOTES that identical TIMING is not enforced ("accepted — Phase 1 MVP"). This is a conscious accept with clear rationale. Acceptable for MVP; flag for Phase 2 hardening review.

---

## Context Compliance (CONTEXT.md D-01..D-33)

Spot-checked every numbered decision against tasks:

| Decision | Status | Evidence |
|----------|--------|----------|
| D-01 pnpm workspaces | OK | 01-01 Task 1 + Task 2 |
| D-02 Fastify+TS | OK | 01-03 Task 1 |
| D-03 Prisma | OK | 01-03 Task 1 + Task 2 |
| D-04 PG16 + pgcrypto + uuid-ossp | OK | 01-01 Task 1 (init-db.sql) + 01-03 Task 1 (schema extensions block) |
| D-05 Vite+React+Tailwind+Router+Query | OK | 01-01 Task 2 deps + 01-04 Task 1 |
| D-06 Zod shared | OK | 01-02 Task 1 |
| D-07 dotenv+Zod fail-fast | OK | 01-03 Task 1 (config/env.ts) |
| D-08 JWT 15m + refresh 7d httpOnly | OK | 01-03 Task 2 (jwt.ts + routes/auth.ts) |
| D-09 argon2id | OK | 01-03 Task 2 (password.ts) |
| D-10 Tenant middleware global + $extends | OK | 01-03 Task 2 (middleware/tenant.ts) |
| D-11 cross-tenant → 403 + audit | OK | 01-03 Task 2 (tenantGuard) + Task 3 (test) |
| D-12 Roles admin/operador | OK | 01-03 Task 1 (Role enum) |
| D-13..D-17 Schema tables | OK | 01-03 Task 1 (schema.prisma) |
| D-18 pgcrypto for PII + smoke table | OK | 01-03 Task 1 (encryption.ts + Phase1PiiSmoke) |
| D-19 pino redact | OK | 01-03 Task 1 (logger.ts) + Task 3 (log-redaction.test) |
| D-20 audit() helper | OK | 01-03 Task 2 (lib/audit.ts) |
| D-21 Huashu clone + token extraction | OK | 01-02 Task 2 |
| D-22 7 primitives | OK | 01-02 Task 3 |
| D-23 Responsive (sm/md/lg/xl, drawer) | OK | 01-02 Task 3 (AppShell drawer test) |
| D-24 No dark mode, tokens prepared | OK | 01-02 Task 2 (CSS vars) |
| D-25 /login, /clientes, /logout + RequireAuth | OK | 01-04 Task 2 (router.tsx) |
| D-26 /api/v1 envelope | OK | 01-02 Task 1 (envelope) + 01-03 Task 2 (routes) |
| D-27 Endpoints list | OK | 01-03 Task 2 |
| D-28 CORS WEB_ORIGIN + credentials | OK | 01-03 Task 1 (app.ts) + 01-04 Task 1 (apiClient credentials:'include') |
| D-29 Vitest + testcontainers | OK | 01-03 Task 3 (test/setup.ts) |
| D-30 GitHub Actions 3 jobs | OK | 01-05 Task 2 (ci.yml) |
| D-31 Seeds 2 tenants + 1 admin each | OK | 01-05 Task 1 (seed.ts) |
| D-32 Docker Compose Postgres | OK | 01-01 Task 1 (docker-compose.yml) |
| D-33 README <10min setup | OK | 01-01 Task 1 (README) |

**No deferred ideas implemented.** 2FA/OAuth, password reset by email, dark mode, i18n, observability, plan limits, CSV import are all absent from plans. Correct.

---

## Recommendation

PASS-WITH-NOTES. Proceed to execution. Address findings F-1, F-2, F-5 during execution (each fits inside its respective SUMMARY.md output as a documented note or one-line code addition). F-3, F-4, F-6, F-7 are accepted documentation/clarification points with no code change required.
