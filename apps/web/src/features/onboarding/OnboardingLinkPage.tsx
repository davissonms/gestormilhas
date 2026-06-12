/**
 * OnboardingLinkPage — gestor generates a fresh onboarding link.
 * Shows URL + QR code + copy button + WhatsApp share anchor.
 */
import * as React from 'react';
import { Button, EmptyState, useToast } from '@gestormilhas/ui';
import { ApiError } from '../../lib/api-client.js';
import { createOnboardingLink, type OnboardingLinkResponse } from './api.js';

export function OnboardingLinkPage() {
  const toast = useToast();
  const [link, setLink] = React.useState<OnboardingLinkResponse | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const generate = async () => {
    setSubmitting(true);
    try {
      const res = await createOnboardingLink();
      setLink(res);
      toast.success('Link gerado!');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Erro ao gerar link';
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      toast.success('URL copiada');
    } catch {
      toast.error('Não foi possível copiar a URL');
    }
  };

  const waUrl = link
    ? `https://wa.me/?text=${encodeURIComponent(
        `Cadastro do seu perfil de milhas: ${link.url}`,
      )}`
    : '';

  return (
    <div className="flex flex-col gap-6 max-w-2xl">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-2xl text-neutral-900">Gerar link de onboarding</h1>
        <p className="text-sm text-neutral-500">
          Crie um link único para enviar ao cliente preencher os dados de cadastro.
        </p>
      </header>

      {!link && (
        <EmptyState
          title="Nenhum link gerado ainda"
          description="Clique abaixo para gerar um link único. Você poderá copiar a URL ou enviar via WhatsApp."
          action={
            <Button
              onClick={generate}
              disabled={submitting}
              data-testid="generate-link"
            >
              {submitting ? 'Gerando…' : 'Gerar link'}
            </Button>
          }
        />
      )}

      {link && (
        <div
          className="flex flex-col gap-4 rounded-md border border-neutral-200 bg-neutral-0 p-6"
          data-testid="link-result"
        >
          <div className="flex flex-col gap-2">
            <span className="text-xs uppercase text-neutral-500 tracking-wider">URL</span>
            <code
              className="block w-full break-all rounded-md bg-neutral-100 px-3 py-2 text-sm text-neutral-900"
              data-testid="link-url"
            >
              {link.url}
            </code>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={copy} data-testid="copy-url">
                Copiar URL
              </Button>
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center h-8 px-3 rounded-md text-sm border border-primary-300 text-primary-700 hover:bg-primary-50"
                data-testid="share-whatsapp"
              >
                Compartilhar no WhatsApp
              </a>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-xs uppercase text-neutral-500 tracking-wider">QR Code</span>
            <img
              src={link.qr_code_base64}
              alt="QR code do link de onboarding"
              className="w-48 h-48 rounded-md border border-neutral-200 bg-neutral-0 p-2"
              data-testid="link-qr"
            />
          </div>
          <div className="flex">
            <Button
              variant="ghost"
              size="sm"
              onClick={generate}
              disabled={submitting}
              data-testid="generate-link-again"
            >
              {submitting ? 'Gerando…' : 'Gerar outro link'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
