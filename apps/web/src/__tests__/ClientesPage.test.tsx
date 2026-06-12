import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@gestormilhas/ui';

const apiGetMock = vi.fn();
vi.mock('../lib/api-client.js', async () => {
  const actual = await vi.importActual<typeof import('../lib/api-client.js')>(
    '../lib/api-client.js',
  );
  return {
    ...actual,
    apiClient: {
      get: (...args: unknown[]) => apiGetMock(...args),
      post: vi.fn(),
      patch: vi.fn(),
      put: vi.fn(),
      delete: vi.fn(),
    },
  };
});

import { ClientesPage } from '../features/clientes/ClientesPage.js';

function renderClientes() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter>
          <ClientesPage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('ClientesPage', () => {
  beforeEach(() => {
    apiGetMock.mockReset();
  });

  it('renders EmptyState when the API returns no items', async () => {
    apiGetMock.mockResolvedValueOnce({ items: [], page: 1, pageSize: 20, total: 0 });
    renderClientes();
    expect(await screen.findByText(/nenhum cliente cadastrado ainda/i)).toBeInTheDocument();
    expect(apiGetMock).toHaveBeenCalledWith('/clientes?page=1&pageSize=20');
  });

  it('calls /clientes with pagination params', async () => {
    apiGetMock.mockResolvedValueOnce({ items: [], page: 1, pageSize: 20, total: 0 });
    renderClientes();
    await screen.findByText(/nenhum cliente cadastrado ainda/i);
    expect(apiGetMock).toHaveBeenCalledTimes(1);
  });
});
