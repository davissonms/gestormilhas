import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ToastProvider } from '@gestormilhas/ui';

const getPublicMock = vi.fn();
const submitPublicMock = vi.fn();

vi.mock('../api.js', () => ({
  getPublicForm: (...args: unknown[]) => getPublicMock(...args),
  submitPublicForm: (...args: unknown[]) => submitPublicMock(...args),
}));

import { OnboardingPublicPage } from '../OnboardingPublicPage.js';
import { ApiError } from '../../../lib/api-client.js';

function renderWithToken(token = 'abc123token') {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[`/onboarding/${token}`]}>
        <Routes>
          <Route path="/onboarding/:token" element={<OnboardingPublicPage />} />
          <Route path="/onboarding/sucesso" element={<div>SUCCESS-PAGE</div>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

describe('OnboardingPublicPage', () => {
  beforeEach(() => {
    getPublicMock.mockReset();
    submitPublicMock.mockReset();
  });

  it('renders the form after loading the schema', async () => {
    getPublicMock.mockResolvedValue({
      tenant_nome: 'Agência Alfa',
      status: 'enviado',
      schema: {},
    });
    renderWithToken();
    await waitFor(() => expect(screen.getByTestId('onboarding-form')).toBeInTheDocument());
    expect(screen.getByTestId('public-layout-tenant')).toHaveTextContent('Agência Alfa');
  });

  it('renders friendly screen for invalid token (404)', async () => {
    getPublicMock.mockRejectedValue(new ApiError('not found', 'FORM_NOT_FOUND', 404));
    renderWithToken();
    await waitFor(() => expect(screen.getByTestId('onboarding-not-found')).toBeInTheDocument());
  });

  it('renders friendly screen for already-processed form (410)', async () => {
    getPublicMock.mockRejectedValue(new ApiError('gone', 'FORM_GONE', 410));
    renderWithToken();
    await waitFor(() => expect(screen.getByTestId('onboarding-gone')).toBeInTheDocument());
  });

  it('renders friendly screen for rate-limit (429)', async () => {
    getPublicMock.mockRejectedValue(new ApiError('slow down', 'RATE_LIMITED', 429));
    renderWithToken();
    await waitFor(() => expect(screen.getByTestId('onboarding-not-found')).toBeInTheDocument());
  });

  it('rejects reserved-token paths (links/respostas/sucesso) as not-found', async () => {
    renderWithToken('links');
    await waitFor(() => expect(screen.getByTestId('onboarding-not-found')).toBeInTheDocument());
    expect(getPublicMock).not.toHaveBeenCalled();
  });

  it('submit is disabled until CPF valid + LGPD checked', async () => {
    getPublicMock.mockResolvedValue({
      tenant_nome: 'Agência',
      status: 'enviado',
      schema: {},
    });
    renderWithToken();
    const user = userEvent.setup();
    await waitFor(() => expect(screen.getByTestId('onboarding-form')).toBeInTheDocument());

    const submit = screen.getByTestId('onboarding-submit');
    expect(submit).toBeDisabled();

    // Fill nome
    await user.type(screen.getByLabelText('Nome*'), 'Ana');
    // Fill valid CPF
    await user.type(screen.getByLabelText('CPF*'), '52998224725');
    // Still disabled — LGPD missing
    expect(submit).toBeDisabled();
    // Check LGPD
    await user.click(screen.getByTestId('lgpd-checkbox'));
    expect(submit).toBeEnabled();
  });

  it('happy submit: serializes payload, posts, navigates to sucesso', async () => {
    getPublicMock.mockResolvedValue({
      tenant_nome: 'Agência',
      status: 'enviado',
      schema: {},
    });
    submitPublicMock.mockResolvedValue({ ok: true, form_id: 'form-1' });
    renderWithToken('valid-tok');
    const user = userEvent.setup();
    await waitFor(() => expect(screen.getByTestId('onboarding-form')).toBeInTheDocument());

    await user.type(screen.getByLabelText('Nome*'), 'Ana');
    await user.type(screen.getByLabelText('Sobrenome'), 'Souza');
    await user.type(screen.getByLabelText('CPF*'), '52998224725');
    await user.click(screen.getByTestId('lgpd-checkbox'));
    await user.click(screen.getByTestId('onboarding-submit'));

    await waitFor(() => expect(submitPublicMock).toHaveBeenCalled());
    const [tokenArg, payload] = submitPublicMock.mock.calls[0]!;
    expect(tokenArg).toBe('valid-tok');
    expect(payload.dados_pessoais.nome).toBe('Ana');
    expect(payload.dados_pessoais.sobrenome).toBe('Souza');
    expect(payload.dados_pessoais.cpf).toBe('52998224725');
    expect(payload.aceite_lgpd).toEqual({ aceito: true });

    await waitFor(() => expect(screen.getByText('SUCCESS-PAGE')).toBeInTheDocument());
  });

  it('dynamic passageiros: add + remove rounds-trip', async () => {
    getPublicMock.mockResolvedValue({
      tenant_nome: 'X',
      status: 'enviado',
      schema: {},
    });
    renderWithToken();
    const user = userEvent.setup();
    await waitFor(() => expect(screen.getByTestId('onboarding-form')).toBeInTheDocument());

    await user.click(screen.getByTestId('passageiro-add'));
    expect(screen.getByTestId('passageiro-row-0')).toBeInTheDocument();
    await user.click(screen.getByTestId('passageiro-add'));
    expect(screen.getByTestId('passageiro-row-1')).toBeInTheDocument();
    await user.click(screen.getByTestId('passageiro-remove-0'));
    // After removing index 0, only one row remains and re-keyed back to row-0
    expect(screen.queryByTestId('passageiro-row-1')).not.toBeInTheDocument();
  });
});
