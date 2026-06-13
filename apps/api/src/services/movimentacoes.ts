/**
 * MovimentacaoMilha service layer (Plan 03-03, D-04/D-12..D-17).
 *
 * 3 entry points:
 *   - lancarMovimentacao     — POST manual (3 tipos brancos-listados)
 *   - softDeleteMovimentacao — DELETE com motivo obrigatório
 *   - listarExtrato          — GET paginado + filtros + meta saldo/CPM
 *
 * Regras inegociáveis:
 *   - Sinal é DERIVADO do tipo no service (NUNCA aceito do client).
 *   - POST manual só aceita TIPOS_MANUAIS (defesa em profundidade — Zod já barra).
 *   - Saldo + CPM médio do meta SEMPRE vêm de `v_saldo_conta` via
 *     `queryViewSaldosByContaIds` (services/contas.ts) — único ponto autorizado.
 *   - Soft-delete grava `motivo_exclusao` + `deleted_at` + audit com motivo.
 *
 * NÃO usa `$queryRaw` — não precisa estar na allowlist ESLint.
 */
import { Prisma, type MovimentacaoMilha } from '@prisma/client';
import type {
  CreateMovimentacaoInput,
  ExtratoQuery,
  ExtratoResponse,
  TipoMovimentacaoAll,
} from '@gestormilhas/shared';
import { prismaBase } from '../lib/prisma.js';
import { audit, AUDIT_ACTIONS } from '../lib/audit.js';
import { ServiceError } from '../lib/service-error.js';
import { serializeMovimentacao } from './../lib/serialize-movimentacao.js';
import { queryViewSaldosByContaIds } from './contas.js';

/** Tipos manuais (Phase 3 D-04). Exportado para tests + defesa em profundidade. */
export const TIPOS_MANUAIS = [
  'entrada_compra',
  'ajuste_positivo',
  'ajuste_negativo',
] as const;

const TIPOS_MANUAIS_SET = new Set<string>(TIPOS_MANUAIS);

/** Sinal por tipo — fonte da verdade no backend (D-04). */
const SINAL_BY_TIPO: Record<TipoMovimentacaoAll, 1 | -1> = {
  entrada_transferencia: 1,
  entrada_compra: 1,
  entrada_compra_carrinho: 1,
  entrada_clube: 1,
  entrada_bonus: 1,
  saida_emissao: -1,
  saida_transferencia: -1,
  saida_expiracao: -1,
  ajuste_positivo: 1,
  ajuste_negativo: -1,
};

export async function lancarMovimentacao(input: {
  contaId: string;
  data: CreateMovimentacaoInput;
  tenantId: string;
  userId: string;
}): Promise<MovimentacaoMilha> {
  const { contaId, data, tenantId, userId } = input;

  // 1) Defesa em profundidade — Zod já restringe, mas service não confia.
  if (!TIPOS_MANUAIS_SET.has(data.tipo)) {
    throw new ServiceError(
      'INVALID_TIPO',
      `Tipo "${data.tipo}" não disponível para lançamento manual`,
      'tipo',
    );
  }

  // 2) Conta existe + mesmo tenant + não arquivada?
  const conta = await prismaBase.contaPrograma.findFirst({
    where: { id: contaId, tenant_id: tenantId, deleted_at: null },
    select: { id: true, status: true },
  });
  if (!conta) {
    throw new ServiceError('NOT_FOUND', 'Conta não encontrada', 'id');
  }
  if (conta.status === 'inativa') {
    throw new ServiceError(
      'CONTA_INATIVA',
      'Conta inativa não aceita lançamentos',
      'status',
    );
  }

  // 3) Sinal derivado do tipo (NUNCA do body).
  const sinal = SINAL_BY_TIPO[data.tipo];

  const mov = await prismaBase.movimentacaoMilha.create({
    data: {
      tenant_id: tenantId,
      conta_programa_id: contaId,
      data_movimento: data.data_movimento,
      tipo: data.tipo,
      quantidade: BigInt(data.quantidade),
      sinal,
      custo_total_brl: new Prisma.Decimal(data.custo_total_brl ?? 0),
      descricao: data.descricao?.trim() || null,
      created_by: userId,
      updated_by: userId,
    },
  });

  await audit({
    action: AUDIT_ACTIONS.MOVIMENTACAO_CREATED,
    tenant_id: tenantId,
    user_id: userId,
    entity_type: 'MovimentacaoMilha',
    entity_id: mov.id,
    payload: {
      conta_programa_id: contaId,
      tipo: mov.tipo,
      quantidade: mov.quantidade.toString(),
      sinal: mov.sinal,
      custo_total_brl: mov.custo_total_brl.toString(),
    },
  });

  return mov;
}

export async function softDeleteMovimentacao(input: {
  movId: string;
  motivo: string;
  tenantId: string;
  userId: string;
}): Promise<MovimentacaoMilha> {
  const { movId, motivo, tenantId, userId } = input;

  const existing = await prismaBase.movimentacaoMilha.findFirst({
    where: { id: movId, tenant_id: tenantId, deleted_at: null },
  });
  if (!existing) {
    throw new ServiceError('NOT_FOUND', 'Movimentação não encontrada', 'id');
  }

  const updated = await prismaBase.movimentacaoMilha.update({
    where: { id: movId },
    data: {
      deleted_at: new Date(),
      deleted_by: userId,
      motivo_exclusao: motivo,
      updated_by: userId,
    },
  });

  await audit({
    action: AUDIT_ACTIONS.MOVIMENTACAO_ARCHIVED,
    tenant_id: tenantId,
    user_id: userId,
    entity_type: 'MovimentacaoMilha',
    entity_id: updated.id,
    payload: {
      motivo,
      conta_programa_id: existing.conta_programa_id,
      quantidade_original: existing.quantidade.toString(),
      sinal_original: existing.sinal,
      tipo_original: existing.tipo,
    },
  });

  return updated;
}

export async function listarExtrato(input: {
  contaId: string;
  query: ExtratoQuery;
  tenantId: string;
}): Promise<ExtratoResponse> {
  const { contaId, query, tenantId } = input;

  // Conta existe?
  const conta = await prismaBase.contaPrograma.findFirst({
    where: { id: contaId, tenant_id: tenantId, deleted_at: null },
    select: { id: true },
  });
  if (!conta) {
    throw new ServiceError('NOT_FOUND', 'Conta não encontrada', 'id');
  }

  const where: Prisma.MovimentacaoMilhaWhereInput = {
    conta_programa_id: contaId,
    tenant_id: tenantId,
    deleted_at: null,
  };
  if (query.tipo) where.tipo = query.tipo;
  if (query.from || query.to) {
    const dateRange: { gte?: Date; lte?: Date } = {};
    if (query.from) dateRange.gte = query.from;
    if (query.to) dateRange.lte = query.to;
    where.data_movimento = dateRange;
  }

  const [total, rows, saldoMap] = await Promise.all([
    prismaBase.movimentacaoMilha.count({ where }),
    prismaBase.movimentacaoMilha.findMany({
      where,
      orderBy: [{ data_movimento: 'desc' }, { created_at: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    queryViewSaldosByContaIds([contaId], tenantId),
  ]);

  const saldo = saldoMap.get(contaId);
  return {
    items: rows.map(serializeMovimentacao),
    meta: {
      total,
      page: query.page,
      pageSize: query.pageSize,
      saldo: saldo?.saldo ?? 0,
      cpm_medio_brl: saldo?.cpm_medio_brl ?? 0,
      custo_acumulado_entradas_brl: saldo?.custo_acumulado_entradas_brl ?? 0,
      milhas_acumuladas_entradas: saldo?.milhas_acumuladas_entradas ?? 0,
    },
  };
}
