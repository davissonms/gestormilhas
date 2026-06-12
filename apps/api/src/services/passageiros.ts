/**
 * Passageiro service layer (Plan 02-03, D-05, D-07, PAX-02).
 *
 * Routes are responsible for:
 *  - loading the parent Cliente / target Passageiro from `prismaBase`
 *  - calling `tenantGuard` on the loaded entity (because tenantGuard wants the
 *    `reply` object — service stays HTTP-agnostic)
 *
 * Services are responsible for:
 *  - encrypting PII (cpf, data_nascimento, passaporte_numero)
 *  - hashing CPF for searchable encrypted columns
 *  - enforcing 1-titular-per-cliente rule at the service layer (clear error
 *    message) with the partial unique index (`passageiro_titular_unique`) as a
 *    backstop that surfaces as a P2002 we map to TITULAR_ALREADY_EXISTS
 *  - blocking direct delete of the titular while the parent Cliente is alive
 *  - writing audit rows on success
 *
 * UX note (D-07, Mi-6): titular swap is NOT automatic — promoting passageiro B
 * to titular fails if passageiro A is still titular. Front-end has to demote A
 * first via PATCH then promote B. Two explicit calls beat one accidental swap.
 */
import { Prisma, type Passageiro } from '@prisma/client';
import {
  normalizarCPF,
  type CreatePassageiroInput,
  type UpdatePassageiroInput,
} from '@gestormilhas/shared';
import { prismaBase } from '../lib/prisma.js';
import { encryptPII } from '../lib/encryption.js';
import { cpfHash } from '../lib/cpf-hash.js';
import { audit } from '../lib/audit.js';
import { ServiceError } from '../lib/service-error.js';

export async function createPassageiro(input: {
  clienteId: string;
  tenantId: string;
  userId: string;
  data: CreatePassageiroInput;
}): Promise<Passageiro> {
  const { clienteId, tenantId, userId, data } = input;

  // Confirm the parent cliente exists, belongs to the caller's tenant, and is
  // not archived. The route already ran tenantGuard, but defense in depth.
  const cliente = await prismaBase.cliente.findFirst({ where: { id: clienteId } });
  if (!cliente) {
    throw new ServiceError('NOT_FOUND', 'Cliente não encontrado', 'cliente_id');
  }
  if (cliente.tenant_id !== tenantId) {
    throw new ServiceError('TENANT_FORBIDDEN', 'Cross-tenant access denied', 'cliente_id');
  }
  if (cliente.deleted_at !== null) {
    throw new ServiceError(
      'CLIENTE_ARCHIVED',
      'Cliente arquivado — não é possível adicionar passageiros',
      'cliente_id',
    );
  }

  // Explicit titular uniqueness check — gives a clean error before Postgres.
  if (data.is_titular === true) {
    const existing = await prismaBase.passageiro.findFirst({
      where: { cliente_id: clienteId, is_titular: true, deleted_at: null },
    });
    if (existing) {
      throw new ServiceError(
        'TITULAR_ALREADY_EXISTS',
        'Já existe um passageiro titular para este cliente. Despromova-o antes de promover outro.',
        'is_titular',
      );
    }
  }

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

  let passageiro: Passageiro;
  try {
    passageiro = await prismaBase.passageiro.create({
      data: {
        tenant_id: tenantId,
        cliente_id: clienteId,
        nome: data.nome,
        sobrenome: data.sobrenome,
        cpf_enc,
        cpf_hash,
        data_nascimento_enc,
        passaporte_numero_enc,
        passaporte_validade: data.passaporte_validade ?? null,
        parentesco: data.parentesco ?? null,
        is_titular: data.is_titular ?? false,
        created_by: userId,
        updated_by: userId,
      },
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002' &&
      (err.message?.includes('passageiro_titular_unique') ?? false)
    ) {
      throw new ServiceError(
        'TITULAR_ALREADY_EXISTS',
        'Já existe um passageiro titular para este cliente',
        'is_titular',
      );
    }
    throw err;
  }

  await audit({
    action: 'passageiro_created',
    tenant_id: tenantId,
    user_id: userId,
    entity_type: 'Passageiro',
    entity_id: passageiro.id,
    payload: {
      cliente_id: clienteId,
      is_titular: passageiro.is_titular,
      cpf_hash_prefix: cpf_hash ? cpf_hash.toString('hex').slice(0, 8) : null,
      has_passaporte: Boolean(passaporte_numero_enc),
    },
  });

  return passageiro;
}

export async function updatePassageiro(input: {
  passageiroId: string;
  tenantId: string;
  userId: string;
  patch: UpdatePassageiroInput;
}): Promise<Passageiro> {
  const { passageiroId, tenantId, userId, patch } = input;

  const current = await prismaBase.passageiro.findFirst({
    where: { id: passageiroId },
  });
  if (!current) {
    throw new ServiceError('NOT_FOUND', 'Passageiro não encontrado', 'id');
  }
  if (current.tenant_id !== tenantId) {
    throw new ServiceError('TENANT_FORBIDDEN', 'Cross-tenant access denied', 'id');
  }
  if (current.deleted_at !== null) {
    throw new ServiceError('NOT_FOUND', 'Passageiro arquivado', 'id');
  }

  // Titular promotion guard: explicit check + clean error.
  // The partial unique index is the schema-level backstop.
  if (patch.is_titular === true && !current.is_titular) {
    const other = await prismaBase.passageiro.findFirst({
      where: {
        cliente_id: current.cliente_id,
        is_titular: true,
        deleted_at: null,
        NOT: { id: passageiroId },
      },
    });
    if (other) {
      throw new ServiceError(
        'TITULAR_ALREADY_EXISTS',
        'Já existe um passageiro titular ativo. Despromova-o antes de promover este.',
        'is_titular',
      );
    }
  }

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

  const updates: Record<string, unknown> = { updated_by: userId };
  if (patch.nome !== undefined) updates.nome = patch.nome;
  if (patch.sobrenome !== undefined) updates.sobrenome = patch.sobrenome;
  if (patch.parentesco !== undefined) updates.parentesco = patch.parentesco;
  if (patch.is_titular !== undefined) updates.is_titular = patch.is_titular;
  if (patch.passaporte_validade !== undefined)
    updates.passaporte_validade = patch.passaporte_validade;
  if (cpf_enc !== undefined) {
    updates.cpf_enc = cpf_enc;
    updates.cpf_hash = cpf_hash;
  }
  if (data_nascimento_enc !== undefined)
    updates.data_nascimento_enc = data_nascimento_enc;
  if (passaporte_numero_enc !== undefined)
    updates.passaporte_numero_enc = passaporte_numero_enc;

  let passageiro: Passageiro;
  try {
    passageiro = await prismaBase.passageiro.update({
      where: { id: passageiroId, tenant_id: tenantId, deleted_at: null },
      data: updates,
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
      throw new ServiceError('NOT_FOUND', 'Passageiro não encontrado', 'id');
    }
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002' &&
      (err.message?.includes('passageiro_titular_unique') ?? false)
    ) {
      throw new ServiceError(
        'TITULAR_ALREADY_EXISTS',
        'Já existe um passageiro titular para este cliente',
        'is_titular',
      );
    }
    throw err;
  }

  const changedFields = Object.keys(updates).filter((k) => k !== 'updated_by');
  await audit({
    action: 'passageiro_updated',
    tenant_id: tenantId,
    user_id: userId,
    entity_type: 'Passageiro',
    entity_id: passageiro.id,
    payload: {
      cliente_id: passageiro.cliente_id,
      changed_fields: changedFields,
      cpf_changed: cpf_enc !== undefined,
      is_titular_changed: patch.is_titular !== undefined,
    },
  });

  return passageiro;
}

export async function deletePassageiro(input: {
  passageiroId: string;
  tenantId: string;
  userId: string;
}): Promise<{ passageiro_id: string }> {
  const { passageiroId, tenantId, userId } = input;

  const current = await prismaBase.passageiro.findFirst({
    where: { id: passageiroId },
  });
  if (!current) {
    throw new ServiceError('NOT_FOUND', 'Passageiro não encontrado', 'id');
  }
  if (current.tenant_id !== tenantId) {
    throw new ServiceError('TENANT_FORBIDDEN', 'Cross-tenant access denied', 'id');
  }
  if (current.deleted_at !== null) {
    throw new ServiceError('NOT_FOUND', 'Passageiro já arquivado', 'id');
  }

  // T-02-17: titular must not be deleted directly while the parent Cliente is
  // alive — its disappearance breaks future emissions. Titular leaves only via
  // archiveCliente cascade.
  if (current.is_titular) {
    const cliente = await prismaBase.cliente.findFirst({
      where: { id: current.cliente_id },
    });
    if (cliente && cliente.deleted_at === null) {
      throw new ServiceError(
        'PASSAGEIRO_TITULAR_PROTECTED',
        'Passageiro titular não pode ser arquivado diretamente enquanto o cliente está ativo. Arquive o cliente ou despromova este titular antes.',
        'id',
      );
    }
  }

  const now = new Date();
  await prismaBase.passageiro.update({
    where: { id: passageiroId, tenant_id: tenantId },
    data: { deleted_at: now, deleted_by: userId, updated_by: userId },
  });

  await audit({
    action: 'passageiro_deleted',
    tenant_id: tenantId,
    user_id: userId,
    entity_type: 'Passageiro',
    entity_id: passageiroId,
    payload: {
      cliente_id: current.cliente_id,
      was_titular: current.is_titular,
    },
  });

  return { passageiro_id: passageiroId };
}
