/**
 * ClienteForm — shared between create + edit pages.
 *
 * Uncontrolled inputs collected via FormData (<Form>) plus a few stateful
 * fields where formatting matters (CPF mask). Validation is client-side via
 * createClienteSchema.safeParse on submit; server errors override.
 *
 * Layout: 2-column grid on md+, single column on mobile.
 */
import * as React from 'react';
import {
  Button,
  DatePicker,
  Form,
  FormField,
  MaskedInput,
  TextField,
  applyCpfMask,
} from '@gestormilhas/ui';
import {
  createClienteSchema,
  idade,
  validarCPF,
  normalizarCPF,
  type ApiError as ApiErrorEntry,
} from '@gestormilhas/shared';
import { isoToDateInputValue } from '../../../lib/format.js';
import type { ClienteSummary, ClienteWritePayload } from '../api.js';

export interface ClienteFormProps {
  mode: 'create' | 'edit';
  initialValue?: ClienteSummary;
  submitting?: boolean;
  submitLabel?: string;
  onSubmit: (payload: ClienteWritePayload) => void;
  onCancel?: () => void;
  /** Server-side field errors (from ApiError.fieldErrors) */
  serverFieldErrors?: ApiErrorEntry[];
}

type FieldErrors = Record<string, string>;

export function ClienteForm({
  mode,
  initialValue,
  submitting,
  submitLabel,
  onSubmit,
  onCancel,
  serverFieldErrors,
}: ClienteFormProps) {
  const [cpfRaw, setCpfRaw] = React.useState<string>(() =>
    initialValue?.cpf ? normalizarCPF(initialValue.cpf) : '',
  );
  const [dob, setDob] = React.useState<string>(() =>
    isoToDateInputValue(initialValue?.data_nascimento ?? null),
  );
  const [errors, setErrors] = React.useState<FieldErrors>({});

  // Surface server errors onto the local error map
  React.useEffect(() => {
    if (!serverFieldErrors?.length) return;
    const next: FieldErrors = {};
    for (const e of serverFieldErrors) {
      if (e.field) next[e.field] = e.message ?? e.code;
    }
    setErrors((prev) => ({ ...prev, ...next }));
  }, [serverFieldErrors]);

  const cpfErrorLive =
    cpfRaw.length === 11 && !validarCPF(cpfRaw) ? 'CPF inválido' : undefined;

  const computedAge = React.useMemo(() => (dob ? idade(dob) : null), [dob]);

  const handleSubmit = (values: Record<string, string>) => {
    const nextErrors: FieldErrors = {};

    // CPF: live validation block (only when supplied)
    if (cpfRaw && cpfRaw.length !== 11) nextErrors.cpf = 'CPF deve ter 11 dígitos';
    else if (cpfRaw && !validarCPF(cpfRaw)) nextErrors.cpf = 'CPF inválido';

    const payload: Record<string, unknown> = {
      nome: values.nome?.trim() || undefined,
      sobrenome: values.sobrenome?.trim() || undefined,
      cpf: cpfRaw || undefined,
      data_nascimento: dob || undefined,
      email: values.email?.trim() || undefined,
      telefone: values.telefone?.trim() || undefined,
      passaporte_numero: values.passaporte_numero?.trim() || undefined,
      passaporte_validade: values.passaporte_validade || undefined,
      data_adesao: values.data_adesao || undefined,
      data_renovacao: values.data_renovacao || undefined,
      origem_indicacao: values.origem_indicacao?.trim() || undefined,
      status: values.status || undefined,
      observacoes: values.observacoes?.trim() || undefined,
    };

    // Strip undefined to avoid Zod refining over absent fields
    for (const k of Object.keys(payload)) {
      if (payload[k] === undefined) delete payload[k];
    }

    // Client-side Zod validation only when creating (server validates always)
    if (mode === 'create') {
      const parsed = createClienteSchema.safeParse(payload);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const field = String(issue.path[0] ?? '');
          if (field && !nextErrors[field]) {
            nextErrors[field] = issue.message;
          }
        }
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    onSubmit(payload as unknown as ClienteWritePayload);
  };

  const initial = initialValue;

  return (
    <Form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <FormField name="nome" label="Nome *" error={errors.nome}>
        <input
          id="nome"
          name="nome"
          defaultValue={initial?.nome ?? ''}
          required
          className="h-10 px-3 rounded-md border border-neutral-300 bg-neutral-0"
        />
      </FormField>
      <FormField name="sobrenome" label="Sobrenome" error={errors.sobrenome}>
        <input
          id="sobrenome"
          name="sobrenome"
          defaultValue={initial?.sobrenome ?? ''}
          className="h-10 px-3 rounded-md border border-neutral-300 bg-neutral-0"
        />
      </FormField>

      <MaskedInput
        label="CPF"
        mask="cpf"
        value={cpfRaw}
        onChange={(_m, raw) => setCpfRaw(raw)}
        error={errors.cpf ?? cpfErrorLive}
        hint={!errors.cpf && !cpfErrorLive ? applyCpfMask(cpfRaw) || 'XXX.XXX.XXX-XX' : undefined}
      />

      <DatePicker
        label="Data de nascimento"
        value={dob}
        onChange={(e) => setDob(e.target.value)}
        error={errors.data_nascimento}
        hint={computedAge !== null ? `Idade: ${computedAge} ano(s)` : undefined}
      />

      <FormField name="email" label="E-mail" error={errors.email}>
        <input
          id="email"
          name="email"
          type="email"
          defaultValue={initial?.email ?? ''}
          className="h-10 px-3 rounded-md border border-neutral-300 bg-neutral-0"
        />
      </FormField>
      <FormField name="telefone" label="Telefone" error={errors.telefone}>
        <input
          id="telefone"
          name="telefone"
          defaultValue={initial?.telefone ?? ''}
          className="h-10 px-3 rounded-md border border-neutral-300 bg-neutral-0"
        />
      </FormField>

      <FormField
        name="passaporte_numero"
        label="Passaporte (número)"
        error={errors.passaporte_numero}
      >
        <input
          id="passaporte_numero"
          name="passaporte_numero"
          defaultValue={initial?.passaporte_numero ?? ''}
          className="h-10 px-3 rounded-md border border-neutral-300 bg-neutral-0"
        />
      </FormField>
      <FormField
        name="passaporte_validade"
        label="Passaporte — validade"
        error={errors.passaporte_validade}
      >
        <input
          id="passaporte_validade"
          name="passaporte_validade"
          type="date"
          defaultValue={isoToDateInputValue(initial?.passaporte_validade ?? null)}
          className="h-10 px-3 rounded-md border border-neutral-300 bg-neutral-0"
        />
      </FormField>

      <FormField name="data_adesao" label="Data de adesão *" error={errors.data_adesao}>
        <input
          id="data_adesao"
          name="data_adesao"
          type="date"
          defaultValue={
            isoToDateInputValue(initial?.data_adesao ?? null) ||
            new Date().toISOString().slice(0, 10)
          }
          required
          className="h-10 px-3 rounded-md border border-neutral-300 bg-neutral-0"
        />
      </FormField>
      <FormField name="data_renovacao" label="Data de renovação" error={errors.data_renovacao}>
        <input
          id="data_renovacao"
          name="data_renovacao"
          type="date"
          defaultValue={isoToDateInputValue(initial?.data_renovacao ?? null)}
          className="h-10 px-3 rounded-md border border-neutral-300 bg-neutral-0"
        />
      </FormField>

      <FormField name="origem_indicacao" label="Origem / indicação" error={errors.origem_indicacao}>
        <input
          id="origem_indicacao"
          name="origem_indicacao"
          defaultValue={initial?.origem_indicacao ?? ''}
          className="h-10 px-3 rounded-md border border-neutral-300 bg-neutral-0"
        />
      </FormField>
      <FormField name="status" label="Status" error={errors.status}>
        <select
          id="status"
          name="status"
          defaultValue={initial?.status ?? 'ativo'}
          className="h-10 px-3 rounded-md border border-neutral-300 bg-neutral-0"
        >
          <option value="ativo">ativo</option>
          <option value="pausado">pausado</option>
          <option value="inativo">inativo</option>
        </select>
      </FormField>

      <FormField
        name="observacoes"
        label="Observações"
        error={errors.observacoes}
        className="md:col-span-2"
      >
        <textarea
          id="observacoes"
          name="observacoes"
          defaultValue={initial?.observacoes ?? ''}
          rows={3}
          className="px-3 py-2 rounded-md border border-neutral-300 bg-neutral-0"
        />
      </FormField>

      <div className="md:col-span-2 flex items-center justify-end gap-2 mt-2">
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel} disabled={submitting}>
            Cancelar
          </Button>
        )}
        <Button type="submit" loading={submitting}>
          {submitLabel ?? (mode === 'create' ? 'Criar cliente' : 'Salvar alterações')}
        </Button>
      </div>
    </Form>
  );
}
