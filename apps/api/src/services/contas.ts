/**
 * ContaPrograma service layer (Plan 03-02, D-08/D-09/D-17).
 *
 * Why this file is allow-listed by the ESLint rule
 * `@gestormilhas/no-prisma-raw-without-tenant-filter`:
 * ---------------------------------------------------
 * `v_saldo_conta` (criada em 03-01) é uma view sem coluna `tenant_id` —
 * agrega a partir de `movimentacao_milha`. O isolamento multi-tenant é feito
 * via INNER JOIN com `conta_programa cp WHERE cp.tenant_id = ${tenantId}`
 * dentro de `queryViewSaldosByContaIds`. Outras queries raw NÃO devem ser
 * adicionadas a este arquivo sem revisar o JOIN tenant-safe.
 *
 * Padrão idêntico a `services/clientes.ts`:
 *   - `prismaBase` para writes (audit row escrita pós-commit do .update/.create);
 *   - `ServiceError` para domínio (NOT_FOUND, CONTA_DUPLICATE, CONTA_HAS_MOVIMENTACOES);
 *   - `audit()` chamada APÓS sucesso da mutação (audit nunca rola back).
 */
import { Prisma, type ContaPrograma } from '@prisma/client';
import type {
  ContaListItem,
  SaldoConta,
  UpdateContaInput,
} from '@gestormilhas/shared';
import { prismaBase } from '../lib/prisma.js';
import { audit, AUDIT_ACTIONS } from '../lib/audit.js';
import { ServiceError } from '../lib/service-error.js';
import {
  serializeConta,
  serializeSaldo,
  type RawSaldoView,
} from '../lib/serialize-conta.js';

export interface CreateContaInputServer {
  cliente_id: string;
  programa: string;
  tipo_programa: 'aereo' | 'banco' | 'coalizao';
  numero_conta?: string | null;
  status?: 'ativa' | 'inativa';
}

/**
 * Helper compartilhado com plans 03-03/03-04 — query tenant-safe da view.
 *
 * ÚNICO ponto autorizado a fazer `$queryRaw` contra `v_saldo_conta`. O INNER
 * JOIN com `conta_programa cp` + filtro `cp.tenant_id = ${tenantId}::uuid`
 * é o ÚNICO mecanismo de isolamento desta query — a view não carrega tenant_id.
 *
 * Retorna `Map<contaId, SaldoConta>` com TODAS as ids de entrada, mesmo
 * que a view não tenha linha para a conta (zero movs → saldo vazio).
 */
export async function queryViewSaldosByContaIds(
  contaIds: string[],
  tenantId: string,
): Promise<Map<string, SaldoConta>> {
  if (contaIds.length === 0) return new Map();
  const rows = await prismaBase.$queryRaw<RawSaldoView[]>`
    SELECT v.conta_programa_id,
           v.saldo,
           v.custo_acumulado_entradas,
           v.milhas_acumuladas_entradas,
           v.data_ultima_movimentacao
      FROM v_saldo_conta v
      INNER JOIN conta_programa cp ON cp.id = v.conta_programa_id
     WHERE cp.tenant_id = ${tenantId}::uuid
       AND v.conta_programa_id = ANY(${contaIds}::uuid[])
  `;
  const byId = new Map<string, RawSaldoView>();
  for (const r of rows) byId.set(r.conta_programa_id, r);
  const map = new Map<string, SaldoConta>();
  for (const id of contaIds) {
    map.set(id, serializeSaldo(byId.get(id) ?? null));
  }
  return map;
}

export async function createConta(input: {
  data: CreateContaInputServer;
  tenantId: string;
  userId: string;
}): Promise<ContaPrograma> {
  const { data, tenantId, userId } = input;

  // Cliente existe + não arquivado?
  const cliente = await prismaBase.cliente.findFirst({
    where: { id: data.cliente_id, tenant_id: tenantId, deleted_at: null },
    select: { id: true },
  });
  if (!cliente) {
    throw new ServiceError('NOT_FOUND', 'Cliente não encontrado', 'cliente_id');
  }

  let conta: ContaPrograma;
  try {
    conta = await prismaBase.contaPrograma.create({
      data: {
        tenant_id: tenantId,
        cliente_id: data.cliente_id,
        programa: data.programa,
        tipo_programa: data.tipo_programa,
        numero_conta: data.numero_conta ?? null,
        status: data.status ?? 'ativa',
        created_by: userId,
        updated_by: userId,
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      // Partial unique `conta_tenant_programa_numero_unique_alive` violation.
      if (
        err.code === 'P2002' ||
        err.message?.includes('conta_tenant_programa_numero_unique_alive')
      ) {
        throw new ServiceError(
          'CONTA_DUPLICATE',
          'Já existe conta deste programa para este cliente',
          'programa',
        );
      }
    }
    throw err;
  }

  await audit({
    action: AUDIT_ACTIONS.CONTA_PROGRAMA_CREATED,
    tenant_id: tenantId,
    user_id: userId,
    entity_type: 'ContaPrograma',
    entity_id: conta.id,
    payload: {
      cliente_id: conta.cliente_id,
      programa: conta.programa,
      tipo_programa: conta.tipo_programa,
      has_numero_conta: Boolean(conta.numero_conta),
    },
  });

  return conta;
}

export async function listContasByCliente(input: {
  clienteId: string;
  tenantId: string;
}): Promise<ContaListItem[]> {
  const { clienteId, tenantId } = input;
  const rows = await prismaBase.contaPrograma.findMany({
    where: { tenant_id: tenantId, cliente_id: clienteId, deleted_at: null },
    orderBy: [{ tipo_programa: 'asc' }, { programa: 'asc' }],
  });
  if (rows.length === 0) return [];
  const saldos = await queryViewSaldosByContaIds(
    rows.map((r) => r.id),
    tenantId,
  );
  return rows.map((r) => serializeConta(r, saldos.get(r.id) ?? serializeSaldo(null)));
}

export async function getContaWithSaldo(input: {
  id: string;
  tenantId: string;
}): Promise<{ row: ContaPrograma; saldo: SaldoConta } | null> {
  const { id, tenantId } = input;
  const row = await prismaBase.contaPrograma.findFirst({
    where: { id, tenant_id: tenantId, deleted_at: null },
  });
  if (!row) return null;
  const saldos = await queryViewSaldosByContaIds([id], tenantId);
  return { row, saldo: saldos.get(id) ?? serializeSaldo(null) };
}

export async function updateConta(input: {
  id: string;
  data: UpdateContaInput;
  tenantId: string;
  userId: string;
}): Promise<ContaPrograma> {
  const { id, data, tenantId, userId } = input;

  const updates: Prisma.ContaProgramaUpdateInput = { updated_by: userId };
  if (data.programa !== undefined) updates.programa = data.programa;
  if (data.tipo_programa !== undefined) updates.tipo_programa = data.tipo_programa;
  if (data.numero_conta !== undefined) updates.numero_conta = data.numero_conta;
  if (data.status !== undefined) updates.status = data.status;

  let conta: ContaPrograma;
  try {
    conta = await prismaBase.contaPrograma.update({
      where: { id, tenant_id: tenantId, deleted_at: null },
      data: updates,
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2025') {
        throw new ServiceError('NOT_FOUND', 'Conta não encontrada', 'id');
      }
      if (
        err.code === 'P2002' ||
        err.message?.includes('conta_tenant_programa_numero_unique_alive')
      ) {
        throw new ServiceError(
          'CONTA_DUPLICATE',
          'Já existe conta deste programa para este cliente',
          'programa',
        );
      }
    }
    throw err;
  }

  const changedFields = Object.keys(updates).filter((k) => k !== 'updated_by');
  await audit({
    action: AUDIT_ACTIONS.CONTA_PROGRAMA_UPDATED,
    tenant_id: tenantId,
    user_id: userId,
    entity_type: 'ContaPrograma',
    entity_id: conta.id,
    payload: { changed_fields: changedFields },
  });

  return conta;
}

export async function archiveConta(input: {
  id: string;
  tenantId: string;
  userId: string;
}): Promise<ContaPrograma> {
  const { id, tenantId, userId } = input;
  const now = new Date();

  // Pre-flight: existe + não arquivada?
  const existing = await prismaBase.contaPrograma.findFirst({
    where: { id, tenant_id: tenantId, deleted_at: null },
    select: { id: true },
  });
  if (!existing) {
    throw new ServiceError('NOT_FOUND', 'Conta não encontrada', 'id');
  }

  // Bloqueio: movs ativas → CONTA_HAS_MOVIMENTACOES (preparação para 03-03).
  const movCount = await prismaBase.movimentacaoMilha.count({
    where: { conta_programa_id: id, tenant_id: tenantId, deleted_at: null },
  });
  if (movCount > 0) {
    throw new ServiceError(
      'CONTA_HAS_MOVIMENTACOES',
      'Conta tem movimentações ativas. Soft-delete bloqueado.',
      'id',
    );
  }

  const conta = await prismaBase.contaPrograma.update({
    where: { id, tenant_id: tenantId, deleted_at: null },
    data: { deleted_at: now, deleted_by: userId, updated_by: userId },
  });

  await audit({
    action: AUDIT_ACTIONS.CONTA_PROGRAMA_ARCHIVED,
    tenant_id: tenantId,
    user_id: userId,
    entity_type: 'ContaPrograma',
    entity_id: conta.id,
    payload: { archived_by: userId },
  });

  return conta;
}
