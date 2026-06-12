import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, EmptyState, useToast } from '@gestormilhas/ui';
import { ApiError } from '../../../lib/api-client.js';
import {
  createPassageiro,
  deletePassageiro,
  listPassageiros,
  updatePassageiro,
  type PassageiroSummary,
  type PassageiroWritePayload,
} from '../api.js';
import { PassageiroFormModal } from './PassageiroFormModal.js';

export interface PassageirosTabProps {
  clienteId: string;
  isAdmin?: boolean;
}

export function PassageirosTab({ clienteId, isAdmin }: PassageirosTabProps) {
  const toast = useToast();
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<PassageiroSummary | undefined>();

  const query = useQuery<{ items: PassageiroSummary[]; total: number }, ApiError>({
    queryKey: ['passageiros', clienteId],
    queryFn: () => listPassageiros(clienteId),
  });

  const createMut = useMutation({
    mutationFn: (payload: PassageiroWritePayload) => createPassageiro(clienteId, payload),
    onSuccess: () => {
      toast.success('Passageiro adicionado');
      setModalOpen(false);
      void qc.invalidateQueries({ queryKey: ['passageiros', clienteId] });
    },
    onError: (err: ApiError) => toast.error(err.message ?? 'Erro ao adicionar'),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<PassageiroWritePayload> }) =>
      updatePassageiro(id, payload),
    onSuccess: () => {
      toast.success('Passageiro atualizado');
      setModalOpen(false);
      setEditing(undefined);
      void qc.invalidateQueries({ queryKey: ['passageiros', clienteId] });
    },
    onError: (err: ApiError) => toast.error(err.message ?? 'Erro ao atualizar'),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deletePassageiro(id),
    onSuccess: () => {
      toast.success('Passageiro removido');
      void qc.invalidateQueries({ queryKey: ['passageiros', clienteId] });
    },
    onError: (err: ApiError) => toast.error(err.message ?? 'Erro ao remover'),
  });

  if (query.isLoading) return <div className="text-sm text-neutral-500">Carregando…</div>;
  if (query.isError)
    return (
      <EmptyState
        title="Erro ao carregar passageiros"
        description={query.error?.message ?? 'Tente novamente.'}
      />
    );

  const items = query.data?.items ?? [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div className="text-sm text-neutral-500">{items.length} passageiro(s)</div>
        <Button
          onClick={() => {
            setEditing(undefined);
            setModalOpen(true);
          }}
        >
          Adicionar passageiro
        </Button>
      </div>

      {items.length === 0 ? (
        <EmptyState
          title="Nenhum passageiro vinculado"
          description="Adicione familiares ou acompanhantes deste cliente."
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((p) => {
            const isProtectedTitular = p.is_titular && !p.deleted_at;
            return (
              <li
                key={p.id}
                className="flex items-center justify-between rounded-md border border-neutral-200 bg-neutral-0 p-3"
                data-testid="passageiro-row"
              >
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-neutral-900">
                      {p.nome} {p.sobrenome ?? ''}
                    </span>
                    {p.is_titular && <Badge variant="info">titular</Badge>}
                    {p.parentesco && (
                      <span className="text-xs text-neutral-500">({p.parentesco})</span>
                    )}
                  </div>
                  {p.cpf_masked && (
                    <span className="text-xs text-neutral-500">CPF: {p.cpf_masked}</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setEditing(p);
                      setModalOpen(true);
                    }}
                  >
                    Editar
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={isProtectedTitular || deleteMut.isPending}
                    title={
                      isProtectedTitular
                        ? 'Titular ativo só sai junto com o cliente arquivado'
                        : undefined
                    }
                    onClick={() => {
                      if (
                        window.confirm(`Remover ${p.nome}?`) &&
                        !isProtectedTitular
                      ) {
                        deleteMut.mutate(p.id);
                      }
                    }}
                  >
                    Remover
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <PassageiroFormModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditing(undefined);
        }}
        initial={editing}
        isAdmin={isAdmin}
        submitting={createMut.isPending || updateMut.isPending}
        onSubmit={(payload) => {
          if (editing) updateMut.mutate({ id: editing.id, payload });
          else createMut.mutate(payload);
        }}
      />
    </div>
  );
}
