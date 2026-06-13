/**
 * Movimentação types (Phase 3, Plan 03-03).
 *
 * `cpm_brl` (linha) vem da coluna GENERATED do Postgres: (custo/quantidade)*1000.
 * `saldo` e `cpm_medio_brl` no meta do extrato vêm de `v_saldo_conta` (D-14).
 */
import type { TipoMovimentacaoAll } from '../schemas/movimentacoes.js';

export interface Movimentacao {
  id: string;
  tenant_id: string;
  conta_programa_id: string;
  data_movimento: string;          // ISO date YYYY-MM-DD
  tipo: TipoMovimentacaoAll;
  /** BIGINT — serializado como number (qty operacional ≪ MAX_SAFE_INTEGER) */
  quantidade: number;
  sinal: 1 | -1;
  custo_total_brl: number;
  /** Coluna GENERATED (Decimal(10,4)); null se quantidade=0 */
  cpm_brl: number | null;
  descricao: string | null;
  referencia_tipo: string | null;
  referencia_id: string | null;
  motivo_exclusao: string | null;
  created_at: string;              // ISO 8601
  updated_at: string;              // ISO 8601
  deleted_at: string | null;
}

export interface ExtratoMeta {
  total: number;
  page: number;
  pageSize: number;
  /** Saldo CORRENTE da conta (não do filtro) — vem de v_saldo_conta */
  saldo: number;
  /** CPM médio CORRENTE da conta (BRL por 1000 milhas) */
  cpm_medio_brl: number;
  /** SUM(custo entradas) acumulado */
  custo_acumulado_entradas_brl: number;
  /** SUM(quantidade entradas) acumulado */
  milhas_acumuladas_entradas: number;
}

export interface ExtratoResponse {
  items: Movimentacao[];
  meta: ExtratoMeta;
}
