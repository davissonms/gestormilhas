import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@gestormilhas/ui';
import { authStorage } from '../lib/auth-storage.js';
import { ApiError } from '../lib/api-client.js';

const navigateMock = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => navigateMock };
});

const apiPostMock = vi.fn();
vi.mock('../lib/api-client.js', async () => {
  const actual = await vi.importActual<typeof import('../lib/api-client.js')>(
    '../lib/api-client.js',
  );
  return {
    ...actual,
    apiClient: {
      get: vi.fn(),
      post: (...args: unknown[]) => apiPostMock(...args),
      patch: vi.fn(),
      put: vi.fn(),
      delete: vi.fn(),
    },
  };
});

import { LoginPage } from '../features/auth/LoginPage.js';

function renderLogin() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/login']}>
          <LoginPage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('LoginPage', () => {
  beforeEach(() => {
    navigateMock.mockReset();
    apiPostMock.mockReset();
    authStorage._resetForTests();
  });

  it('renders email + password fields and submit button', () => {
    renderLogin();
    expect(screen.getByLabelText(/e-mail/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/senha/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /entrar/i })).toBeInTheDocument();
  });

  it('navigates to /clientes on successful login and stores access token', async () => {
    apiPostMock.mockResolvedValueOnce({
      access_token: 'jwt-abc',
      user: {
        id: 'u1',
        email: 'admin@acme-milhas.test',
        nome: 'Admin',
        role: 'admin',
        tenant: { id: 't1', slug: 'acme', nome: 'Acme Milhas' },
      },
    });

    const user = userEvent.setup();
    renderLogin();
    await user.type(screen.getByLabelText(/e-mail/i), 'admin@acme-milhas.test');
    await user.type(screen.getByLabelText(/senha/i), 'changeme123');
    await user.click(screen.getByRole('button', { name: /entrar/i }));

    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalledWith('/clientes', { replace: true });
    });
    expect(authStorage.getAccessToken()).toBe('jwt-abc');
    expect(authStorage.getUser()?.email).toBe('admin@acme-milhas.test');
    expect(apiPostMock).toHaveBeenCalledWith('/auth/login', {
      email: 'admin@acme-milhas.test',
      password: 'changeme123',
    });
  });

  it('shows envelope error message on 401', async () => {
    apiPostMock.mockRejectedValueOnce(
      new ApiError('Invalid email or password', 'AUTH_INVALID_CREDENTIALS', 401, [
        { code: 'AUTH_INVALID_CREDENTIALS', message: 'Invalid email or password' },
      ]),
    );

    const user = userEvent.setup();
    renderLogin();
    await user.type(screen.getByLabelText(/e-mail/i), 'admin@acme-milhas.test');
    await user.type(screen.getByLabelText(/senha/i), 'wrongpass1');
    await user.click(screen.getByRole('button', { name: /entrar/i }));

    expect(await screen.findByTestId('login-root-error')).toHaveTextContent(
      /invalid email or password/i,
    );
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('shows zod validation when fields are empty', async () => {
    const user = userEvent.setup();
    renderLogin();
    await user.click(screen.getByRole('button', { name: /entrar/i }));
    // Either the email or the password message must surface as role=alert.
    const alerts = await screen.findAllByRole('alert');
    expect(alerts.length).toBeGreaterThan(0);
    expect(apiPostMock).not.toHaveBeenCalled();
  });
});
