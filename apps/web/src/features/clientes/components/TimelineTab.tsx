import { useQuery } from '@tanstack/react-query';
import { EmptyState } from '@gestormilhas/ui';
import { ApiError } from '../../../lib/api-client.js';
import { getHistorico, type HistoricoResponse } from '../api.js';

export interface TimelineTabProps {
  clienteId: string;
}

export function TimelineTab({ clienteId }: TimelineTabProps) {
  const query = useQuery<HistoricoResponse, ApiError>({
    queryKey: ['historico', clienteId],
    queryFn: () => getHistorico(clienteId),
  });

  if (query.isLoading) return <div className="text-sm text-neutral-500">Carregando…</div>;
  if (query.isError)
    return (
      <EmptyState
        title="Erro ao carregar histórico"
        description={query.error?.message ?? 'Tente novamente.'}
      />
    );

  const items = query.data?.items ?? [];

  if (items.length === 0) {
    return (
      <EmptyState
        title="Histórico vazio"
        description="Eventos aparecerão aqui conforme você usar o sistema (emissões, transferências, demandas)."
      />
    );
  }

  return (
    <ul className="flex flex-col gap-2">
      {items.map((ev, idx) => (
        <li
          key={idx}
          className="rounded-md border border-neutral-200 bg-neutral-0 p-3 text-sm"
        >
          <pre className="text-xs text-neutral-700 whitespace-pre-wrap">
            {JSON.stringify(ev, null, 2)}
          </pre>
        </li>
      ))}
    </ul>
  );
}
