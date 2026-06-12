import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@gestormilhas/ui';

const apiGetMock = vi.fn();

vi.mock('../../../lib/api-client.js', async () => {
  const actual = await vi.importActual<typeof import('../../../lib/api-client.js')>(
    '../../../lib/api-client.js',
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

import { OnboardingQueuePage } from '../OnboardingQueuePage.js';

function renderQueue() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/onboarding']}>
          <Routes>
            <Route path="/onboarding" element={<OnboardingQueuePage />} />
            <Route path="/onboarding/respostas/:id" element={<div>REVIEW-PAGE</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('OnboardingQueuePage', () => {
  beforeEach(() => {
    apiGetMock.mockReset();
  });

  it('renders 4 status tabs and starts on Respondidos', async () => {
    apiGetMock.mockResolvedValue({ items: [], page: 1, pageSize: 25, total: 0 });
    renderQueue();
    expect(screen.getByTestId('status-tab-enviado')).toBeInTheDocument();
    expect(screen.getByTestId('status-tab-respondido')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('status-tab-importado')).toBeInTheDocument();
    expect(screen.getByTestId('status-tab-descartado')).toBeInTheDocument();
    await waitFor(() => expect(apiGetMock).toHaveBeenCalledWith(expect.stringContaining('status=respondido')));
  });

  it('renders rows with badge and switches status on tab click', async () => {
    apiGetMock.mockResolvedValue({
      items: [
        {
          id: 'form-1',
          token: 'tk-abcdef',
          status: 'respondido',
          created_at: '2026-06-01T00:00:00Z',
          lgpd_aceite_em: '2026-06-01T12:34:00Z',
          cliente_id: null,
          resumo: { nome: 'Ana Souza', cpf_masked: '***.***.***-25', passageiros_count: 2, programas_count: 3 },
        },
      ],
      page: 1,
      pageSize: 25,
      total: 1,
    });
    renderQueue();
    await waitFor(() => expect(screen.getAllByText('Ana Souza').length).toBeGreaterThan(0));
    // Badge label for status=respondido is "Respondido"
    expect(screen.getAllByText('Respondido').length).toBeGreaterThan(0);

    // Switch to Importados
    apiGetMock.mockClear();
    apiGetMock.mockResolvedValue({ items: [], page: 1, pageSize: 25, total: 0 });
    await userEvent.click(screen.getByTestId('status-tab-importado'));
    await waitFor(() => expect(apiGetMock).toHaveBeenCalledWith(expect.stringContaining('status=importado')));
  });

  it('clicking a row navigates to /onboarding/respostas/:id', async () => {
    apiGetMock.mockResolvedValue({
      items: [
        {
          id: 'form-77',
          token: 'tk',
          status: 'respondido',
          created_at: '2026-06-01T00:00:00Z',
          lgpd_aceite_em: null,
          cliente_id: null,
          resumo: { nome: 'Bruno', cpf_masked: null, passageiros_count: 0, programas_count: 0 },
        },
      ],
      page: 1,
      pageSize: 25,
      total: 1,
    });
    renderQueue();
    const row = await screen.findAllByText('Bruno');
    await userEvent.click(row[0]!);
    await waitFor(() => expect(screen.getByText('REVIEW-PAGE')).toBeInTheDocument());
  });
});
