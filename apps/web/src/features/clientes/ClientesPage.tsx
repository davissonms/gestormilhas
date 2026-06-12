import { useQuery } from '@tanstack/react-query';
import { Button, EmptyState } from '@gestormilhas/ui';
import { apiClient, ApiError } from '../../lib/api-client.js';

interface ClientesResponse {
  items: unknown[];
  page: number;
  pageSize: number;
  total: number;
}

const PAGE = 1;
const PAGE_SIZE = 20;

export function ClientesPage() {
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery<ClientesResponse, ApiError>({
    queryKey: ['clientes', PAGE, PAGE_SIZE],
    queryFn: () => apiClient.get<ClientesResponse>(`/clientes?page=${PAGE}&pageSize=${PAGE_SIZE}`),
  });

  if (isLoading) {
    return (
      <div
        role="status"
        aria-label="Carregando clientes"
        className="flex items-center justify-center py-24 text-neutral-500"
      >
        <svg
          aria-hidden="true"
          className="animate-spin h-6 w-6 text-primary-500"
          viewBox="0 0 24 24"
          fill="none"
        >
          <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="4" />
          <path d="M4 12a8 8 0 018-8" stroke="currentColor" strokeWidth="4" />
        </svg>
      </div>
    );
  }

  if (isError) {
    return (
      <EmptyState
        title="Não foi possível carregar"
        description={error?.message ?? 'Tente novamente em instantes.'}
        action={
          <Button onClick={() => refetch()} loading={isFetching}>
            Tentar novamente
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-end justify-between">
        <div>
          <h1 className="font-display text-2xl text-neutral-900">Clientes</h1>
          <p className="text-sm text-neutral-500">
            Carteira de clientes da sua conta — vazia até a Fase 2.
          </p>
        </div>
      </header>
      {data && data.items.length === 0 ? (
        <EmptyState
          title="Nenhum cliente cadastrado ainda"
          description="Esta área será preenchida na Fase 2 (Clientes + Onboarding)."
        />
      ) : (
        <div className="text-sm text-neutral-500">
          {data?.total} cliente(s) — listagem completa chega na Fase 2.
        </div>
      )}
    </div>
  );
}
