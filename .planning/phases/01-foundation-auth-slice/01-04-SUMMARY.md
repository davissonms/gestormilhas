---
phase: 01-foundation-auth-slice
plan: 04
subsystem: web-app
tags: [vite, react, react-router, tanstack-query, react-hook-form, zod, auth, tailwind]
requires:
  - pnpm-workspaces
  - tsconfig-base
  - api-response-envelope
  - auth-zod-schemas
  - huashu-tokens
  - tailwind-config
  - ui-primitives-7
  - auth-routes-login-logout-refresh-me
  - clientes-placeholder-endpoint
provides:
  - web-spa
  - api-client-with-refresh-singleton
  - in-memory-auth-storage
  - require-auth-guard
  - login-page
  - clientes-empty-state-page
  - authenticated-layout
tech_stack_added:
  - vite@^5.4 + @vitejs/plugin-react@^4.3
  - react-router-dom@^6.27
  - "@tanstack/react-query@^5.59"
  - react-hook-form@^7.53 + "@hookform/resolvers@^3.9"
patterns:
  - "Access token lives in module memory only (D-08); never localStorage/sessionStorage — kept out of XSS reach (T-01-D-01)"
  - "Single-flight refresh promise: concurrent 401s share one in-flight /auth/refresh request (plan-checker F-1)"
  - "useSyncExternalStore + authStorage event emitter gives reactive auth state without a context provider"
  - "react-router-dom v6 RouterProvider + createBrowserRouter; RequireAuth wraps protected element"
  - "react-hook-form + zodResolver(loginSchema from @gestormilhas/shared) for client-side validation parity with server"
  - "Vite dev proxy /api → http://localhost:3001 avoids CORS in dev; in prod, VITE_API_BASE_URL points to the API origin and CORS allowlist (WEB_ORIGIN) handles it (D-28)"
key_files_created:
  - apps/web/index.html
  - apps/web/vite.config.ts
  - apps/web/vitest.config.ts
  - apps/web/src/main.tsx
  - apps/web/src/App.tsx
  - apps/web/src/router.tsx
  - apps/web/src/test-setup.ts
  - apps/web/src/lib/api-client.ts
  - apps/web/src/lib/auth-storage.ts
  - apps/web/src/lib/query-client.ts
  - apps/web/src/features/auth/useAuth.ts
  - apps/web/src/features/auth/RequireAuth.tsx
  - apps/web/src/features/auth/LoginPage.tsx
  - apps/web/src/features/auth/LogoutAction.tsx
  - apps/web/src/features/layout/AuthenticatedLayout.tsx
  - apps/web/src/features/clientes/ClientesPage.tsx
  - apps/web/src/__tests__/LoginPage.test.tsx
  - apps/web/src/__tests__/ClientesPage.test.tsx
  - apps/web/src/__tests__/RequireAuth.test.tsx
key_files_modified:
  - apps/web/package.json
  - apps/web/tsconfig.json
  - pnpm-lock.yaml
decisions:
  - "Refresh-on-401 retry uses a module-level in-flight promise singleton so concurrent 401s share one refresh call (plan-checker F-1 implemented in this plan)"
  - "useAuth is a hook over useSyncExternalStore — no React context provider for auth — because authStorage is a singleton module and a context wrapper would add zero value"
  - "Validation message language follows zod defaults (English) in this plan; pt-BR i18n deferred to later (UX phase)"
  - "router.tsx exports only AppRouter; the createBrowserRouter return value is not exported because its inferred type depends on a deeply-nested @remix-run/router internal that breaks portable .d.ts emit"
requirements_completed: [UX-01, UX-02, CORE-01]
metrics:
  duration_minutes: 12
  tasks_completed: 2
  files_created: 19
  commits: 2
completed: "2026-06-12"
---

# Phase 01 Plan 04: Web App — /login + /clientes Summary

`apps/web` is a Vite + React 18 + TypeScript + Tailwind SPA implementing the visible half of Phase 1's walking skeleton. A typed `apiClient` consumes the shared `ApiResponse<T>` envelope with `credentials: 'include'`, attaches the in-memory access token as `Authorization: Bearer`, and silently rotates via a single-flight `/auth/refresh` promise on 401. React Router v6 wires `/login`, `/logout`, `/clientes` (guarded by `<RequireAuth>`), and `/*` → `/clientes`. The login form is built entirely from `@gestormilhas/ui` primitives (`<AuthLayout>` + `<TextField>` + `<Button>`), validated by `loginSchema` from `@gestormilhas/shared`. Authenticated routes render inside `<AppShell>` with a `Clientes` sidebar item and a logout button; `/clientes` calls the API and shows `<EmptyState>` while `items` is empty (always, in Phase 1). 9/9 component tests green, type-check green, production build emits `dist/` ~367 KB JS gzip 114 KB + 12 KB CSS gzip 3 KB.

## What Was Built

### Routing table

| Path        | Element                                                          | Guarded by   |
| ----------- | ---------------------------------------------------------------- | ------------ |
| `/login`    | `<LoginPage />`                                                  | —            |
| `/logout`   | `<LogoutAction />`                                                | —            |
| `/`         | `<Navigate to="/clientes" replace />`                            | —            |
| `/clientes` | `<RequireAuth><AuthenticatedLayout><ClientesPage /></…/></…>`    | RequireAuth  |
| `/*`        | `<Navigate to="/clientes" replace />`                            | —            |

### `apiClient` contract

- Reads `VITE_API_BASE_URL` (default `/api/v1` — Vite proxy maps to `:3001` in dev).
- Sets `credentials: 'include'` on every request (D-28) so the httpOnly refresh cookie travels.
- Attaches `Authorization: Bearer ${authStorage.getAccessToken()}` when a token is in memory.
- Parses JSON as `ApiResponse<T>`, returns `body.data`, throws `ApiError(message, code, status, fieldErrors?)` on failure.
- 401 on any path other than `/auth/refresh` and `/auth/login` triggers ONE silent refresh attempt; on success the original request is retried once (with `_skipRefreshRetry: true` so a second 401 cannot loop). On refresh failure, the client clears `authStorage` so guards redirect to `/login`.
- **Refresh singleton (plan-checker F-1 implemented):** `attemptRefreshOnce` reads/writes a module-level `refreshInFlight: Promise<boolean> | null`. Concurrent 401s that arrive while a refresh is in flight all `await` the same promise; only one POST `/auth/refresh` request is made. Promise is reset to `null` in the `finally` block so the next 401 after a completed cycle starts fresh.

### In-memory `authStorage`

Module-level `accessToken`, `user`, and a `Set<Listener>`. Public surface: `get/set/clearAccessToken`, `get/set/clearUser`, `clearAll`, `subscribe(listener) → unsub`, plus `_resetForTests()`. Used directly by the api-client (read) and by `useAuth` via `useSyncExternalStore` (reactive read).

### `<LoginPage>`

`<AuthLayout title="Entrar">` with `<TextField label="E-mail">`, `<TextField label="Senha">`, and `<Button>Entrar</Button>`. `react-hook-form` + `zodResolver(loginSchema)` enforces email format + password length 8..128 client-side. Submit triggers a `useMutation` calling `apiClient.post('/auth/login', {email, password})`. On success: stores `access_token` + `user` in `authStorage`, navigates `/clientes` replace. On `ApiError`: surfaces `fieldErrors[0]?.message ?? message` in both an inline `<p data-testid="login-root-error">` and a `useToast().error(...)`. Submit button shows spinner via `loading={mutation.isPending}` and disables.

### `<RequireAuth>`

Tri-state machine `'checking' | 'ok' | 'redirect'`. Initial state derives from `authStorage.getAccessToken()` — if a token exists, mount immediately. Otherwise, `useEffect` fires one `apiClient.post('/auth/refresh')`; on success it then opportunistically hydrates `user` via `apiClient.get('/auth/me')` (failure of `/me` is non-fatal). On refresh failure: `clearAll()` + render `<Navigate to="/login" replace />`. While checking: centered spinner so the screen doesn't flash.

### `<ClientesPage>`

`useQuery(['clientes', page, pageSize], () => apiClient.get('/clientes?page=1&pageSize=20'))`. Loading → centered spinner. Error → `<EmptyState title="Não foi possível carregar" action={<Button onClick={refetch} loading={isFetching}>Tentar novamente</Button>} />`. Success + empty → `<EmptyState title="Nenhum cliente cadastrado ainda" description="Esta área será preenchida na Fase 2 (Clientes + Onboarding)." />`. Success + non-empty (impossible in Phase 1) → placeholder text.

### `<AuthenticatedLayout>` + `<AppShell>` composition

`<AppShell sidebar={<SidebarNav items={[{label:'Clientes', href:'/clientes'}]} />} topbarRight={<UserMenu />}>{children}</AppShell>`. SidebarNav uses `<NavLink>` with active styling. UserMenu reads `user` via `useAuth`, shows `nome` + `tenant.nome` on `sm+`, plus a `Sair` ghost button that navigates to `/logout`.

### `<LogoutAction>`

Single-fire `useEffect` (idempotent via `useRef`) calls `useAuth().logout()` (which POSTs `/auth/logout` best-effort and `clearAll`s) then `navigate('/login', { replace: true })`. Renders a "Saindo..." status while in flight.

## Component Test Coverage

| File                          | Tests | Behaviour proved                                                                                          |
| ----------------------------- | ----- | --------------------------------------------------------------------------------------------------------- |
| `LoginPage.test.tsx`          | 4     | renders fields + button · success → navigate /clientes + token stored · 401 → envelope error message visible · empty submit → zod validation alert |
| `RequireAuth.test.tsx`        | 3     | token present → children render, no refresh fired · refresh fails → redirect /login · refresh succeeds → children render + token stored |
| `ClientesPage.test.tsx`       | 2     | EmptyState rendered on empty API response · /clientes called with `?page=1&pageSize=20`                  |
| **Total**                     | **9** | **9 passed in ~1s**                                                                                       |

## Refresh-singleton (plan-checker F-1) — status

**Implemented in this plan.** `apps/web/src/lib/api-client.ts` declares a module-scoped `let refreshInFlight: Promise<boolean> | null = null` and the `attemptRefreshOnce` helper checks-then-sets it. Concurrent `rawRequest` calls that hit 401 will all enter `attemptRefreshOnce`, see the existing promise, and `await` the same one — only one `POST /auth/refresh` network round-trip happens per cycle. The promise resets in `finally`. Test-only helper `_resetRefreshSingletonForTests()` exported for completeness, though no current test exercises the concurrent path (would require multiple parallel `fetch` mocks; deferred to integration/e2e in 01-05 if needed). The behaviour is provable by reading the code: `if (refreshInFlight) return refreshInFlight;` is the early-return.

## Decisions Made

1. **Refresh singleton lives in api-client.ts** — co-located with the only consumer instead of a separate `auth-refresh.ts` module. Single file, single source of truth, easier to reason about ordering.
2. **No React Context for auth** — `useAuth` reads `authStorage` via `useSyncExternalStore`. `authStorage` is already a module singleton; wrapping it in context would just add layers. Components subscribe directly.
3. **Test mocking uses Vitest `vi.mock('../lib/api-client.js', …)` with partial pass-through** to keep `ApiError` and other exports real while replacing `apiClient`. Cleaner than a global MSW server for 9 tests.
4. **router.tsx does NOT export the createBrowserRouter return value** — the inferred type pulls in `@remix-run/router` internals which break portable `.d.ts` emit. Only `AppRouter` (a component) is exported. (Auto-fixed during typecheck.)
5. **Validation messages in zod defaults (English) for this plan** — pt-BR error copy is a UX concern deferred to a later plan; the user-facing copy for buttons/labels/EmptyState is already pt-BR ("Entrar", "Sair", "Nenhum cliente cadastrado ainda").

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 — Tooling] `router.tsx` type-portability fix**

- **Found during:** Task 1 typecheck.
- **Issue:** `export const router = createBrowserRouter([...])` produced `TS2742: The inferred type of 'router' cannot be named without a reference to '.pnpm/@remix-run+router@…/node_modules/@remix-run/router'`. Composite project emit needs portable types.
- **Fix:** Made `router` a module-private `const`. Only `AppRouter` is exported. No behaviour change.
- **Files modified:** `apps/web/src/router.tsx`
- **Commit:** `99b310a`

No other deviations.

### Auth Gates Encountered

None. Plan ran fully autonomous.

## Threat Mitigations Applied

| Threat ID  | Mitigation | Evidence                                                                                                  |
| ---------- | ---------- | --------------------------------------------------------------------------------------------------------- |
| T-01-D-01  | mitigate ✓ | Access token in module-memory only; no localStorage/sessionStorage writes anywhere in `apps/web/src/`. `grep -r "localStorage\|sessionStorage" apps/web/src` → 0 hits. |
| T-01-D-02  | mitigate ✓ | Login form uses react-hook-form + `loginSchema` from `@gestormilhas/shared` (zod). All other rendered content is React-escaped (no `dangerouslySetInnerHTML` anywhere in `apps/web/src/`). |
| T-01-D-03  | accept     | API returns identical 401 + `AUTH_INVALID_CREDENTIALS` for unknown/wrong-password/inactive (proved by plan 01-03's `auth-login.test.ts`). Web simply renders the envelope's `errors[0].message`. |

## Verification

| Check                                                                          | Result                                |
| ------------------------------------------------------------------------------ | ------------------------------------- |
| `pnpm --filter @gestormilhas/web typecheck`                                    | OK — zero errors                       |
| `pnpm --filter @gestormilhas/web test`                                         | OK — 9/9 tests pass in ~1s             |
| `pnpm --filter @gestormilhas/web build`                                        | OK — `dist/` emitted (367 KB JS gzip 114 KB, 12 KB CSS gzip 3 KB) |
| `grep -c "credentials: 'include'" apps/web/src/lib/api-client.ts`              | ≥ 1 (2 hits)                           |
| `grep -c "loginSchema" apps/web/src/features/auth/LoginPage.tsx`               | ≥ 1                                    |
| `grep -rc "localStorage\|sessionStorage" apps/web/src/`                        | 0                                      |
| `grep -rc "dangerouslySetInnerHTML" apps/web/src/`                             | 0                                      |
| `grep -c "refreshInFlight" apps/web/src/lib/api-client.ts`                     | ≥ 1 (4 hits — singleton implemented)   |

### Responsive behaviour at 375px

Composed `<AppShell>` from plan 01-02 — its drawer behaviour is proved by `packages/ui/src/components/__tests__/AppShell.test.tsx` (hamburger toggles `aria-hidden` + `aria-expanded`, backdrop click closes). Tailwind classes `md:hidden` / `hidden md:flex` enforce the breakpoint visually at 375px (below the `md` breakpoint = 768px). Manual viewport verification deferred to plan 01-05 smoke (which spins up dev server + Playwright check).

### Access token in-memory only

Confirmed by `grep -rn "localStorage\|sessionStorage" apps/web/src/` returning zero hits. `auth-storage.ts` declares `let accessToken: string | null = null` at module scope only.

## Phase 1 Success Criteria Mapping (UI half)

| Criterion                                                                                       | Proved by                                                                  |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 1. Login with email/password → JWT bound to tenant_id                                          | UI half: `LoginPage.test.tsx` "navigates to /clientes on successful login and stores access token" |
| 2. `/clientes` lists (empty) with Huashu Design responsive on mobile                            | `ClientesPage.test.tsx` "renders EmptyState when the API returns no items" + AppShell drawer tests from 01-02 |
| (UI guard for #3-5) Unauthenticated /clientes → /login                                          | `RequireAuth.test.tsx` "redirects to /login when no token and refresh fails" |

## Commits

| # | Hash      | Type | Message                                                                  |
| - | --------- | ---- | ------------------------------------------------------------------------ |
| 1 | `9374136` | feat | feat(01-04): web app scaffold + apiClient + auth state                   |
| 2 | `99b310a` | feat | feat(01-04): /login + /clientes (empty) + RequireAuth + tests            |

(Final docs/STATE commit lands on top of these.)

## Self-Check: PASSED

- `apps/web/src/lib/api-client.ts` exists, exports `apiClient`, `ApiError`, `_resetRefreshSingletonForTests` ✓
- `apps/web/src/lib/auth-storage.ts` exists, in-memory only ✓
- `apps/web/src/router.tsx` declares all 5 routes (/login, /logout, /, /clientes, *) ✓
- `apps/web/src/features/auth/LoginPage.tsx` uses `loginSchema` + `<AuthLayout>` + `<TextField>` + `<Button>` ✓
- `apps/web/src/features/clientes/ClientesPage.tsx` uses `useQuery` + `<EmptyState>` ✓
- 3 test files present, 9 tests green ✓
- Both commits (`9374136`, `99b310a`) present in `git log` ✓
- `pnpm --filter @gestormilhas/web typecheck && test && build` all green ✓
- No stubs / placeholder data paths (the empty-list rendering is the API's own empty state, not a UI-side stub) ✓
- No `localStorage`, `sessionStorage`, or `dangerouslySetInnerHTML` in `apps/web/src/` ✓

## Next Plan

**01-05** — CI + seeds + walking-skeleton smoke proof. Will:
- Add tenant + admin user seed (`admin@acme-milhas.test / changeme`) for the `acme-milhas` tenant — referenced by 01-04's LoginPage test as the canonical smoke credential.
- GitHub Actions workflow: install → lint → typecheck → unit/integration tests → build for all 3 packages + 2 apps.
- End-to-end smoke (Playwright or curl-driven): boot API + Web → POST `/auth/login` → fetch `/clientes` empty → render check.
- Proves all 5 Phase 1 success criteria together (the API-side proofs already exist via 01-03 integration tests; this plan ties them to the UI-side proofs from 01-04).
