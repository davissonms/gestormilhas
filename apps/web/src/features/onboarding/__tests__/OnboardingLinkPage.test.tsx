import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '@gestormilhas/ui';

const apiPostMock = vi.fn();

vi.mock('../../../lib/api-client.js', async () => {
  const actual = await vi.importActual<typeof import('../../../lib/api-client.js')>(
    '../../../lib/api-client.js',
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

import { OnboardingLinkPage } from '../OnboardingLinkPage.js';

function renderLink() {
  return render(
    <ToastProvider>
      <MemoryRouter>
        <OnboardingLinkPage />
      </MemoryRouter>
    </ToastProvider>,
  );
}

describe('OnboardingLinkPage', () => {
  beforeEach(() => {
    apiPostMock.mockReset();
  });

  it('starts with EmptyState; clicking "Gerar link" calls API and shows URL + QR + WA share', async () => {
    apiPostMock.mockResolvedValue({
      id: 'form-1',
      token: 'tok-abcdef',
      url: 'https://example.com/onboarding/tok-abcdef',
      qr_code_base64: 'data:image/png;base64,iVBORw0KGgo=',
      status: 'enviado',
    });
    renderLink();
    expect(screen.getByTestId('generate-link')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('generate-link'));
    await waitFor(() => expect(screen.getByTestId('link-result')).toBeInTheDocument());
    expect(screen.getByTestId('link-url')).toHaveTextContent('https://example.com/onboarding/tok-abcdef');
    expect(screen.getByTestId('link-qr')).toHaveAttribute('src', 'data:image/png;base64,iVBORw0KGgo=');
    const wa = screen.getByTestId('share-whatsapp') as HTMLAnchorElement;
    expect(wa.href).toContain('wa.me');
    expect(wa.href).toContain(encodeURIComponent('https://example.com/onboarding/tok-abcdef'));
    expect(apiPostMock).toHaveBeenCalledWith('/onboarding/links');
  });
});
