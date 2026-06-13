/**
 * Conta + saldo derivado (Phase 3, Plan 03-02).
 *
 * `saldo` SEMPRE vem da view `v_saldo_conta` — não há coluna persistida.
 * `cpm_medio_brl` é (custo_acumulado_entradas / milhas_acumuladas_entradas) * 1000.
 */

export interface SaldoConta {
  /** SUM(quantidade * sinal) das movimentações vivas */
  saldo: number;
  /** (custo_entradas / milhas_entradas) * 1000; 0 se sem entradas. BRL por 1000 milhas. */
  cpm_medio_brl: number;
  /** SUM(custo_total_brl) apenas das entradas vivas */
  custo_acumulado_entradas_brl: number;
  /** SUM(quantidade) apenas das entradas vivas */
  milhas_acumuladas_entradas: number;
  /** ISO date (YYYY-MM-DD) da data_movimento mais recente; null se sem movs */
  data_ultima_movimentacao: string | null;
}

export interface ContaBase {
  id: string;
  tenant_id: string;
  cliente_id: string;
  programa: string;
  tipo_programa: 'aereo' | 'banco' | 'coalizao';
  numero_conta: string | null;
  status: 'ativa' | 'inativa';
  saldo_atualizado_em: string | null;
  proximo_lembrete_saldo: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ContaListItem extends ContaBase {
  saldo: SaldoConta;
}

export interface ContaDetail extends ContaBase {
  saldo: SaldoConta;
  /** true se `saldo_atualizado_em IS NULL` ou `proximo_lembrete_saldo <= hoje` */
  precisa_conferir: boolean;
}
