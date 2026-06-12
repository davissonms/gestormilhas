/**
 * PassageirosFieldArray — dynamic add/remove list of family travellers.
 * Each row collects: nome, sobrenome, CPF (opcional), data_nascimento, parentesco.
 */
import * as React from 'react';
import { Button, MaskedInput, TextField } from '@gestormilhas/ui';

export interface PassageiroDraft {
  nome: string;
  sobrenome: string;
  cpfRaw: string;
  data_nascimento: string;
  parentesco: string;
}

const blank = (): PassageiroDraft => ({
  nome: '',
  sobrenome: '',
  cpfRaw: '',
  data_nascimento: '',
  parentesco: '',
});

export interface PassageirosFieldArrayProps {
  value: PassageiroDraft[];
  onChange: (next: PassageiroDraft[]) => void;
}

export function PassageirosFieldArray({ value, onChange }: PassageirosFieldArrayProps) {
  const update = (idx: number, patch: Partial<PassageiroDraft>) => {
    onChange(value.map((p, i) => (i === idx ? { ...p, ...patch } : p)));
  };
  const remove = (idx: number) => onChange(value.filter((_, i) => i !== idx));
  const add = () => onChange([...value, blank()]);

  return (
    <section className="flex flex-col gap-4" data-testid="passageiros-section">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg text-neutral-900">
          Passageiros familiares (opcional)
        </h2>
        <Button type="button" variant="secondary" size="sm" onClick={add} data-testid="passageiro-add">
          + Adicionar passageiro
        </Button>
      </div>
      {value.length === 0 && (
        <p className="text-sm text-neutral-500">
          Adicione cônjuge, filhos ou outros familiares que viajam com você.
        </p>
      )}
      <div className="flex flex-col gap-6">
        {value.map((p, idx) => (
          <div
            key={idx}
            className="border border-neutral-200 rounded-md p-4 bg-neutral-0 flex flex-col gap-3"
            data-testid={`passageiro-row-${idx}`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-neutral-700">
                Passageiro {idx + 1}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => remove(idx)}
                data-testid={`passageiro-remove-${idx}`}
              >
                Remover
              </Button>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <TextField
                label="Nome*"
                name={`pax_nome_${idx}`}
                value={p.nome}
                onChange={(e) => update(idx, { nome: e.target.value })}
              />
              <TextField
                label="Sobrenome*"
                name={`pax_sobrenome_${idx}`}
                value={p.sobrenome}
                onChange={(e) => update(idx, { sobrenome: e.target.value })}
              />
              <MaskedInput
                label="CPF"
                name={`pax_cpf_${idx}`}
                mask="cpf"
                value={p.cpfRaw}
                onChange={(_, raw) => update(idx, { cpfRaw: raw })}
              />
              <TextField
                label="Data de nascimento"
                name={`pax_dob_${idx}`}
                type="date"
                value={p.data_nascimento}
                onChange={(e) => update(idx, { data_nascimento: e.target.value })}
              />
              <TextField
                label="Parentesco"
                name={`pax_parentesco_${idx}`}
                value={p.parentesco}
                onChange={(e) => update(idx, { parentesco: e.target.value })}
                placeholder="filho, esposa, mãe…"
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
