/**
 * Cliente service layer (Plan 02-02, D-02..D-10, D-28).
 *
 * Why `prismaBase.$transaction` (not the tenant-extended client):
 * --------------------------------------------------------------
 * The $extends-based tenant filter is great for ad-hoc reads/writes from
 * route handlers running inside `withTenantContext`. Inside `$transaction`
 * we pass `tenant_id` explicitly to every operation — that is more readable
 * for multi-statement flows (create cliente + create titular, archive
 * cliente + updateMany passageiros, restore + restore) and avoids subtle
 * surprises from the ALS context flowing into the tx callback.
 *
 * Audit rows are written AFTER the transaction commits (Phase 1 contract:
 * audit() never throws — but to be safe we never let an audit failure roll
 * back a real domain mutation).
 */
import { Prisma, type Cliente, type Passageiro } from '@prisma/client';
import {
  normalizarCPF,
  type CreateClienteInput,
  type UpdateClienteInput,
} from '@gestormilhas/shared';
import { prismaBase } from '../lib/prisma.js';
import { encryptPII } from '../lib/encryption.js';
import { cpfHash } from '../lib/cpf-hash.js';
import { audit } from '../lib/audit.js';
import { ServiceError } from '../lib/service-error.js';

/** Acceptable window (ms) for treating a passageiro's deleted_at as
 *  "cascade-archived together with the cliente". */
const CASCADE_WINDOW_MS = 2000;

export interface CreateClienteResult {
  cliente: Cliente;
  titular: Passageiro;
}

export async function createClienteWithTitular(input: {
  data: CreateClienteInput;
  userId: string;
  tenantId: string;
}): Promise<CreateClienteResult> {
  const { data, userId, tenantId } = input;

  // Encrypt PII in parallel BEFORE opening the transaction.
  const normCpf = data.cpf ? normalizarCPF(data.cpf) : null;
  const [cpf_enc, data_nascimento_enc, passaporte_numero_enc] = await Promise.all([
    normCpf ? encryptPII(normCpf) : Promise.resolve(null),
    data.data_nascimento
      ? encryptPII(data.data_nascimento.toISOString())
      : Promise.resolve(null),
    data.passaporte_numero
      ? encryptPII(data.passaporte_numero)
      : Promise.resolve(null),
  ]);
  const cpf_hash = normCpf ? cpfHash(normCpf) : null;

  let cliente: Cliente;
  let titular: Passageiro;
  try {
    const result = await prismaBase.$transaction(async (tx) => {
      const created = await tx.cliente.create({
        data: {
          tenant_id: tenantId,
          nome: data.nome,
          sobrenome: data.sobrenome ?? null,
          email: data.email ?? null,
          telefone: data.telefone ?? null,
          passaporte_validade: data.passaporte_validade ?? null,
          data_adesao: data.data_adesao,
          data_renovacao: data.data_renovacao ?? null,
          origem_indicacao: data.origem_indicacao ?? null,
          status: data.status ?? 'ativo',
          observacoes: data.observacoes ?? null,
          cpf_enc,
          cpf_hash,
          data_nascimento_enc,
          passaporte_numero_enc,
          created_by: userId,
          updated_by: userId,
        },
      });
      const titularRow = await tx.passageiro.create({
        data: {
          tenant_id: tenantId,
          cliente_id: created.id,
          nome: data.nome,
          sobrenome: data.sobrenome ?? null,
          cpf_enc,
          cpf_hash,
          data_nascimento_enc,
          passaporte_numero_enc,
          passaporte_validade: data.passaporte_validade ?? null,
          parentesco: 'titular',
          is_titular: true,
          created_by: userId,
          updated_by: userId,
        },
      });
      return { cliente: created, titular: titularRow };
    });
    cliente = result.cliente;
    titular = result.titular;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new ServiceError(
        'CPF_DUPLICATE',
        'CPF já cadastrado neste tenant',
        'cpf',
      );
    }
    // Raw partial-unique violations surface as P2010 with the constraint name.
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      (err.message?.includes('cliente_tenant_cpf_unique_alive') ?? false)
    ) {
      throw new ServiceError(
        'CPF_DUPLICATE',
        'CPF já cadastrado neste tenant',
        'cpf',
      );
    }
    throw err;
  }

  await audit({
    action: 'client_created',
    tenant_id: tenantId,
    user_id: userId,
    entity_type: 'Cliente',
    entity_id: cliente.id,
    payload: {
      cpf_hash_prefix: cpf_hash ? cpf_hash.toString('hex').slice(0, 8) : null,
      has_email: Boolean(data.email),
      titular_passageiro_id: titular.id,
    },
  });

  return { cliente, titular };
}

export async function updateCliente(input: {
  clienteId: string;
  patch: UpdateClienteInput;
  userId: string;
  tenantId: string;
}): Promise<Cliente> {
  const { clienteId, patch, userId, tenantId } = input;

  // Encrypt only the PII fields that changed.
  const normCpf =
    patch.cpf !== undefined && patch.cpf !== null ? normalizarCPF(patch.cpf) : null;
  const [cpf_enc, data_nascimento_enc, passaporte_numero_enc] = await Promise.all([
    normCpf ? encryptPII(normCpf) : Promise.resolve(undefined),
    patch.data_nascimento
      ? encryptPII(patch.data_nascimento.toISOString())
      : Promise.resolve(undefined),
    patch.passaporte_numero
      ? encryptPII(patch.passaporte_numero)
      : Promise.resolve(undefined),
  ]);
  const cpf_hash = normCpf ? cpfHash(normCpf) : undefined;

  const updates: any = { updated_by: userId };
  if (patch.nome !== undefined) updates.nome = patch.nome;
  if (patch.sobrenome !== undefined) updates.sobrenome = patch.sobrenome;
  if (patch.email !== undefined) updates.email = patch.email;
  if (patch.telefone !== undefined) updates.telefone = patch.telefone;
  if (patch.passaporte_validade !== undefined)
    updates.passaporte_validade = patch.passaporte_validade;
  if (patch.data_adesao !== undefined) updates.data_adesao = patch.data_adesao;
  if (patch.data_renovacao !== undefined) updates.data_renovacao = patch.data_renovacao;
  if (patch.origem_indicacao !== undefined)
    updates.origem_indicacao = patch.origem_indicacao;
  if (patch.status !== undefined) updates.status = patch.status;
  if (patch.observacoes !== undefined) updates.observacoes = patch.observacoes;
  if (cpf_enc !== undefined) {
    updates.cpf_enc = cpf_enc;
    updates.cpf_hash = cpf_hash;
  }
  if (data_nascimento_enc !== undefined)
    updates.data_nascimento_enc = data_nascimento_enc;
  if (passaporte_numero_enc !== undefined)
    updates.passaporte_numero_enc = passaporte_numero_enc;

  let cliente: Cliente;
  try {
    cliente = await prismaBase.cliente.update({
      where: { id: clienteId, tenant_id: tenantId, deleted_at: null },
      data: updates,
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
      throw new ServiceError('NOT_FOUND', 'Cliente não encontrado', 'id');
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new ServiceError(
        'CPF_DUPLICATE',
        'CPF já cadastrado neste tenant',
        'cpf',
      );
    }
    throw err;
  }

  // Audit diff: only the non-PII keys actually mutated, plus a flag if PII changed.
  const changedFields: string[] = Object.keys(updates).filter(
    (k) => !['updated_by'].includes(k),
  );
  await audit({
    action: 'client_updated',
    tenant_id: tenantId,
    user_id: userId,
    entity_type: 'Cliente',
    entity_id: cliente.id,
    payload: {
      changed_fields: changedFields,
      cpf_changed: cpf_enc !== undefined,
    },
  });

  return cliente;
}

export async function archiveCliente(input: {
  clienteId: string;
  userId: string;
  tenantId: string;
}): Promise<{ cliente_id: string; passageiros_arrastados: number }> {
  const { clienteId, userId, tenantId } = input;
  const now = new Date();

  let passageirosArrastados = 0;
  try {
    await prismaBase.$transaction(async (tx) => {
      await tx.cliente.update({
        where: { id: clienteId, tenant_id: tenantId, deleted_at: null },
        data: { deleted_at: now, deleted_by: userId, updated_by: userId },
      });
      const res = await tx.passageiro.updateMany({
        where: { cliente_id: clienteId, tenant_id: tenantId, deleted_at: null },
        data: { deleted_at: now, deleted_by: userId, updated_by: userId },
      });
      passageirosArrastados = res.count;
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
      throw new ServiceError('NOT_FOUND', 'Cliente não encontrado', 'id');
    }
    throw err;
  }

  await audit({
    action: 'client_archived',
    tenant_id: tenantId,
    user_id: userId,
    entity_type: 'Cliente',
    entity_id: clienteId,
    payload: { deleted_by: userId, passageiros_arrastados: passageirosArrastados },
  });

  return { cliente_id: clienteId, passageiros_arrastados: passageirosArrastados };
}

export async function restoreCliente(input: {
  clienteId: string;
  userId: string;
  tenantId: string;
}): Promise<{ cliente_id: string; passageiros_restaurados: number }> {
  const { clienteId, userId, tenantId } = input;

  const current = await prismaBase.cliente.findFirst({
    where: { id: clienteId, tenant_id: tenantId },
  });
  if (!current) throw new ServiceError('NOT_FOUND', 'Cliente não encontrado', 'id');
  if (current.deleted_at === null) {
    throw new ServiceError('NOT_ARCHIVED', 'Cliente não está arquivado', 'id');
  }
  const referenceDeletedAt = current.deleted_at;
  const windowStart = new Date(referenceDeletedAt.getTime() - CASCADE_WINDOW_MS);
  const windowEnd = new Date(referenceDeletedAt.getTime() + CASCADE_WINDOW_MS);

  let passageirosRestaurados = 0;
  await prismaBase.$transaction(async (tx) => {
    await tx.cliente.update({
      where: { id: clienteId, tenant_id: tenantId },
      data: { deleted_at: null, deleted_by: null, updated_by: userId },
    });
    const res = await tx.passageiro.updateMany({
      where: {
        cliente_id: clienteId,
        tenant_id: tenantId,
        deleted_at: { gte: windowStart, lte: windowEnd },
      },
      data: { deleted_at: null, deleted_by: null, updated_by: userId },
    });
    passageirosRestaurados = res.count;
  });

  await audit({
    action: 'client_restored',
    tenant_id: tenantId,
    user_id: userId,
    entity_type: 'Cliente',
    entity_id: clienteId,
    payload: { restored_by: userId, passageiros_restaurados: passageirosRestaurados },
  });

  return { cliente_id: clienteId, passageiros_restaurados: passageirosRestaurados };
}
