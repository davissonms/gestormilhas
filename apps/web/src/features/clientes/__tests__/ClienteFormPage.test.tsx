import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@gestormilhas/ui';

const apiPostMock = vi.fn();
const apiGetMock = vi.fn();
const apiPatchMock = vi.fn();

vi.mock('../../../lib/api-client.js', async () => {
  const actual = await vi.importActual<typeof import('../../../lib/api-client.js')>(
    '../../../lib/api-client.js',
  );
  return {
    ...actual,
    apiClient: {
      get: (...args: unknown[]) => apiGetMock(...args),
      post: (...args: unknown[]) => apiPostMock(...args),
      patch: (...args: unknown[]) => apiPatchMock(...args),
      put: vi.fn(),
      delete: vi.fn(),
    },
  };
});

import { ClienteFormPage } from '../ClienteFormPage.js';
import { ApiError } from '../../../lib/api-client.js';

function renderCreate() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/clientes/novo']}>
          <Routes>
            <Route path="/clientes/novo" element={<ClienteFormPage mode="create" />} />
            <Route path="/clientes/:id" element={<div>Detail OK</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('ClienteFormPage (create)', () => {
  beforeEach(() => {
    apiPostMock.mockReset();
    apiGetMock.mockReset();
    apiPatchMock.mockReset();
  });

  it('renders the form heading and CTA', () => {
    renderCreate();
    expect(screen.getByRole('heading', { name: /novo cliente/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /criar cliente/i })).toBeInTheDocument();
  });

  it('happy path: submits and redirects to detail', async () => {
    apiPostMock.mockResolvedValueOnce({
      cliente: { id: 'new-id', nome: 'Ana', sobrenome: 'Souza' },
      passageiro_titular: { id: 'p1' },
    });
    renderCreate();
    await userEvent.type(screen.getByLabelText(/Nome \*/i), 'Ana');
    await userEvent.type(screen.getByLabelText(/Sobrenome/i), 'Souza');
    // data_adesao defaults to today — fine.
    await userEvent.click(screen.getByRole('button', { name: /criar cliente/i }));
    await waitFor(() => expect(apiPostMock).toHaveBeenCalled());
    expect(await screen.findByText('Detail OK')).toBeInTheDocument();
  });

  it('blocks submit when CPF is invalid', async () => {
    renderCreate();
    await userEvent.type(screen.getByLabelText(/Nome \*/i), 'Ana');
    // Invalid CPF (digits don't check)
    await userEvent.type(screen.getByLabelText('CPF'), '11111111111');
    await userEvent.click(screen.getByRole('button', { name: /criar cliente/i }));
    expect(await screen.findByText(/CPF inválido/i)).toBeInTheDocument();
    expect(apiPostMock).not.toHaveBeenCalled();
  });

  it('shows toast on server error (CPF_DUPLICATE 409)', async () => {
    apiPostMock.mockRejectedValueOnce(
      new ApiError('CPF já cadastrado neste tenant', 'CPF_DUPLICATE', 409, [
        { code: 'CPF_DUPLICATE', message: 'CPF já cadastrado neste tenant', field: 'cpf' },
      ]),
    );
    renderCreate();
    await userEvent.type(screen.getByLabelText(/Nome \*/i), 'Ana');
    await userEvent.type(screen.getByLabelText(/Sobrenome/i), 'Souza');
    await userEvent.click(screen.getByRole('button', { name: /criar cliente/i }));
    await waitFor(() => expect(apiPostMock).toHaveBeenCalled());
    expect(await screen.findByTestId('toast-error')).toBeInTheDocument();
  });
});
