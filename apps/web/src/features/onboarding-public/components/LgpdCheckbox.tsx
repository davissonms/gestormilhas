/**
 * LgpdCheckbox — mandatory consent gate (SEC-04, D-16).
 *
 * The visible state is UX-only — the server captures the consent ts/ip/ua
 * itself (T-02-19 anti-forgery). The body only signals aceito:true.
 */
import * as React from 'react';

export interface LgpdCheckboxProps {
  checked: boolean;
  onChange: (next: boolean) => void;
}

export function LgpdCheckbox({ checked, onChange }: LgpdCheckboxProps) {
  return (
    <section
      className="flex items-start gap-3 border border-neutral-200 rounded-md p-4 bg-neutral-0"
      data-testid="lgpd-section"
    >
      <input
        id="lgpd_aceito"
        name="lgpd_aceito"
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-4 w-4 accent-primary-500"
        data-testid="lgpd-checkbox"
        required
      />
      <label htmlFor="lgpd_aceito" className="text-sm text-neutral-700 leading-relaxed">
        Li e aceito os termos de privacidade conforme a{' '}
        <a
          href="https://www.gov.br/anpd/pt-br"
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary-700 underline"
        >
          LGPD (Lei 13.709/2018)
        </a>
        . Autorizo o gestor a tratar meus dados para emissão de passagens e
        gestão de milhas.
      </label>
    </section>
  );
}
