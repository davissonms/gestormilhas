/**
 * <PublicLayout> — layout for public, un-authenticated pages (D-18, SEC-04).
 *
 * Used by the public onboarding form. Unlike <AppShell>, it has NO sidebar,
 * NO hamburger, NO user menu — just brand mark + main slot + LGPD footer.
 *
 * Huashu reference: editorial whitespace + single warm accent. Footer holds
 * the LGPD short notice required to make the customer's submission auditable.
 */
import * as React from 'react';
import { cn } from '../lib/cn.js';
import { Logo } from './Logo.js';

export interface PublicLayoutProps {
  children: React.ReactNode;
  /** Tenant display name shown next to the brand mark, e.g. "Agência Alfa". */
  tenantNome?: string | null;
  /** Optional override for the LGPD short notice in the footer. */
  lgpdNotice?: React.ReactNode;
  className?: string;
}

const DEFAULT_LGPD_NOTICE = (
  <>
    Ao enviar você confirma o aceite dos termos de privacidade conforme a LGPD
    (Lei 13.709/2018). Seus dados são tratados com confidencialidade pelo gestor.
  </>
);

export function PublicLayout({
  children,
  tenantNome,
  lgpdNotice,
  className,
}: PublicLayoutProps) {
  return (
    <div
      className={cn(
        'min-h-screen w-full flex flex-col bg-neutral-50 text-neutral-900',
        className,
      )}
    >
      <header
        className={cn(
          'flex items-center justify-center gap-3 px-4 py-6',
          'border-b border-neutral-200 bg-neutral-0',
        )}
        data-testid="public-layout-header"
      >
        <Logo size={28} />
        {tenantNome && (
          <span className="font-display text-lg text-neutral-700" data-testid="public-layout-tenant">
            {tenantNome}
          </span>
        )}
      </header>

      <main
        className="flex-1 w-full max-w-2xl mx-auto px-4 py-8 md:py-12"
        data-testid="public-layout-main"
      >
        {children}
      </main>

      <footer
        className="border-t border-neutral-200 bg-neutral-0 px-4 py-4 text-xs text-neutral-500 text-center"
        data-testid="public-layout-footer"
      >
        {lgpdNotice ?? DEFAULT_LGPD_NOTICE}
      </footer>
    </div>
  );
}
