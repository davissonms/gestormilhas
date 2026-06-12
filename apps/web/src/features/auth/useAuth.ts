import * as React from 'react';
import { authStorage, type AuthUser } from '../../lib/auth-storage.js';
import { apiClient } from '../../lib/api-client.js';

interface LoginResponse {
  access_token: string;
  user: AuthUser;
}

/**
 * Thin reactive view of the in-memory auth state plus imperative helpers.
 * Components subscribe via `useSyncExternalStore` so a login/logout anywhere
 * re-renders consumers without a context provider.
 */
export function useAuth() {
  const accessToken = React.useSyncExternalStore(
    authStorage.subscribe,
    authStorage.getAccessToken,
    () => null,
  );
  const user = React.useSyncExternalStore(
    authStorage.subscribe,
    authStorage.getUser,
    () => null,
  );

  const login = React.useCallback(async (email: string, password: string) => {
    const data = await apiClient.post<LoginResponse, { email: string; password: string }>(
      '/auth/login',
      { email, password },
    );
    authStorage.setAccessToken(data.access_token);
    authStorage.setUser(data.user);
    return data;
  }, []);

  const logout = React.useCallback(async () => {
    try {
      await apiClient.post('/auth/logout');
    } catch {
      // Best-effort: cookie/token may already be invalid.
    }
    authStorage.clearAll();
  }, []);

  /** Attempt to rebuild memory state from the refresh cookie. */
  const refresh = React.useCallback(async () => {
    try {
      const data = await apiClient.post<{ access_token: string }>('/auth/refresh');
      authStorage.setAccessToken(data.access_token);
      try {
        const me = await apiClient.get<AuthUser>('/auth/me');
        authStorage.setUser(me);
      } catch {
        // /me failure is non-fatal — token is still valid for /clientes.
      }
      return true;
    } catch {
      authStorage.clearAll();
      return false;
    }
  }, []);

  return {
    user,
    accessToken,
    isAuthenticated: !!accessToken,
    login,
    logout,
    refresh,
  };
}
