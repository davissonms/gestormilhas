import * as React from 'react';
import { Navigate } from 'react-router-dom';
import { authStorage } from '../../lib/auth-storage.js';
import { apiClient } from '../../lib/api-client.js';
import type { AuthUser } from '../../lib/auth-storage.js';

/**
 * Route guard. If no in-memory access token, attempts ONE silent /auth/refresh.
 * - Success → mounts children.
 * - Failure → redirects to /login.
 * While checking, renders a centered spinner so the UI doesn't flash.
 */
export interface RequireAuthProps {
  children: React.ReactNode;
}

type Status = 'checking' | 'ok' | 'redirect';

export function RequireAuth({ children }: RequireAuthProps) {
  const [status, setStatus] = React.useState<Status>(() =>
    authStorage.getAccessToken() ? 'ok' : 'checking',
  );

  React.useEffect(() => {
    if (status !== 'checking') return;
    let cancelled = false;
    (async () => {
      try {
        const data = await apiClient.post<{ access_token: string }>('/auth/refresh');
        if (cancelled) return;
        authStorage.setAccessToken(data.access_token);
        // Best-effort user hydration; ignore failures.
        try {
          const me = await apiClient.get<AuthUser>('/auth/me');
          if (!cancelled) authStorage.setUser(me);
        } catch {
          /* noop */
        }
        if (!cancelled) setStatus('ok');
      } catch {
        if (!cancelled) {
          authStorage.clearAll();
          setStatus('redirect');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status]);

  if (status === 'checking') {
    return (
      <div
        role="status"
        aria-label="Verificando sessão"
        className="min-h-screen flex items-center justify-center bg-neutral-50"
      >
        <svg
          aria-hidden="true"
          className="animate-spin h-6 w-6 text-primary-500"
          viewBox="0 0 24 24"
          fill="none"
        >
          <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="4" />
          <path d="M4 12a8 8 0 018-8" stroke="currentColor" strokeWidth="4" />
        </svg>
      </div>
    );
  }

  if (status === 'redirect') return <Navigate to="/login" replace />;

  return <>{children}</>;
}
