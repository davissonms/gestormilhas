import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, EmptyState, useToast } from '@gestormilhas/ui';
import { ApiError } from '../../lib/api-client.js';
import {
  createCliente,
  getCliente,
  updateCliente,
  type ClienteDetailResponse,
  type ClienteSummary,
  type ClienteWritePayload,
} from './api.js';
import { ClienteForm } from './components/ClienteForm.js';

export interface ClienteFormPageProps {
  mode: 'create' | 'edit';
}

export function ClienteFormPage({ mode }: ClienteFormPageProps) {
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const params = useParams<{ id?: string }>();
  const clienteId = params.id;

  const [serverErrors, setServerErrors] = React.useState<ApiError['fieldErrors']>();

  const detailQuery = useQuery<ClienteDetailResponse, ApiError>({
    queryKey: ['cliente', clienteId, 'edit-pii'],
    queryFn: () => getCliente(clienteId!, { includePii: true }),
    enabled: mode === 'edit' && !!clienteId,
  });

  const createMut = useMutation({
    mutationFn: (payload: ClienteWritePayload) => createCliente(payload),
    onSuccess: (data) => {
      toast.success('Cliente criado');
      void queryClient.invalidateQueries({ queryKey: ['clientes'] });
      navigate(`/clientes/${data.cliente.id}`);
    },
    onError: (err: ApiError) => {
      setServerErrors(err.fieldErrors);
      toast.error(err.message ?? 'Não foi possível criar o cliente');
    },
  });

  const updateMut = useMutation({
    mutationFn: (payload: Partial<ClienteWritePayload>) =>
      updateCliente(clienteId!, payload),
    onSuccess: () => {
      toast.success('Cliente atualizado');
      void queryClient.invalidateQueries({ queryKey: ['clientes'] });
      void queryClient.invalidateQueries({ queryKey: ['cliente', clienteId] });
      navigate(`/clientes/${clienteId}`);
    },
    onError: (err: ApiError) => {
      setServerErrors(err.fieldErrors);
      toast.error(err.message ?? 'Não foi possível atualizar o cliente');
    },
  });

  if (mode === 'edit' && detailQuery.isLoading) {
    return (
      <div className="text-sm text-neutral-500" role="status">
        Carregando…
      </div>
    );
  }
  if (mode === 'edit' && detailQuery.isError) {
    return (
      <EmptyState
        title="Não foi possível carregar"
        description={detailQuery.error?.message ?? 'Tente novamente.'}
        action={<Button onClick={() => detailQuery.refetch()}>Tentar novamente</Button>}
      />
    );
  }

  const initial: ClienteSummary | undefined =
    mode === 'edit' ? detailQuery.data?.cliente : undefined;

  return (
    <div className="flex flex-col gap-6 max-w-3xl">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-2xl text-neutral-900">
          {mode === 'create' ? 'Novo cliente' : 'Editar cliente'}
        </h1>
        <p className="text-sm text-neutral-500">
          {mode === 'create'
            ? 'Cadastre um novo cliente. O passageiro titular é criado automaticamente.'
            : 'Atualize as informações cadastrais.'}
        </p>
      </header>

      <ClienteForm
        mode={mode}
        initialValue={initial}
        submitting={createMut.isPending || updateMut.isPending}
        serverFieldErrors={serverErrors}
        onCancel={() => navigate(mode === 'edit' && clienteId ? `/clientes/${clienteId}` : '/clientes')}
        onSubmit={(payload) => {
          setServerErrors(undefined);
          if (mode === 'create') createMut.mutate(payload);
          else updateMut.mutate(payload);
        }}
      />
    </div>
  );
}
