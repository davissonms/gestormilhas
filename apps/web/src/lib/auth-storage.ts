/**
 * In-memory auth storage (D-08).
 *
 * Access token lives ONLY in module memory — never localStorage / sessionStorage,
 * to keep it out of XSS reach (T-01-D-01). On page reload, the SPA calls
 * `/auth/refresh` (httpOnly cookie still valid) and rebuilds in-memory state.
 *
 * The refresh token itself lives in an httpOnly+SameSite=lax cookie set by the API.
 */

export interface AuthUser {
  id: string;
  email: string;
  nome: string;
  role: 'admin' | 'operador';
  tenant: { id: string; slug: string; nome: string } | null;
}

type Listener = () => void;

let accessToken: string | null = null;
let user: AuthUser | null = null;
const listeners = new Set<Listener>();

function emit() {
  for (const l of listeners) l();
}

export const authStorage = {
  getAccessToken(): string | null {
    return accessToken;
  },
  setAccessToken(token: string | null): void {
    accessToken = token;
    emit();
  },
  clearAccessToken(): void {
    accessToken = null;
    emit();
  },
  getUser(): AuthUser | null {
    return user;
  },
  setUser(u: AuthUser | null): void {
    user = u;
    emit();
  },
  clearUser(): void {
    user = null;
    emit();
  },
  clearAll(): void {
    accessToken = null;
    user = null;
    emit();
  },
  /** Subscribe to auth changes; returns an unsubscribe fn. */
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Test-only — reset module state. */
  _resetForTests(): void {
    accessToken = null;
    user = null;
    listeners.clear();
  },
};
