/**
 * Typed wrappers over apiClient for Contas + Movimentações + AtualizarSaldo
 * (Phase 3 plans 03-02, 03-03, 03-04).
 *
 * SALDO_DIVERGENTE quirk: when atualizarSaldo throws ApiError with
 * code='SALDO_DIVERGENTE', the diff payload is on `err.data` — AtualizarSaldoModal
 * reads it directly. The API envelope is non-standard for this one path (03-04 D-04).
 */
import { apiClient } from '../../lib/api-client.js';
import type {
  ContaListItem,
  ContaDetail,
  CreateContaInput,
  UpdateContaInput,
  CreateMovimentacaoInput,
  Movimentacao,
  ExtratoResponse,
  ExtratoQuery,
  AtualizarSaldoInput,
  AtualizarSaldoResultIgual,
} from '@gestormilhas/shared';

/* --------- Contas --------- */

export function listContas(clienteId: string): Promise<{ items: ContaListItem[] }> {
  return apiClient.get(`/clientes/${clienteId}/contas`);
}

export function getConta(id: string): Promise<{ conta: ContaDetail }> {
  return apiClient.get(`/contas/${id}`);
}

export function createConta(
  clienteId: string,
  payload: CreateContaInput,
): Promise<{ conta: ContaDetail }> {
  return apiClient.post(`/clientes/${clienteId}/contas`, payload);
}

export function updateConta(
  id: string,
  payload: UpdateContaInput,
): Promise<{ conta: ContaDetail }> {
  return apiClient.patch(`/contas/${id}`, payload);
}

export function archiveConta(id: string): Promise<{ archived: true }> {
  return apiClient.delete(`/contas/${id}`);
}

/* --------- Movimentações --------- */

export function lancarMovimentacao(
  contaId: string,
  payload: CreateMovimentacaoInput,
): Promise<{ movimentacao: Movimentacao }> {
  return apiClient.post(`/contas/${contaId}/movimentacoes`, payload);
}

export function softDeleteMovimentacao(
  movId: string,
  motivo: string,
): Promise<{ archived: true; movimentacao_id: string; motivo: string }> {
  return apiClient.delete(`/movimentacoes/${movId}`, { motivo });
}

export function listExtrato(
  contaId: string,
  query: Partial<ExtratoQuery> = {},
): Promise<ExtratoResponse> {
  const qs = buildQuery({
    tipo: query.tipo,
    from: query.from instanceof Date ? query.from.toISOString().slice(0, 10) : (query.from as unknown as string | undefined),
    to: query.to instanceof Date ? query.to.toISOString().slice(0, 10) : (query.to as unknown as string | undefined),
    page: query.page,
    pageSize: query.pageSize,
  });
  return apiClient.get(`/contas/${contaId}/extrato${qs}`);
}

/* --------- AtualizarSaldo --------- */

export function atualizarSaldo(
  contaId: string,
  payload: { saldo_informado: number; data: string },
): Promise<AtualizarSaldoResultIgual> {
  return apiClient.post(`/contas/${contaId}/atualizar-saldo`, payload);
}

/* --------- helpers --------- */

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === '' || v === null) continue;
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

export type {
  ContaListItem,
  ContaDetail,
  CreateContaInput,
  UpdateContaInput,
  Movimentacao,
  CreateMovimentacaoInput,
  ExtratoResponse,
  ExtratoQuery,
  AtualizarSaldoInput,
  AtualizarSaldoResultIgual,
};
