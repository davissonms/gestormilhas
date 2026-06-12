import * as React from 'react';
import {
  Button,
  DatePicker,
  Form,
  FormField,
  MaskedInput,
  Modal,
} from '@gestormilhas/ui';
import {
  normalizarCPF,
  validarCPF,
} from '@gestormilhas/shared';
import { isoToDateInputValue } from '../../../lib/format.js';
import type { PassageiroSummary, PassageiroWritePayload } from '../api.js';

export interface PassageiroFormModalProps {
  open: boolean;
  onClose: () => void;
  initial?: PassageiroSummary;
  /** Whether current user is admin (controls is_titular toggle). */
  isAdmin?: boolean;
  submitting?: boolean;
  onSubmit: (payload: PassageiroWritePayload) => void;
}

export function PassageiroFormModal({
  open,
  onClose,
  initial,
  isAdmin,
  submitting,
  onSubmit,
}: PassageiroFormModalProps) {
  const [cpfRaw, setCpfRaw] = React.useState(
    initial?.cpf ? normalizarCPF(initial.cpf) : '',
  );
  const [dob, setDob] = React.useState(isoToDateInputValue(initial?.data_nascimento ?? null));
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    if (open) {
      setCpfRaw(initial?.cpf ? normalizarCPF(initial.cpf) : '');
      setDob(isoToDateInputValue(initial?.data_nascimento ?? null));
      setErrors({});
    }
  }, [open, initial]);

  const handleSubmit = (values: Record<string, string>) => {
    const next: Record<string, string> = {};
    if (!values.nome || values.nome.trim().length < 2) next.nome = 'Informe ao menos 2 caracteres';
    if (!values.sobrenome || values.sobrenome.trim().length < 2)
      next.sobrenome = 'Informe ao menos 2 caracteres';
    if (cpfRaw && (cpfRaw.length !== 11 || !validarCPF(cpfRaw)))
      next.cpf = 'CPF inválido';
    if (Object.keys(next).length) {
      setErrors(next);
      return;
    }
    const payload: PassageiroWritePayload = {
      nome: values.nome!.trim(),
      sobrenome: values.sobrenome!.trim(),
      cpf: cpfRaw || undefined,
      data_nascimento: dob || undefined,
      passaporte_numero: values.passaporte_numero?.trim() || undefined,
      passaporte_validade: values.passaporte_validade || undefined,
      parentesco: values.parentesco?.trim() || undefined,
      is_titular: isAdmin ? values.is_titular === 'on' : undefined,
    };
    onSubmit(payload);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Editar passageiro' : 'Adicionar passageiro'}
    >
      <Form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <FormField name="nome" label="Nome *" error={errors.nome}>
          <input
            id="nome"
            name="nome"
            defaultValue={initial?.nome ?? ''}
            data-autofocus
            required
            className="h-10 px-3 rounded-md border border-neutral-300 bg-neutral-0"
          />
        </FormField>
        <FormField name="sobrenome" label="Sobrenome *" error={errors.sobrenome}>
          <input
            id="sobrenome"
            name="sobrenome"
            defaultValue={initial?.sobrenome ?? ''}
            required
            className="h-10 px-3 rounded-md border border-neutral-300 bg-neutral-0"
          />
        </FormField>
        <MaskedInput
          label="CPF"
          mask="cpf"
          value={cpfRaw}
          onChange={(_m, raw) => setCpfRaw(raw)}
          error={errors.cpf}
        />
        <DatePicker
          label="Data de nascimento"
          value={dob}
          onChange={(e) => setDob(e.target.value)}
        />
        <FormField name="passaporte_numero" label="Passaporte (número)">
          <input
            id="passaporte_numero"
            name="passaporte_numero"
            defaultValue={initial?.passaporte_numero ?? ''}
            className="h-10 px-3 rounded-md border border-neutral-300 bg-neutral-0"
          />
        </FormField>
        <FormField name="passaporte_validade" label="Passaporte — validade">
          <input
            id="passaporte_validade"
            name="passaporte_validade"
            type="date"
            defaultValue={isoToDateInputValue(initial?.passaporte_validade ?? null)}
            className="h-10 px-3 rounded-md border border-neutral-300 bg-neutral-0"
          />
        </FormField>
        <FormField name="parentesco" label="Parentesco">
          <input
            id="parentesco"
            name="parentesco"
            defaultValue={initial?.parentesco ?? ''}
            placeholder="ex.: filha, esposo, mãe"
            className="h-10 px-3 rounded-md border border-neutral-300 bg-neutral-0"
          />
        </FormField>
        {isAdmin && (
          <FormField name="is_titular" label="Titular?">
            <label className="inline-flex items-center gap-2 text-sm">
              <input
                id="is_titular"
                name="is_titular"
                type="checkbox"
                defaultChecked={initial?.is_titular ?? false}
              />
              Marcar este passageiro como titular
            </label>
          </FormField>
        )}
        <div className="md:col-span-2 flex items-center justify-end gap-2 mt-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button type="submit" loading={submitting}>
            {initial ? 'Salvar' : 'Adicionar'}
          </Button>
        </div>
      </Form>
    </Modal>
  );
}
