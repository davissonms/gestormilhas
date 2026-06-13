/**
 * MovimentacaoMilha serializer (Plan 03-03).
 *
 * Prisma row → Movimentacao JSON. BigInt/Decimal/Date convertidos para
 * primitives JSON-safe. `cpm_brl` é null quando quantidade=0 (defensiva —
 * Zod barra antes; mas a coluna GENERATED do Postgres usa NULLIF).
 */
import type { MovimentacaoMilha } from '@prisma/client';
import type { Movimentacao, TipoMovimentacaoAll } from '@gestormilhas/shared';

export function serializeMovimentacao(row: MovimentacaoMilha): Movimentacao {
  return {
    id: row.id,
    tenant_id: row.tenant_id,
    conta_programa_id: row.conta_programa_id,
    data_movimento: row.data_movimento.toISOString().slice(0, 10),
    tipo: row.tipo as TipoMovimentacaoAll,
    quantidade: Number(row.quantidade),
    sinal: (row.sinal === 1 ? 1 : -1) as 1 | -1,
    custo_total_brl: Number(row.custo_total_brl.toString()),
    cpm_brl: row.cpm_brl ? Number(row.cpm_brl.toString()) : null,
    descricao: row.descricao,
    referencia_tipo: row.referencia_tipo,
    referencia_id: row.referencia_id,
    motivo_exclusao: row.motivo_exclusao,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
    deleted_at: row.deleted_at ? row.deleted_at.toISOString() : null,
  };
}
