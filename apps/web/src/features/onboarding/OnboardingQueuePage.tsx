/**
 * OnboardingQueuePage — gestor sees received submissions, filtered by status.
 * Click a row → review page.
 */
import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  DataTable,
  EmptyState,
  type DataTableColumn,
} from '@gestormilhas/ui';
import type {
  OnboardingResumoItem,
  OnboardingStatusValue,
} from '@gestormilhas/shared';
import { ApiError } from '../../lib/api-client.js';
import { formatDateBR } from '../../lib/format.js';
import { listOnboarding, type ListOnboardingResumoResponse } from './api.js';
import { OnboardingStatusBadge } from './components/OnboardingStatusBadge.js';

const STATUS_TABS: { value: OnboardingStatusValue; label: string }[] = [
  { value: 'enviado', label: 'Aguardando' },
  { value: 'respondido', label: 'Respondidos' },
  { value: 'importado', label: 'Importados' },
  { value: 'descartado', label: 'Descartados' },
];

const PAGE_SIZE = 25;

export function OnboardingQueuePage() {
  const navigate = useNavigate();
  const [status, setStatus] = React.useState<OnboardingStatusValue>('respondido');
  const [page, setPage] = React.useState(1);

  React.useEffect(() => setPage(1), [status]);

  const query = useQuery<ListOnboardingResumoResponse, ApiError>({
    queryKey: ['onboarding-list', status, page],
    queryFn: () => listOnboarding({ status, page, pageSize: PAGE_SIZE }),
  });

  const columns: DataTableColumn<OnboardingResumoItem>[] = [
    {
      key: 'cliente',
      header: 'Cliente',
      render: (row) => row.resumo.nome ?? <span className="text-neutral-500">—</span>,
    },
    {
      key: 'cpf',
      header: 'CPF',
      render: (row) => row.resumo.cpf_masked ?? <span className="text-neutral-500">—</span>,
    },
    {
      key: 'passageiros',
      header: 'Passageiros',
      render: (row) => row.resumo.passageiros_count,
    },
    {
      key: 'programas',
      header: 'Programas',
      render: (row) => row.resumo.programas_count,
    },
    {
      key: 'recebido_em',
      header: 'Recebido em',
      render: (row) => formatDateBR(row.lgpd_aceite_em ?? row.created_at),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <OnboardingStatusBadge status={row.status} />,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-2xl text-neutral-900">Onboarding</h1>
        <p className="text-sm text-neutral-500">
          Acompanhe os formulários enviados pelos clientes. Importe para criar/atualizar o cadastro.
        </p>
      </header>

      <div
        className="flex flex-wrap gap-2 border-b border-neutral-200 pb-2"
        role="tablist"
        data-testid="status-tabs"
      >
        {STATUS_TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={status === t.value}
            data-testid={`status-tab-${t.value}`}
            onClick={() => setStatus(t.value)}
            className={
              status === t.value
                ? 'px-3 py-1.5 rounded-md text-sm font-medium bg-primary-50 text-primary-700 border border-primary-200'
                : 'px-3 py-1.5 rounded-md text-sm font-medium text-neutral-700 hover:bg-neutral-100 border border-transparent'
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      {query.isError && (
        <EmptyState
          title="Não foi possível carregar"
          description={query.error?.message ?? 'Tente novamente.'}
          action={<Button onClick={() => query.refetch()}>Tentar novamente</Button>}
        />
      )}

      {query.isLoading && (
        <div role="status" className="text-sm text-neutral-500">
          Carregando…
        </div>
      )}

      {query.data && (
        <DataTable<OnboardingResumoItem>
          rows={query.data.items}
          columns={columns}
          keyExtractor={(row) => row.id}
          empty={
            <EmptyState
              title="Sem formulários aqui"
              description="Quando o cliente enviar o formulário, ele aparece nesta aba."
            />
          }
          onRowClick={(row) => navigate(`/onboarding/respostas/${row.id}`)}
          pagination={{
            page: query.data.page,
            pageSize: query.data.pageSize,
            total: query.data.total,
            onChange: setPage,
          }}
        />
      )}
    </div>
  );
}
