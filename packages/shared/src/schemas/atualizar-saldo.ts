/**
 * Schemas para conferência mensal manual de saldo (Plan 03-04, PROG-03/04).
 *
 * POST /api/v1/contas/:id/atualizar-saldo
 *   body = atualizarSaldoSchema
 *   200 → AtualizarSaldoResultIgual (saldo bateu)
 *   400 SALDO_DIVERGENTE (envelope.data populado com diff) — gestor DEVE
 *       lançar ajuste explícito via POST /movimentacoes (03-03) para reconciliar.
 *
 * `saldo_informado` chega como number inteiro (JSON não suporta BigInt). O
 * service converte para BigInt antes de comparar com o saldo derivado da
 * view (que retorna BigInt do Postgres).
 */
import { z } from 'zod';

export const atualizarSaldoSchema = z.object({
  saldo_informado: z
    .number({ required_error: 'saldo_informado obrigatório' })
    .int('saldo_informado deve ser inteiro')
    .nonnegative('saldo_informado não pode ser negativo')
    .max(Number.MAX_SAFE_INTEGER),
  data: z.coerce.date({
    required_error: 'data obrigatória',
    invalid_type_error: 'data inválida',
  }),
});

export type AtualizarSaldoInput = z.infer<typeof atualizarSaldoSchema>;

export interface AtualizarSaldoResultIgual {
  status: 'igual';
  saldo_calculado: number;
  saldo_informado: number;
  saldo_atualizado_em: string; // ISO date (YYYY-MM-DD)
  proximo_lembrete_saldo: string; // ISO date
}

export interface AtualizarSaldoDivergenteData {
  saldo_calculado: number;
  saldo_informado: number;
  diferenca: number;
  sugestao_ajuste: {
    tipo: 'ajuste_positivo' | 'ajuste_negativo';
    quantidade: number;
  };
}
