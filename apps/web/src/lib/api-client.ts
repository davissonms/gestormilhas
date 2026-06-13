/**
 * Typed fetch wrapper consuming the shared ApiResponse<T> envelope (D-26, D-28).
 *
 * Contract:
 * - All requests set `credentials: 'include'` so the httpOnly refresh cookie is sent (D-08).
 * - Bearer access token attached from in-memory `authStorage` when present.
 * - On 401 (other than /auth/refresh itself), the client attempts ONE silent refresh,
 *   then retries the original request. Second 401 → clear auth + throw ApiError.
 * - A single in-flight refresh promise is shared across concurrent 401s (plan-checker F-1).
 * - Non-2xx responses throw `ApiError` carrying the envelope's `errors[]`.
 */
import type { ApiResponse, ApiError as ApiErrorEntry } from '@gestormilhas/shared';
import { authStorage } from './auth-storage.js';

// Default base path — Vite dev proxy maps /api → http://localhost:3001.
// Prod will set VITE_API_BASE_URL to the full origin.
const BASE_URL =
  (import.meta.env?.VITE_API_BASE_URL as string | undefined) ?? '/api/v1';

export class ApiError extends Error {
  code: string;
  status: number;
  fieldErrors?: ApiErrorEntry[];
  /**
   * Envelope `data` payload preserved when the API returns a non-success envelope
   * carrying additional context (e.g. 03-04 SALDO_DIVERGENTE → `{ saldo_calculado,
   * saldo_informado, diferenca, sugestao_ajuste }`). The 03-05 web flow consumes
   * this directly to render the diff modal — see AtualizarSaldoModal.
   */
  data?: unknown;

  constructor(
    message: string,
    code: string,
    status: number,
    fieldErrors?: ApiErrorEntry[],
    data?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.data = data;
  }
}

interface RequestOptions {
  signal?: AbortSignal;
  headers?: Record<string, string>;
  /** Skip auth refresh retry (used internally for /auth/refresh itself). */
  _skipRefreshRetry?: boolean;
}

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT';

// --- Refresh singleton (plan-checker F-1) ---
// If multiple 401s land while a refresh is in flight, all share the same promise.
let refreshInFlight: Promise<boolean> | null = null;

async function attemptRefreshOnce(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) return false;
      const body = (await res.json()) as ApiResponse<{ access_token: string }>;
      if (!body.success || !body.data?.access_token) return false;
      authStorage.setAccessToken(body.data.access_token);
      return true;
    } catch {
      return false;
    } finally {
      // Reset slightly later so callers waiting on the same promise still receive its result.
      // Resetting synchronously here is safe — they already captured the reference.
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

function buildUrl(path: string): string {
  if (path.startsWith('http')) return path;
  const trimmed = path.startsWith('/') ? path : `/${path}`;
  return `${BASE_URL}${trimmed}`;
}

async function rawRequest<T>(
  method: HttpMethod,
  path: string,
  body: unknown,
  opts: RequestOptions = {},
): Promise<T> {
  const url = buildUrl(path);
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(opts.headers ?? {}),
  };
  const token = authStorage.getAccessToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const init: RequestInit = {
    method,
    credentials: 'include',
    headers,
    signal: opts.signal,
  };
  if (body !== undefined && body !== null) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }

  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (err) {
    throw new ApiError(
      err instanceof Error ? err.message : 'Network error',
      'NETWORK_ERROR',
      0,
    );
  }

  // Handle 401 — try silent refresh ONCE, then retry the original request.
  if (
    response.status === 401 &&
    !opts._skipRefreshRetry &&
    !path.startsWith('/auth/refresh') &&
    !path.startsWith('/auth/login')
  ) {
    const refreshed = await attemptRefreshOnce();
    if (refreshed) {
      // Retry with fresh token; don't recurse into refresh again.
      return rawRequest<T>(method, path, body, { ...opts, _skipRefreshRetry: true });
    }
    // Refresh failed — clear local auth so guards redirect to /login.
    authStorage.clearAll();
  }

  let parsed: ApiResponse<T> | null = null;
  try {
    parsed = (await response.json()) as ApiResponse<T>;
  } catch {
    // Non-JSON response — surface a generic ApiError with status.
    throw new ApiError(
      response.statusText || 'Unexpected non-JSON response',
      'INTERNAL_ERROR',
      response.status,
    );
  }

  if (!parsed || typeof parsed !== 'object' || !('success' in parsed)) {
    throw new ApiError('Malformed API response envelope', 'INTERNAL_ERROR', response.status);
  }

  if (!response.ok || !parsed.success) {
    const first = parsed.errors?.[0];
    throw new ApiError(
      first?.message ?? parsed.message ?? response.statusText ?? 'Request failed',
      first?.code ?? 'INTERNAL_ERROR',
      response.status,
      parsed.errors ?? undefined,
      parsed.data ?? undefined,
    );
  }

  return parsed.data as T;
}

export const apiClient = {
  get<T>(path: string, opts?: RequestOptions): Promise<T> {
    return rawRequest<T>('GET', path, undefined, opts);
  },
  post<T, B = unknown>(path: string, body?: B, opts?: RequestOptions): Promise<T> {
    return rawRequest<T>('POST', path, body ?? {}, opts);
  },
  patch<T, B = unknown>(path: string, body?: B, opts?: RequestOptions): Promise<T> {
    return rawRequest<T>('PATCH', path, body ?? {}, opts);
  },
  put<T, B = unknown>(path: string, body?: B, opts?: RequestOptions): Promise<T> {
    return rawRequest<T>('PUT', path, body ?? {}, opts);
  },
  delete<T, B = unknown>(path: string, body?: B, opts?: RequestOptions): Promise<T> {
    return rawRequest<T>('DELETE', path, body, opts);
  },
};

/** Test-only — reset the refresh-singleton state between tests. */
export function _resetRefreshSingletonForTests(): void {
  refreshInFlight = null;
}

/* -------------------------------------------------------------------------- *
 * publicApiClient — variant for the un-authenticated public surface
 * (e.g. /public/onboarding/:token in Plan 02-04 + 02-06).
 *
 * Differences from apiClient:
 * - `credentials: 'omit'` (NEVER sends the gestor refresh cookie — T-02-32).
 * - No Authorization header.
 * - No refresh-singleton / 401 retry (public endpoints are unauthenticated).
 * - Same ApiResponse<T> envelope + ApiError surface for consistent error UX.
 * -------------------------------------------------------------------------- */

interface PublicRequestOptions {
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

async function publicRawRequest<T>(
  method: HttpMethod,
  path: string,
  body: unknown,
  opts: PublicRequestOptions = {},
): Promise<T> {
  const url = buildUrl(path);
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(opts.headers ?? {}),
  };

  const init: RequestInit = {
    method,
    credentials: 'omit', // explicit — NEVER send cookies on public surface
    headers,
    signal: opts.signal,
  };
  if (body !== undefined && body !== null) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }

  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (err) {
    throw new ApiError(
      err instanceof Error ? err.message : 'Network error',
      'NETWORK_ERROR',
      0,
    );
  }

  let parsed: ApiResponse<T> | null = null;
  try {
    parsed = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new ApiError(
      response.statusText || 'Unexpected non-JSON response',
      'INTERNAL_ERROR',
      response.status,
    );
  }

  if (!parsed || typeof parsed !== 'object' || !('success' in parsed)) {
    throw new ApiError('Malformed API response envelope', 'INTERNAL_ERROR', response.status);
  }

  if (!response.ok || !parsed.success) {
    const first = parsed.errors?.[0];
    throw new ApiError(
      first?.message ?? parsed.message ?? response.statusText ?? 'Request failed',
      first?.code ?? 'INTERNAL_ERROR',
      response.status,
      parsed.errors ?? undefined,
      parsed.data ?? undefined,
    );
  }

  return parsed.data as T;
}

export const publicApiClient = {
  get<T>(path: string, opts?: PublicRequestOptions): Promise<T> {
    return publicRawRequest<T>('GET', path, undefined, opts);
  },
  post<T, B = unknown>(path: string, body?: B, opts?: PublicRequestOptions): Promise<T> {
    return publicRawRequest<T>('POST', path, body ?? {}, opts);
  },
};
