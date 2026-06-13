import * as React from 'react';
import { Button, Form, Modal, TextField } from '@gestormilhas/ui';
import { SEED_PROGRAMAS } from '@gestormilhas/shared';
import type {
  ContaDetail,
  CreateContaInput,
  UpdateContaInput,
} from '@gestormilhas/shared';

export interface ProgramaFormModalProps {
  open: boolean;
  onClose: () => void;
  initial?: Partial<ContaDetail>;
  submitting?: boolean;
  onSubmit: (payload: CreateContaInput | UpdateContaInput) => void;
}

export function ProgramaFormModal({
  open,
  onClose,
  initial,
  submitting,
  onSubmit,
}: ProgramaFormModalProps) {
  const [programa, setPrograma] = React.useState(initial?.programa ?? '');
  const [tipo, setTipo] = React.useState<'aereo' | 'banco' | 'coalizao'>(
    initial?.tipo_programa ?? 'aereo',
  );
  const [numero, setNumero] = React.useState(initial?.numero_conta ?? '');
  const [status, setStatus] = React.useState<'ativa' | 'inativa'>(
    initial?.status ?? 'ativa',
  );
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    if (open) {
      setPrograma(initial?.programa ?? '');
      setTipo(initial?.tipo_programa ?? 'aereo');
      setNumero(initial?.numero_conta ?? '');
      setStatus(initial?.status ?? 'ativa');
      setErrors({});
    }
  }, [open, initial]);

  const isEdit = Boolean(initial?.id);

  function handleSubmit() {
    const next: Record<string, string> = {};
    if (!programa.trim()) next.programa = 'Programa é obrigatório';
    if (programa.trim().length > 80) next.programa = 'Máximo 80 caracteres';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    const payload = {
      programa: programa.trim(),
      tipo_programa: tipo,
      numero_conta: numero.trim() || null,
      status,
    } as CreateContaInput;
    onSubmit(payload);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Editar programa' : 'Cadastrar programa'}
      actions={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button onClick={handleSubmit} loading={submitting}>
            {isEdit ? 'Salvar' : 'Cadastrar'}
          </Button>
        </>
      }
    >
      <Form onSubmit={handleSubmit}>
        <TextField
          label="Programa"
          value={programa}
          onChange={(e) => setPrograma(e.target.value)}
          placeholder="Smiles, Livelo, etc."
          list="seed-programas"
          error={errors.programa}
        />
        <datalist id="seed-programas">
          {SEED_PROGRAMAS.map((p) => (
            <option key={p.nome} value={p.nome} />
          ))}
        </datalist>
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-neutral-900" htmlFor="tipo">
            Tipo
          </label>
          <select
            id="tipo"
            value={tipo}
            onChange={(e) => setTipo(e.target.value as typeof tipo)}
            className="rounded-md border border-neutral-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            <option value="aereo">Aéreo</option>
            <option value="banco">Banco / Carteira</option>
            <option value="coalizao">Coalizão</option>
          </select>
        </div>
        <TextField
          label="Número da conta"
          value={numero ?? ''}
          onChange={(e) => setNumero(e.target.value)}
          placeholder="opcional"
        />
        {isEdit && (
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-neutral-900" htmlFor="status">
              Status
            </label>
            <select
              id="status"
              value={status}
              onChange={(e) => setStatus(e.target.value as typeof status)}
              className="rounded-md border border-neutral-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              <option value="ativa">Ativa</option>
              <option value="inativa">Inativa</option>
            </select>
          </div>
        )}
      </Form>
    </Modal>
  );
}
