/**
 * Typed wrappers over apiClient for Clientes + Passageiros endpoints
 * (Plans 02-02 + 02-03). Each function lives close to where it's consumed.
 */
import { apiClient } from '../../lib/api-client.js';

/* --------- Cliente types (mirror serializeCliente surface) --------- */

export type ClienteStatus = 'ativo' | 'inativo' | 'pausado';

export interface ClienteSummary {
  id: string;
  tenant_id: string;
  nome: string;
  sobrenome: string | null;
  email: string | null;
  telefone: string | null;
  passaporte_validade: string | null;
  data_adesao: string;
  data_renovacao: string | null;
  origem_indicacao: string | null;
  status: ClienteStatus;
  observacoes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  cpf_masked: string | null;
  idade: number | null;
  passageiros_count?: number;
  // Only when ?include=pii
  cpf?: string | null;
  data_nascimento?: string | null;
  passaporte_numero?: string | null;
}

export interface PassageiroSummary {
  id: string;
  tenant_id: string;
  cliente_id: string;
  nome: string;
  sobrenome: string | null;
  parentesco: string | null;
  is_titular: boolean;
  passaporte_validade: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  cpf_masked: string | null;
  idade: number | null;
  cpf?: string | null;
  data_nascimento?: string | null;
  passaporte_numero?: string | null;
}

export interface ListClientesResponse {
  items: ClienteSummary[];
  page: number;
  pageSize: number;
  total: number;
}

export interface ListClientesParams {
  page?: number;
  pageSize?: number;
  q?: string;
  includeArchived?: boolean;
}

export interface ClienteDetailResponse {
  cliente: ClienteSummary;
  passageiros: PassageiroSummary[];
}

export interface HistoricoResponse {
  items: unknown[];
  has_more: boolean;
}

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === '' || v === null) continue;
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

/* --------- Cliente endpoints --------- */

export function listClientes(p: ListClientesParams = {}): Promise<ListClientesResponse> {
  const qs = buildQuery({
    page: p.page ?? 1,
    pageSize: p.pageSize ?? 25,
    q: p.q,
    include_archived: p.includeArchived ? true : undefined,
  });
  return apiClient.get<ListClientesResponse>(`/clientes${qs}`);
}

export function getCliente(
  id: string,
  opts: { includePii?: boolean } = {},
): Promise<ClienteDetailResponse> {
  const qs = opts.includePii ? '?include=pii' : '';
  return apiClient.get<ClienteDetailResponse>(`/clientes/${id}${qs}`);
}

export interface ClienteWritePayload {
  nome: string;
  sobrenome?: string;
  cpf?: string;
  data_nascimento?: string;
  email?: string;
  telefone?: string;
  passaporte_numero?: string;
  passaporte_validade?: string;
  data_adesao: string;
  data_renovacao?: string;
  origem_indicacao?: string;
  status?: ClienteStatus;
  observacoes?: string;
}

export function createCliente(
  payload: ClienteWritePayload,
): Promise<{ cliente: ClienteSummary; passageiro_titular: PassageiroSummary }> {
  return apiClient.post('/clientes', payload);
}

export function updateCliente(
  id: string,
  payload: Partial<ClienteWritePayload>,
): Promise<{ cliente: ClienteSummary }> {
  return apiClient.patch(`/clientes/${id}`, payload);
}

export function archiveCliente(
  id: string,
): Promise<{ archived: true; passageiros_arrastados: number }> {
  return apiClient.delete(`/clientes/${id}`);
}

export function restoreCliente(id: string): Promise<{ cliente: ClienteSummary }> {
  return apiClient.post(`/clientes/${id}/restore`);
}

export function getHistorico(id: string): Promise<HistoricoResponse> {
  return apiClient.get<HistoricoResponse>(`/clientes/${id}/historico`);
}

/* --------- Passageiro endpoints --------- */

export interface PassageiroWritePayload {
  nome: string;
  sobrenome: string;
  cpf?: string;
  data_nascimento?: string;
  passaporte_numero?: string;
  passaporte_validade?: string;
  parentesco?: string;
  is_titular?: boolean;
}

export function listPassageiros(
  clienteId: string,
): Promise<{ items: PassageiroSummary[]; total: number }> {
  return apiClient.get(`/clientes/${clienteId}/passageiros`);
}

export function createPassageiro(
  clienteId: string,
  payload: PassageiroWritePayload,
): Promise<{ passageiro: PassageiroSummary }> {
  return apiClient.post(`/clientes/${clienteId}/passageiros`, payload);
}

export function updatePassageiro(
  passageiroId: string,
  payload: Partial<PassageiroWritePayload>,
): Promise<{ passageiro: PassageiroSummary }> {
  return apiClient.patch(`/passageiros/${passageiroId}`, payload);
}

export function deletePassageiro(passageiroId: string): Promise<{ passageiro_id: string }> {
  return apiClient.delete(`/passageiros/${passageiroId}`);
}
