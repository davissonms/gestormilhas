import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { authStorage } from '../lib/auth-storage.js';
import { ApiError } from '../lib/api-client.js';

const apiPostMock = vi.fn();
const apiGetMock = vi.fn();
vi.mock('../lib/api-client.js', async () => {
  const actual = await vi.importActual<typeof import('../lib/api-client.js')>(
    '../lib/api-client.js',
  );
  return {
    ...actual,
    apiClient: {
      get: (...args: unknown[]) => apiGetMock(...args),
      post: (...args: unknown[]) => apiPostMock(...args),
      patch: vi.fn(),
      put: vi.fn(),
      delete: vi.fn(),
    },
  };
});

import { RequireAuth } from '../features/auth/RequireAuth.js';

function renderGuard() {
  return render(
    <MemoryRouter initialEntries={['/clientes']}>
      <Routes>
        <Route path="/login" element={<div>LOGIN PAGE</div>} />
        <Route
          path="/clientes"
          element={
            <RequireAuth>
              <div>PROTECTED CONTENT</div>
            </RequireAuth>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe('RequireAuth', () => {
  beforeEach(() => {
    apiPostMock.mockReset();
    apiGetMock.mockReset();
    authStorage._resetForTests();
  });

  it('renders children when an access token is already in memory', async () => {
    authStorage.setAccessToken('jwt-existing');
    renderGuard();
    expect(await screen.findByText('PROTECTED CONTENT')).toBeInTheDocument();
    expect(apiPostMock).not.toHaveBeenCalled();
  });

  it('redirects to /login when no token and refresh fails', async () => {
    apiPostMock.mockRejectedValueOnce(new ApiError('no cookie', 'AUTH_TOKEN_INVALID', 401));
    renderGuard();
    await waitFor(() => {
      expect(screen.getByText('LOGIN PAGE')).toBeInTheDocument();
    });
    expect(authStorage.getAccessToken()).toBeNull();
  });

  it('mounts children when no token but refresh succeeds', async () => {
    apiPostMock.mockResolvedValueOnce({ access_token: 'jwt-refreshed' });
    apiGetMock.mockResolvedValueOnce({
      id: 'u1',
      email: 'admin@acme-milhas.test',
      nome: 'Admin',
      role: 'admin',
      tenant: { id: 't1', slug: 'acme', nome: 'Acme' },
    });
    renderGuard();
    expect(await screen.findByText('PROTECTED CONTENT')).toBeInTheDocument();
    expect(authStorage.getAccessToken()).toBe('jwt-refreshed');
  });
});
