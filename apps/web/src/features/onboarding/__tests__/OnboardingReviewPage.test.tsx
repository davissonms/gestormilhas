import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@gestormilhas/ui';
import { authStorage } from '../../../lib/auth-storage.js';

const apiGetMock = vi.fn();
const apiPostMock = vi.fn();

vi.mock('../../../lib/api-client.js', async () => {
  const actual = await vi.importActual<typeof import('../../../lib/api-client.js')>(
    '../../../lib/api-client.js',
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

import { OnboardingReviewPage } from '../OnboardingReviewPage.js';

function renderReview() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/onboarding/respostas/form-1']}>
          <Routes>
            <Route path="/onboarding/respostas/:id" element={<OnboardingReviewPage />} />
            <Route path="/clientes/:id" element={<div>CLIENTE-DETAIL</div>} />
            <Route path="/onboarding" element={<div>QUEUE</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

const SAMPLE_DETAIL = {
  form: {
    id: 'form-1',
    token: 'tok-abcdefghijklmnop',
    status: 'respondido' as const,
    respostas: {
      dados_pessoais: {
        nome: 'Ana',
        sobrenome: 'Souza',
        cpf: '52998224725',
        data_nascimento: '1990-01-01',
        email: 'ana@example.com',
        telefone: '11999999999',
      },
      passaporte: { numero: 'AB123456', validade: '2030-01-01' },
      passageiros: [
        { nome: 'Mariana', sobrenome: 'Souza', parentesco: 'filha', cpf: null, data_nascimento: null },
      ],
      programas_declarados: ['Smiles', 'LATAM Pass'],
    },
    lgpd_aceite_em: '2026-06-01T12:00:00Z',
    lgpd_aceite_ip: '1.2.3.4',
    lgpd_aceite_user_agent: 'Mozilla/5.0',
    cliente_id: null,
    created_at: '2026-06-01T11:50:00Z',
    updated_at: '2026-06-01T12:00:00Z',
  },
};

describe('OnboardingReviewPage', () => {
  beforeEach(() => {
    apiGetMock.mockReset();
    apiPostMock.mockReset();
    authStorage.clearAll();
    authStorage.setUser({
      id: 'u1', nome: 'Admin', email: 'a@a.com', role: 'admin',
      tenant: { id: 't1', slug: 't', nome: 'T' },
    } as never);
  });

  it('renders payload sections (dados, passaporte, passageiros, programas)', async () => {
    apiGetMock.mockResolvedValue(SAMPLE_DETAIL);
    renderReview();
    await waitFor(() => expect(screen.getByTestId('section-dados-pessoais')).toBeInTheDocument());
    expect(screen.getByText('Ana')).toBeInTheDocument();
    expect(screen.getByText('AB123456')).toBeInTheDocument();
    expect(screen.getByText('Mariana Souza')).toBeInTheDocument();
    // Programas list visible (D-19 / M-5)
    const programas = screen.getByTestId('programas-list');
    expect(programas).toHaveTextContent('Smiles');
    expect(programas).toHaveTextContent('LATAM Pass');
    // CPF mascarado
    expect(screen.getByText('529.982.247-25')).toBeInTheDocument();
  });

  it('Importar opens modal, confirm calls API and redirects to /clientes/:id', async () => {
    apiGetMock.mockResolvedValue(SAMPLE_DETAIL);
    apiPostMock.mockResolvedValue({
      form_id: 'form-1',
      cliente_id: 'cliente-99',
      created: true,
      passageiros_count: 1,
      programas_declarados_count: 2,
    });
    renderReview();
    await waitFor(() => expect(screen.getByTestId('open-import')).toBeInTheDocument());
    await userEvent.click(screen.getByTestId('open-import'));
    await userEvent.click(screen.getByTestId('confirm-import'));
    await waitFor(() => expect(apiPostMock).toHaveBeenCalledWith('/onboarding/form-1/importar'));
    await waitFor(() => expect(screen.getByText('CLIENTE-DETAIL')).toBeInTheDocument());
  });

  it('Descartar (admin) opens modal, confirm calls discard and returns to queue', async () => {
    apiGetMock.mockResolvedValue(SAMPLE_DETAIL);
    apiPostMock.mockResolvedValue({ ok: true });
    renderReview();
    await waitFor(() => expect(screen.getByTestId('open-discard')).toBeInTheDocument());
    await userEvent.click(screen.getByTestId('open-discard'));
    await userEvent.click(screen.getByTestId('confirm-discard'));
    await waitFor(() => expect(apiPostMock).toHaveBeenCalledWith('/onboarding/form-1/descartar'));
    await waitFor(() => expect(screen.getByText('QUEUE')).toBeInTheDocument());
  });

  it('Descartar button is hidden for non-admin (operador)', async () => {
    authStorage.setUser({
      id: 'u2', nome: 'Op', email: 'o@o.com', role: 'operador',
      tenant: { id: 't1', slug: 't', nome: 'T' },
    } as never);
    apiGetMock.mockResolvedValue(SAMPLE_DETAIL);
    renderReview();
    await waitFor(() => expect(screen.getByTestId('open-import')).toBeInTheDocument());
    expect(screen.queryByTestId('open-discard')).not.toBeInTheDocument();
  });

  it('importado state hides action buttons', async () => {
    apiGetMock.mockResolvedValue({
      form: { ...SAMPLE_DETAIL.form, status: 'importado' as const, cliente_id: 'c-1' },
    });
    renderReview();
    await waitFor(() => expect(screen.getByTestId('section-dados-pessoais')).toBeInTheDocument());
    expect(screen.queryByTestId('open-import')).not.toBeInTheDocument();
    expect(screen.queryByTestId('open-discard')).not.toBeInTheDocument();
  });
});
