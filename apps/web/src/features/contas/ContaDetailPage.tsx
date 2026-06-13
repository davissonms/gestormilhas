import * as React from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  EmptyState,
  Tabs,
  useToast,
} from '@gestormilhas/ui';
import type {
  ContaDetail,
  CreateMovimentacaoInput,
  ExtratoResponse,
  Movimentacao,
} from '@gestormilhas/shared';
import { ApiError } from '../../lib/api-client.js';
import { formatBRL, formatCPM, formatDateBR, formatMilhas } from '../../lib/format.js';
import {
  atualizarSaldo,
  getConta,
  lancarMovimentacao,
  listExtrato,
  softDeleteMovimentacao,
} from './api.js';
import { MovimentacaoFormModal } from './components/MovimentacaoFormModal.js';
import { AtualizarSaldoModal } from './components/AtualizarSaldoModal.js';

interface DivergenciaPayload {
  saldo_calculado: number;
  saldo_informado: number;
  diferenca: number;
  sugestao_ajuste: {
    tipo: 'ajuste_positivo' | 'ajuste_negativo';
    quantidade: number;
  };
}

export function ContaDetailPage() {
  const { id } = useParams<{ id: string }>();
  const contaId = id!;
  const toast = useToast();
  const qc = useQueryClient();

  const [movModalOpen, setMovModalOpen] = React.useState(false);
  const [movPrefill, setMovPrefill] = React.useState<
    | {
        tipo: 'entrada_compra' | 'ajuste_positivo' | 'ajuste_negativo';
        quantidade?: number;
        descricao?: string;
      }
    | undefined
  >();
  const [saldoModalOpen, setSaldoModalOpen] = React.useState(false);
  const [divergencia, setDivergencia] = React.useState<DivergenciaPayload | null>(null);
  const [page, setPage] = React.useState(1);

  const contaQuery = useQuery<{ conta: ContaDetail }, ApiError>({
    queryKey: ['conta', contaId],
    queryFn: () => getConta(contaId),
  });

  const extratoQuery = useQuery<ExtratoResponse, ApiError>({
    queryKey: ['extrato', contaId, page],
    queryFn: () => listExtrato(contaId, { page, pageSize: 25 }),
  });

  const lancarMut = useMutation({
    mutationFn: (payload: CreateMovimentacaoInput) => lancarMovimentacao(contaId, payload),
    onSuccess: () => {
      toast.success('Movimentação lançada');
      setMovModalOpen(false);
      setMovPrefill(undefined);
      void qc.invalidateQueries({ queryKey: ['conta', contaId] });
      void qc.invalidateQueries({ queryKey: ['extrato', contaId] });
      // After ajuste, if we came from divergência, re-attempt atualizar-saldo automatically
      if (divergencia) {
        const { saldo_informado } = divergencia;
        const today = new Date().toISOString().slice(0, 10);
        atualizarSaldo(contaId, { saldo_informado, data: today })
          .then(() => {
            toast.success('Saldo confirmado após ajuste');
            setDivergencia(null);
            setSaldoModalOpen(false);
            void qc.invalidateQueries({ queryKey: ['conta', contaId] });
          })
          .catch(() => {
            // ignore; user can retry manually
            setDivergencia(null);
          });
      }
    },
    onError: (err: ApiError) => toast.error(err.message ?? 'Erro ao lançar'),
  });

  const deleteMovMut = useMutation({
    mutationFn: ({ movId, motivo }: { movId: string; motivo: string }) =>
      softDeleteMovimentacao(movId, motivo),
    onSuccess: () => {
      toast.success('Movimentação excluída');
      void qc.invalidateQueries({ queryKey: ['conta', contaId] });
      void qc.invalidateQueries({ queryKey: ['extrato', contaId] });
    },
    onError: (err: ApiError) => toast.error(err.message ?? 'Erro ao excluir'),
  });

  const atualizarMut = useMutation({
    mutationFn: (payload: { saldo_informado: number; data: string }) =>
      atualizarSaldo(contaId, payload),
    onSuccess: () => {
      toast.success('Saldo confirmado');
      setSaldoModalOpen(false);
      setDivergencia(null);
      void qc.invalidateQueries({ queryKey: ['conta', contaId] });
    },
    onError: (err: ApiError) => {
      if (err.code === 'SALDO_DIVERGENTE' && err.data) {
        setDivergencia(err.data as DivergenciaPayload);
      } else {
        toast.error(err.message ?? 'Erro ao atualizar saldo');
      }
    },
  });

  if (contaQuery.isLoading) {
    return <div className="text-sm text-neutral-500" role="status">Carregando…</div>;
  }
  if (contaQuery.isError) {
    return (
      <EmptyState
        title="Não foi possível carregar"
        description={contaQuery.error?.message ?? 'Tente novamente.'}
        action={<Button onClick={() => contaQuery.refetch()}>Tentar novamente</Button>}
      />
    );
  }

  const conta = contaQuery.data!.conta;
  const meta = extratoQuery.data?.meta;

  function handleDeleteMov(mov: Movimentacao) {
    const motivo = window.prompt(`Motivo da exclusão (mínimo 10 caracteres):`);
    if (!motivo || motivo.trim().length < 10) {
      toast.error('Motivo precisa ter no mínimo 10 caracteres');
      return;
    }
    deleteMovMut.mutate({ movId: mov.id, motivo: motivo.trim() });
  }

  function openLancarAjuste(sugestao: DivergenciaPayload['sugestao_ajuste']) {
    setMovPrefill({
      tipo: sugestao.tipo,
      quantidade: sugestao.quantidade,
      descricao: 'Ajuste de conferência mensal',
    });
    setSaldoModalOpen(false);
    setMovModalOpen(true);
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <Link
          to={`/clientes/${conta.cliente_id}`}
          className="text-sm text-primary-700 hover:underline"
        >
          ← voltar para cliente
        </Link>
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <h1 className="text-2xl font-semibold">{conta.programa}</h1>
            <p className="text-sm text-neutral-500">
              {conta.tipo_programa}{conta.numero_conta ? ` · ${conta.numero_conta}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={conta.status === 'ativa' ? 'success' : 'neutral'}>
              {conta.status}
            </Badge>
            {conta.precisa_conferir && <Badge variant="warning">precisa conferir</Badge>}
            <Button onClick={() => setMovModalOpen(true)}>Lançar movimentação</Button>
            <Button variant="ghost" onClick={() => setSaldoModalOpen(true)}>
              Atualizar saldo
            </Button>
          </div>
        </div>
        <dl className="mt-2 grid grid-cols-2 gap-2 rounded-md bg-neutral-50 p-3 text-sm md:grid-cols-4">
          <dt className="text-neutral-500">Saldo:</dt>
          <dd className="font-mono text-lg font-semibold">{formatMilhas(conta.saldo.saldo)}</dd>
          <dt className="text-neutral-500">CPM médio:</dt>
          <dd className="font-mono">{formatCPM(conta.saldo.cpm_medio_brl)}</dd>
          <dt className="text-neutral-500">Conferido em:</dt>
          <dd>{formatDateBR(conta.saldo_atualizado_em)}</dd>
          <dt className="text-neutral-500">Próximo lembrete:</dt>
          <dd>{formatDateBR(conta.proximo_lembrete_saldo)}</dd>
        </dl>
      </header>

      <Tabs
        aria-label="Detalhes da conta"
        tabs={[
          {
            id: 'extrato',
            label: 'Extrato',
            content: (
              <div className="flex flex-col gap-3">
                {extratoQuery.isLoading ? (
                  <div className="text-sm text-neutral-500" role="status">Carregando extrato…</div>
                ) : extratoQuery.data && extratoQuery.data.items.length > 0 ? (
                  <>
                    <table className="w-full table-auto border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-neutral-200 text-left text-xs uppercase text-neutral-500">
                          <th className="py-2">Data</th>
                          <th>Tipo</th>
                          <th>Qtd</th>
                          <th>Custo</th>
                          <th>CPM</th>
                          <th>Descrição</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {extratoQuery.data.items.map((m) => (
                          <tr key={m.id} className="border-b border-neutral-100">
                            <td className="py-2">{formatDateBR(m.data_movimento)}</td>
                            <td>
                              <Badge variant={m.sinal === 1 ? 'success' : 'warning'}>
                                {m.tipo}
                              </Badge>
                            </td>
                            <td className={`font-mono ${m.sinal === 1 ? 'text-emerald-700' : 'text-rose-700'}`}>
                              {formatMilhas(m.quantidade * m.sinal, { sign: true })}
                            </td>
                            <td className="font-mono">{formatBRL(m.custo_total_brl)}</td>
                            <td className="font-mono">{formatCPM(m.cpm_brl)}</td>
                            <td className="text-neutral-700">{m.descricao ?? '—'}</td>
                            <td>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleDeleteMov(m)}
                              >
                                Excluir
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {meta && (
                      <div className="flex items-center justify-between text-sm text-neutral-500">
                        <span>
                          Página {meta.page} · {extratoQuery.data.items.length} de {meta.total}
                        </span>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={meta.page <= 1}
                            onClick={() => setPage((p) => Math.max(1, p - 1))}
                          >
                            ← Anterior
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={meta.page * meta.pageSize >= meta.total}
                            onClick={() => setPage((p) => p + 1)}
                          >
                            Próxima →
                          </Button>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <EmptyState
                    title="Nenhuma movimentação"
                    description="Lance a primeira movimentação para começar o livro-caixa."
                    action={<Button onClick={() => setMovModalOpen(true)}>Lançar movimentação</Button>}
                  />
                )}
              </div>
            ),
          },
          {
            id: 'detalhes',
            label: 'Detalhes',
            content: (
              <dl className="grid grid-cols-1 gap-3 text-sm md:grid-cols-2">
                <Field label="Programa">{conta.programa}</Field>
                <Field label="Tipo">{conta.tipo_programa}</Field>
                <Field label="Número da conta">{conta.numero_conta ?? '—'}</Field>
                <Field label="Status">{conta.status}</Field>
                <Field label="Criada em">{formatDateBR(conta.created_at)}</Field>
                <Field label="Atualizada em">{formatDateBR(conta.updated_at)}</Field>
              </dl>
            ),
          },
        ]}
      />

      <MovimentacaoFormModal
        open={movModalOpen}
        onClose={() => {
          setMovModalOpen(false);
          setMovPrefill(undefined);
        }}
        initialTipo={movPrefill?.tipo}
        initialQuantidade={movPrefill?.quantidade}
        initialDescricao={movPrefill?.descricao}
        submitting={lancarMut.isPending}
        onSubmit={(payload) => lancarMut.mutate(payload)}
      />

      <AtualizarSaldoModal
        open={saldoModalOpen}
        onClose={() => {
          setSaldoModalOpen(false);
          setDivergencia(null);
        }}
        submitting={atualizarMut.isPending}
        divergencia={divergencia}
        onSubmitConferencia={(payload) => atualizarMut.mutate(payload)}
        onLancarAjuste={openLancarAjuste}
      />
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase text-neutral-500">{label}</dt>
      <dd className="text-neutral-900">{children}</dd>
    </div>
  );
}
