import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@gestormilhas/ui';

const apiGetMock = vi.fn();
const apiPostMock = vi.fn();
const apiDeleteMock = vi.fn();

vi.mock('../../../lib/api-client.js', async () => {
  const actual = await vi.importActual<typeof import('../../../lib/api-client.js')>(
    '../../../lib/api-client.js',
  );
  return {
    ...actual,
    apiClient: {
      get: (...args: unknown[]) => apiGetMock(...args),
      post: (...args: unknown[]) => apiPostMock(...args),
      delete: (...args: unknown[]) => apiDeleteMock(...args),
      patch: vi.fn(),
      put: vi.fn(),
    },
  };
});

import { ClienteDetailPage } from '../ClienteDetailPage.js';
import { authStorage } from '../../../lib/auth-storage.js';

const CLIENTE = {
  id: 'c1',
  tenant_id: 't1',
  nome: 'Ana',
  sobrenome: 'Souza',
  email: 'ana@test.com',
  telefone: '11999998888',
  passaporte_validade: null,
  data_adesao: '2026-01-01T00:00:00.000Z',
  data_renovacao: null,
  origem_indicacao: null,
  status: 'ativo' as const,
  observacoes: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null,
  cpf_masked: '***.***.***-11',
  idade: 36,
};

function renderDetail() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/clientes/c1']}>
          <Routes>
            <Route path="/clientes/:id" element={<ClienteDetailPage />} />
            <Route path="/clientes" element={<div>Lista</div>} />
            <Route path="/clientes/:id/editar" element={<div>Edit page</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('ClienteDetailPage', () => {
  beforeEach(() => {
    apiGetMock.mockReset();
    apiPostMock.mockReset();
    apiDeleteMock.mockReset();
    authStorage._resetForTests();
  });

  it('renders cliente header + tabs', async () => {
    apiGetMock.mockResolvedValue({ cliente: CLIENTE, passageiros: [] });
    renderDetail();
    expect(await screen.findByRole('heading', { name: /Ana Souza/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Dados' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Passageiros' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Timeline' })).toBeInTheDocument();
  });

  it('Timeline tab shows EmptyState (CLI-04)', async () => {
    apiGetMock.mockImplementation((url: string) => {
      if (url.includes('/historico')) return Promise.resolve({ items: [], has_more: false });
      return Promise.resolve({ cliente: CLIENTE, passageiros: [] });
    });
    renderDetail();
    await screen.findByRole('heading', { name: /Ana Souza/ });
    await userEvent.click(screen.getByRole('tab', { name: 'Timeline' }));
    expect(await screen.findByText(/Histórico vazio/i)).toBeInTheDocument();
  });

  it('admin sees Arquivar button; operator does NOT', async () => {
    authStorage.setUser({
      id: 'u1',
      email: 'a@test.com',
      nome: 'A',
      role: 'admin',
      tenant: null,
    });
    apiGetMock.mockResolvedValue({ cliente: CLIENTE, passageiros: [] });
    const { unmount } = renderDetail();
    expect(await screen.findByRole('button', { name: /Arquivar/i })).toBeInTheDocument();
    unmount();

    authStorage._resetForTests();
    authStorage.setUser({
      id: 'u2',
      email: 'op@test.com',
      nome: 'Op',
      role: 'operador',
      tenant: null,
    });
    apiGetMock.mockResolvedValue({ cliente: CLIENTE, passageiros: [] });
    renderDetail();
    await screen.findByRole('heading', { name: /Ana Souza/ });
    expect(screen.queryByRole('button', { name: /Arquivar/i })).not.toBeInTheDocument();
  });

  it('archive opens confirmation modal, then calls DELETE', async () => {
    authStorage.setUser({
      id: 'u1',
      email: 'a@test.com',
      nome: 'A',
      role: 'admin',
      tenant: null,
    });
    apiGetMock.mockResolvedValue({ cliente: CLIENTE, passageiros: [] });
    apiDeleteMock.mockResolvedValueOnce({ archived: true, passageiros_arrastados: 1 });
    renderDetail();
    await userEvent.click(await screen.findByRole('button', { name: /Arquivar/i }));
    // Modal opens — pick the "Arquivar" button INSIDE the dialog.
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: /Arquivar/i });
    await userEvent.click(confirm);
    await waitFor(() => expect(apiDeleteMock).toHaveBeenCalledWith('/clientes/c1'));
  });

  it('Restore button visible only when archived', async () => {
    authStorage.setUser({
      id: 'u1',
      email: 'a@test.com',
      nome: 'A',
      role: 'admin',
      tenant: null,
    });
    const archived = { ...CLIENTE, deleted_at: '2026-02-01T00:00:00.000Z' };
    apiGetMock.mockResolvedValue({ cliente: archived, passageiros: [] });
    renderDetail();
    expect(await screen.findByRole('button', { name: /Restaurar/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Arquivar/i })).not.toBeInTheDocument();
  });
});

// Local helper — kept inline to avoid extra file
import { within } from '@testing-library/react';
