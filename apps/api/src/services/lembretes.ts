/**
 * Lembretes service layer (Plan 03-04, D-11).
 *
 * Phase 3 popula a tabela `lembretes` mas NÃO dispara nada — job vive na
 * Fase 5/6. Apenas dois entry points expostos:
 *   - upsertLembreteSaldoMensal — chamado pelo atualizar-saldo após confirmação
 *     "igual"; garante idempotência (1 row viva por entidade+tipo).
 *   - listLembretes              — GET /api/v1/lembretes
 *
 * Idempotência (T-03-11): findFirst por (tenant_id, tipo='saldo_mensal',
 * entidade_tipo='conta_programa', entidade_id, status in pendente|disparado,
 * deleted_at=null) + update OR create. Sem unique constraint no banco porque
 * `lembretes.tipo` é polimórfico (saldo_mensal, renovacao_clube, etc. terão
 * semânticas diferentes em fases futuras).
 *
 * Usa `prismaBase` (bypassa $extends) por dois motivos:
 *   1. atualizar-saldo já está dentro de um $transaction passado como `tx`;
 *      o upsert é executado lá dentro, não aqui — esta função só é chamada
 *      diretamente em tests ou (futuro) por outros services.
 *   2. listLembretes é puro read; ainda filtra `tenant_id` explicitamente
 *      para defesa em profundidade (apesar do $extends já fazer isso para
 *      o cliente `prisma`).
 */
import { Prisma, type Lembrete } from '@prisma/client';
import type {
  LembreteItem,
  LembreteStatus,
  ListLembretesResponse,
} from '@gestormilhas/shared';
import { prismaBase } from '../lib/prisma.js';

export interface UpsertLembreteSaldoInput {
  contaId: string;
  clienteId: string;
  tenantId: string;
  userId: string;
  dispararEm: Date;
  mensagem?: string;
}

/**
 * Upsert idempotente do lembrete saldo_mensal. Aceita um `tx` opcional para
 * participar de uma transação maior (caso do atualizar-saldo).
 */
export async function upsertLembreteSaldoMensal(
  input: UpsertLembreteSaldoInput,
  tx: Prisma.TransactionClient | typeof prismaBase = prismaBase,
): Promise<Lembrete> {
  const existing = await tx.lembrete.findFirst({
    where: {
      tenant_id: input.tenantId,
      tipo: 'saldo_mensal',
      entidade_tipo: 'conta_programa',
      entidade_id: input.contaId,
      deleted_at: null,
      status: { in: ['pendente', 'disparado'] },
    },
  });
  if (existing) {
    return tx.lembrete.update({
      where: { id: existing.id },
      data: {
        disparar_em: input.dispararEm,
        status: 'pendente',
        mensagem: input.mensagem ?? existing.mensagem,
        updated_by: input.userId,
      },
    });
  }
  return tx.lembrete.create({
    data: {
      tenant_id: input.tenantId,
      tipo: 'saldo_mensal',
      entidade_tipo: 'conta_programa',
      entidade_id: input.contaId,
      cliente_id: input.clienteId,
      disparar_em: input.dispararEm,
      canal: 'painel',
      status: 'pendente',
      mensagem: input.mensagem ?? 'Confirmar saldo do programa',
      created_by: input.userId,
      updated_by: input.userId,
    },
  });
}

function serializeLembrete(row: Lembrete): LembreteItem {
  return {
    id: row.id,
    tipo: row.tipo,
    entidade_tipo: row.entidade_tipo,
    entidade_id: row.entidade_id,
    cliente_id: row.cliente_id,
    disparar_em: row.disparar_em.toISOString(),
    canal: row.canal,
    status: row.status,
    mensagem: row.mensagem,
    created_at: row.created_at.toISOString(),
  };
}

export async function listLembretes(input: {
  tenantId: string;
  status?: LembreteStatus;
  page: number;
  pageSize: number;
}): Promise<ListLembretesResponse> {
  const where: Prisma.LembreteWhereInput = {
    tenant_id: input.tenantId,
    deleted_at: null,
  };
  if (input.status) where.status = input.status;

  const [total, rows] = await Promise.all([
    prismaBase.lembrete.count({ where }),
    prismaBase.lembrete.findMany({
      where,
      orderBy: [{ disparar_em: 'asc' }],
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
    }),
  ]);

  return {
    total,
    page: input.page,
    pageSize: input.pageSize,
    items: rows.map(serializeLembrete),
  };
}
