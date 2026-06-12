import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  TextField,
  useToast,
  type DataTableColumn,
} from '@gestormilhas/ui';
import { ApiError } from '../../lib/api-client.js';
import { useDebouncedValue } from '../../lib/use-debounce.js';
import { useAuth } from '../auth/useAuth.js';
import { formatDateBR, statusBadgeVariant } from '../../lib/format.js';
import {
  listClientes,
  type ClienteSummary,
  type ListClientesResponse,
} from './api.js';

const PAGE_SIZE = 25;

export function ClientesPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const toast = useToast();
  const navigate = useNavigate();

  const [page, setPage] = React.useState(1);
  const [query, setQuery] = React.useState('');
  const [includeArchived, setIncludeArchived] = React.useState(false);
  const debouncedQuery = useDebouncedValue(query, 300);

  // Reset page on filter change
  React.useEffect(() => {
    setPage(1);
  }, [debouncedQuery, includeArchived]);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery<
    ListClientesResponse,
    ApiError
  >({
    queryKey: ['clientes', { page, pageSize: PAGE_SIZE, q: debouncedQuery, includeArchived }],
    queryFn: () =>
      listClientes({
        page,
        pageSize: PAGE_SIZE,
        q: debouncedQuery || undefined,
        includeArchived,
      }),
  });

  React.useEffect(() => {
    if (isError && error) toast.error(error.message ?? 'Erro ao carregar clientes');
  }, [isError, error, toast]);

  const columns: DataTableColumn<ClienteSummary>[] = [
    {
      key: 'nome',
      header: 'Nome',
      render: (r) => (
        <span className="font-medium text-neutral-900">
          {r.nome}
          {r.sobrenome ? ` ${r.sobrenome}` : ''}
        </span>
      ),
    },
    { key: 'cpf', header: 'CPF', render: (r) => r.cpf_masked ?? '—' },
    { key: 'email', header: 'E-mail', render: (r) => r.email ?? '—' },
    { key: 'adesao', header: 'Adesão', render: (r) => formatDateBR(r.data_adesao) },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <Badge variant={statusBadgeVariant(r.status)}>
          {r.deleted_at ? 'arquivado' : r.status}
        </Badge>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl text-neutral-900">Clientes</h1>
          <p className="text-sm text-neutral-500">
            Carteira de clientes da sua conta.
          </p>
        </div>
        <Link to="/clientes/novo">
          <Button>Novo cliente</Button>
        </Link>
      </header>

      <div className="flex flex-col gap-3 md:flex-row md:items-end">
        <div className="md:w-72">
          <TextField
            label="Buscar"
            placeholder="Nome ou e-mail"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {isAdmin && (
          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
            />
            Mostrar arquivados
          </label>
        )}
      </div>

      {isError && (
        <EmptyState
          title="Não foi possível carregar"
          description={error?.message ?? 'Tente novamente em instantes.'}
          action={
            <Button onClick={() => refetch()} loading={isFetching}>
              Tentar novamente
            </Button>
          }
        />
      )}

      {!isError && (
        <DataTable<ClienteSummary>
          columns={columns}
          rows={data?.items ?? []}
          keyExtractor={(r) => r.id}
          loading={isLoading}
          onRowClick={(r) => navigate(`/clientes/${r.id}`)}
          pagination={
            data
              ? {
                  page: data.page,
                  pageSize: data.pageSize,
                  total: data.total,
                  onChange: setPage,
                }
              : undefined
          }
          empty={
            <EmptyState
              title="Nenhum cliente encontrado"
              description={
                debouncedQuery
                  ? 'Tente outra busca ou cadastre um novo.'
                  : 'Cadastre o primeiro cliente para começar.'
              }
              action={
                <Link to="/clientes/novo">
                  <Button>Novo cliente</Button>
                </Link>
              }
            />
          }
        />
      )}
    </div>
  );
}
