import * as React from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  EmptyState,
  Modal,
  Tabs,
  useToast,
} from '@gestormilhas/ui';
import { ApiError } from '../../lib/api-client.js';
import { useAuth } from '../auth/useAuth.js';
import { formatDateBR, statusBadgeVariant } from '../../lib/format.js';
import {
  archiveCliente,
  getCliente,
  restoreCliente,
  type ClienteDetailResponse,
} from './api.js';
import { PassageirosTab } from './components/PassageirosTab.js';
import { TimelineTab } from './components/TimelineTab.js';
import { ProgramasTab } from '../contas/ProgramasTab.js';

export function ClienteDetailPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const params = useParams<{ id: string }>();
  const clienteId = params.id!;
  const toast = useToast();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [showPii, setShowPii] = React.useState(false);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [restoreOpen, setRestoreOpen] = React.useState(false);

  const query = useQuery<ClienteDetailResponse, ApiError>({
    queryKey: ['cliente', clienteId, showPii ? 'pii' : 'masked'],
    queryFn: () => getCliente(clienteId, { includePii: showPii }),
  });

  const archiveMut = useMutation({
    mutationFn: () => archiveCliente(clienteId),
    onSuccess: (data) => {
      toast.success(`Cliente arquivado (${data.passageiros_arrastados} passageiro(s) também)`);
      void qc.invalidateQueries({ queryKey: ['clientes'] });
      setArchiveOpen(false);
      navigate('/clientes');
    },
    onError: (err: ApiError) => toast.error(err.message ?? 'Erro ao arquivar'),
  });

  const restoreMut = useMutation({
    mutationFn: () => restoreCliente(clienteId),
    onSuccess: () => {
      toast.success('Cliente restaurado');
      void qc.invalidateQueries({ queryKey: ['clientes'] });
      void qc.invalidateQueries({ queryKey: ['cliente', clienteId] });
      setRestoreOpen(false);
    },
    onError: (err: ApiError) => toast.error(err.message ?? 'Erro ao restaurar'),
  });

  if (query.isLoading) return <div className="text-sm text-neutral-500" role="status">Carregando…</div>;
  if (query.isError)
    return (
      <EmptyState
        title="Não foi possível carregar"
        description={query.error?.message ?? 'Tente novamente.'}
        action={<Button onClick={() => query.refetch()}>Tentar novamente</Button>}
      />
    );

  const cliente = query.data!.cliente;
  const archived = !!cliente.deleted_at;
  const passageirosCount = query.data!.passageiros.length;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl text-neutral-900">
            {cliente.nome} {cliente.sobrenome ?? ''}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-neutral-500">
            <span>{cliente.cpf_masked ?? '—'}</span>
            <Badge variant={statusBadgeVariant(cliente.status)}>
              {archived ? 'arquivado' : cliente.status}
            </Badge>
            {cliente.idade !== null && <span>{cliente.idade} anos</span>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link to={`/clientes/${clienteId}/editar`}>
            <Button variant="secondary">Editar</Button>
          </Link>
          {isAdmin && !archived && (
            <Button variant="danger" onClick={() => setArchiveOpen(true)}>
              Arquivar
            </Button>
          )}
          {isAdmin && archived && (
            <Button onClick={() => setRestoreOpen(true)}>Restaurar</Button>
          )}
        </div>
      </header>

      <Tabs
        aria-label="Detalhes do cliente"
        tabs={[
          {
            id: 'dados',
            label: 'Dados',
            content: (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <Field label="Nome">{cliente.nome}</Field>
                <Field label="Sobrenome">{cliente.sobrenome ?? '—'}</Field>
                <Field label="CPF">
                  <div className="flex items-center gap-2">
                    <span>{showPii ? cliente.cpf ?? '—' : cliente.cpf_masked ?? '—'}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setShowPii((s) => !s)}
                    >
                      {showPii ? 'Ocultar' : 'Mostrar CPF completo'}
                    </Button>
                  </div>
                </Field>
                <Field label="Data de nascimento">
                  {showPii ? formatDateBR(cliente.data_nascimento ?? null) : '—'}
                </Field>
                <Field label="E-mail">{cliente.email ?? '—'}</Field>
                <Field label="Telefone">{cliente.telefone ?? '—'}</Field>
                <Field label="Passaporte (número)">
                  {showPii ? cliente.passaporte_numero ?? '—' : '—'}
                </Field>
                <Field label="Passaporte (validade)">
                  {formatDateBR(cliente.passaporte_validade)}
                </Field>
                <Field label="Adesão">{formatDateBR(cliente.data_adesao)}</Field>
                <Field label="Renovação">{formatDateBR(cliente.data_renovacao)}</Field>
                <Field label="Origem">{cliente.origem_indicacao ?? '—'}</Field>
                <Field label="Status">{cliente.status}</Field>
                <Field label="Passageiros vinculados">{passageirosCount}</Field>
                <Field label="Observações" className="md:col-span-2">
                  {cliente.observacoes ?? '—'}
                </Field>
              </div>
            ),
          },
          {
            id: 'passageiros',
            label: 'Passageiros',
            content: <PassageirosTab clienteId={clienteId} isAdmin={isAdmin} />,
          },
          {
            id: 'programas',
            label: 'Programas',
            content: <ProgramasTab clienteId={clienteId} />,
          },
          {
            id: 'timeline',
            label: 'Timeline',
            content: <TimelineTab clienteId={clienteId} />,
          },
        ]}
      />

      <Modal
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        title="Arquivar cliente?"
        actions={
          <>
            <Button variant="ghost" onClick={() => setArchiveOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={archiveMut.isPending}
              onClick={() => archiveMut.mutate()}
            >
              Arquivar
            </Button>
          </>
        }
      >
        <p>
          Você tem certeza? Os {passageirosCount} passageiro(s) vinculado(s) também serão arquivados.
          A operação pode ser revertida via Restaurar.
        </p>
      </Modal>

      <Modal
        open={restoreOpen}
        onClose={() => setRestoreOpen(false)}
        title="Restaurar cliente?"
        actions={
          <>
            <Button variant="ghost" onClick={() => setRestoreOpen(false)}>
              Cancelar
            </Button>
            <Button loading={restoreMut.isPending} onClick={() => restoreMut.mutate()}>
              Restaurar
            </Button>
          </>
        }
      >
        <p>O cliente e seus passageiros arquivados em conjunto voltarão a ficar ativos.</p>
      </Modal>
    </div>
  );
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-1 ${className ?? ''}`}>
      <span className="text-xs uppercase tracking-wide text-neutral-500">{label}</span>
      <span className="text-neutral-900">{children}</span>
    </div>
  );
}
