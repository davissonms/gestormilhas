import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
import { authStorage } from '../lib/auth-storage.js';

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

const SAMPLE = [
  {
    id: 'c1',
    tenant_id: 't1',
    nome: 'Ana',
    sobrenome: 'Souza',
    email: 'ana@test.com',
    telefone: null,
    passaporte_validade: null,
    data_adesao: '2026-01-15T00:00:00.000Z',
    data_renovacao: null,
    origem_indicacao: null,
    status: 'ativo',
    observacoes: null,
    created_at: '2026-01-15T00:00:00.000Z',
    updated_at: '2026-01-15T00:00:00.000Z',
    deleted_at: null,
    cpf_masked: '***.***.***-11',
    idade: 36,
  },
  {
    id: 'c2',
    tenant_id: 't1',
    nome: 'Bruno',
    sobrenome: 'Lima',
    email: 'bruno@test.com',
    telefone: null,
    passaporte_validade: null,
    data_adesao: '2026-02-10T00:00:00.000Z',
    data_renovacao: null,
    origem_indicacao: null,
    status: 'pausado',
    observacoes: null,
    created_at: '2026-02-10T00:00:00.000Z',
    updated_at: '2026-02-10T00:00:00.000Z',
    deleted_at: null,
    cpf_masked: '***.***.***-22',
    idade: 40,
  },
];

describe('ClientesPage', () => {
  beforeEach(() => {
    apiGetMock.mockReset();
    authStorage._resetForTests();
  });

  it('renders EmptyState when the API returns no items', async () => {
    apiGetMock.mockResolvedValueOnce({ items: [], page: 1, pageSize: 25, total: 0 });
    renderClientes();
    expect(await screen.findByText(/nenhum cliente encontrado/i)).toBeInTheDocument();
    expect(apiGetMock).toHaveBeenCalledWith('/clientes?page=1&pageSize=25');
  });

  it('renders two clientes from the API', async () => {
    apiGetMock.mockResolvedValueOnce({ items: SAMPLE, page: 1, pageSize: 25, total: 2 });
    renderClientes();
    expect(await screen.findAllByText(/Ana Souza/)).toHaveLength(2); // desktop + mobile
    expect(screen.getAllByText(/Bruno Lima/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('ativo').length).toBeGreaterThan(0);
    expect(screen.getAllByText('pausado').length).toBeGreaterThan(0);
  });

  it('debounces the search input and re-queries with q param', async () => {
    apiGetMock.mockResolvedValue({ items: [], page: 1, pageSize: 25, total: 0 });
    renderClientes();
    await screen.findByText(/nenhum cliente encontrado/i);
    const search = screen.getByLabelText('Buscar') as HTMLInputElement;
    await userEvent.type(search, 'Ana');
    // Debounce 300ms — wait for the second fetch call with q.
    await waitFor(
      () => {
        const lastCall = apiGetMock.mock.calls[apiGetMock.mock.calls.length - 1];
        expect(String(lastCall?.[0] ?? '')).toContain('q=Ana');
      },
      { timeout: 1000 },
    );
  });

  it('hides "Mostrar arquivados" filter for non-admin users', async () => {
    authStorage.setUser({
      id: 'u1',
      email: 'op@test.com',
      nome: 'Op',
      role: 'operador',
      tenant: null,
    });
    apiGetMock.mockResolvedValueOnce({ items: [], page: 1, pageSize: 25, total: 0 });
    renderClientes();
    await screen.findByText(/nenhum cliente encontrado/i);
    expect(screen.queryByLabelText(/Mostrar arquivados/i)).not.toBeInTheDocument();
  });

  it('shows "Mostrar arquivados" for admin', async () => {
    authStorage.setUser({
      id: 'u1',
      email: 'a@test.com',
      nome: 'A',
      role: 'admin',
      tenant: null,
    });
    apiGetMock.mockResolvedValueOnce({ items: [], page: 1, pageSize: 25, total: 0 });
    renderClientes();
    await screen.findByText(/nenhum cliente encontrado/i);
    expect(screen.getByLabelText(/Mostrar arquivados/i)).toBeInTheDocument();
  });
});
