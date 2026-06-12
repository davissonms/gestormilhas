/**
 * ProgramasField — captures the loyalty programs the customer claims to
 * already have. Output is a `string[]` written verbatim to the form's
 * `respostas.programas_declarados`. NO contas_programa is created — that's
 * deferred to Phase 3 (D-19).
 */
import * as React from 'react';
import { Button, TextField } from '@gestormilhas/ui';

const COMMON = ['Smiles', 'LATAM Pass', 'TudoAzul', 'Livelo', 'Esfera'] as const;

export interface ProgramasFieldProps {
  value: string[];
  onChange: (next: string[]) => void;
}

export function ProgramasField({ value, onChange }: ProgramasFieldProps) {
  const [other, setOther] = React.useState('');

  const toggle = (name: string) => {
    if (value.includes(name)) onChange(value.filter((v) => v !== name));
    else onChange([...value, name]);
  };

  const addOther = () => {
    const trimmed = other.trim();
    if (!trimmed) return;
    if (!value.includes(trimmed)) onChange([...value, trimmed]);
    setOther('');
  };

  return (
    <section className="flex flex-col gap-3" data-testid="programas-section">
      <h2 className="font-display text-lg text-neutral-900">
        Programas que você já participa (opcional)
      </h2>
      <p className="text-sm text-neutral-500">
        Marque os programas em que você já tem cadastro. O gestor cadastrará as contas depois.
      </p>
      <div className="flex flex-wrap gap-2">
        {COMMON.map((name) => {
          const active = value.includes(name);
          return (
            <button
              key={name}
              type="button"
              data-testid={`programa-${name.toLowerCase().replace(/\s+/g, '-')}`}
              aria-pressed={active}
              onClick={() => toggle(name)}
              className={
                active
                  ? 'px-3 py-1.5 rounded-full text-sm border border-primary-500 bg-primary-50 text-primary-700'
                  : 'px-3 py-1.5 rounded-full text-sm border border-neutral-300 bg-neutral-0 text-neutral-700 hover:bg-neutral-50'
              }
            >
              {name}
            </button>
          );
        })}
      </div>
      <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
        <div className="flex-1">
          <TextField
            label="Outro programa"
            name="programa_outro"
            value={other}
            onChange={(e) => setOther(e.target.value)}
            placeholder="Ex: AAdvantage"
          />
        </div>
        <Button type="button" variant="secondary" onClick={addOther} data-testid="programa-add-other">
          Adicionar
        </Button>
      </div>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-2" data-testid="programas-selected">
          {value.map((p) => (
            <span
              key={p}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-neutral-100 text-neutral-700 text-xs"
            >
              {p}
              <button
                type="button"
                aria-label={`Remover ${p}`}
                className="text-neutral-500 hover:text-danger-700"
                onClick={() => onChange(value.filter((v) => v !== p))}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
