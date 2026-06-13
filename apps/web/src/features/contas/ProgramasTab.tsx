import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Badge, Button, EmptyState, useToast } from '@gestormilhas/ui';
import type { ContaListItem, CreateContaInput } from '@gestormilhas/shared';
import { ApiError } from '../../lib/api-client.js';
import { formatMilhas, formatCPM, formatDateBR } from '../../lib/format.js';
import { createConta, listContas } from './api.js';
import { ProgramaFormModal } from './components/ProgramaFormModal.js';

export interface ProgramasTabProps {
  clienteId: string;
}

export function ProgramasTab({ clienteId }: ProgramasTabProps) {
  const toast = useToast();
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = React.useState(false);

  const query = useQuery<{ items: ContaListItem[] }, ApiError>({
    queryKey: ['contas', clienteId],
    queryFn: () => listContas(clienteId),
  });

  const createMut = useMutation({
    mutationFn: (payload: CreateContaInput) => createConta(clienteId, payload),
    onSuccess: () => {
      toast.success('Programa cadastrado');
      setModalOpen(false);
      void qc.invalidateQueries({ queryKey: ['contas', clienteId] });
    },
    onError: (err: ApiError) => toast.error(err.message ?? 'Erro ao cadastrar'),
  });

  if (query.isLoading) {
    return <div className="text-sm text-neutral-500" role="status">Carregando programas…</div>;
  }

  const contas = query.data?.items ?? [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button onClick={() => setModalOpen(true)}>Cadastrar programa</Button>
      </div>

      {contas.length === 0 ? (
        <EmptyState
          title="Nenhum programa cadastrado"
          description="Adicione o primeiro programa para começar a registrar movimentações."
          action={<Button onClick={() => setModalOpen(true)}>Cadastrar programa</Button>}
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {contas.map((c) => (
            <li
              key={c.id}
              className="flex flex-col gap-2 rounded-lg border border-neutral-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-medium text-neutral-900">{c.programa}</h3>
                  <p className="text-xs text-neutral-500">
                    {c.tipo_programa}{c.numero_conta ? ` · ${c.numero_conta}` : ''}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Badge variant={c.status === 'ativa' ? 'success' : 'neutral'}>
                    {c.status}
                  </Badge>
                  {c.saldo_atualizado_em == null && (
                    <Badge variant="warning">precisa conferir</Badge>
                  )}
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-1 text-sm">
                <dt className="text-neutral-500">Saldo:</dt>
                <dd className="font-mono text-neutral-900">{formatMilhas(c.saldo.saldo)}</dd>
                <dt className="text-neutral-500">CPM médio:</dt>
                <dd className="font-mono">{formatCPM(c.saldo.cpm_medio_brl)}</dd>
                <dt className="text-neutral-500">Conferido em:</dt>
                <dd>{formatDateBR(c.saldo_atualizado_em)}</dd>
              </dl>
              <div className="flex justify-end">
                <Link
                  to={`/contas/${c.id}`}
                  className="text-sm text-primary-700 hover:underline"
                >
                  Ver detalhes →
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ProgramaFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        submitting={createMut.isPending}
        onSubmit={(payload) => createMut.mutate(payload as CreateContaInput)}
      />
    </div>
  );
}
