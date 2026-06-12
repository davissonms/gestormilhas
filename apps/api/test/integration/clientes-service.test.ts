/**
 * Service-layer integration tests for clientes (Plan 02-02 Task 2).
 *
 * Talks directly to the service module — no HTTP — to prove transactional
 * semantics: titular auto-create, soft-delete cascade, restore window,
 * CPF_DUPLICATE mapping, cross-tenant CPF coexistence, idade NOT persisted.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { prismaBase } from '../../src/lib/prisma.js';
import { resetDb } from '../helpers/test-db.js';
import { createTestTenant, createTestUser, createTestCliente } from '../helpers/factories.js';
import {
  createClienteWithTitular,
  archiveCliente,
  restoreCliente,
  updateCliente,
} from '../../src/services/clientes.js';
import { ServiceError } from '../../src/lib/service-error.js';

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await prismaBase.$disconnect();
});

const VALID_CPF_A = '52998224725';
const VALID_CPF_B = '39053344705';

describe('createClienteWithTitular', () => {
  it('creates cliente + 1 titular passageiro mirroring fields', async () => {
    const t = await createTestTenant();
    const u = await createTestUser({ tenant_id: t.id });

    const { cliente, titular } = await createClienteWithTitular({
      data: {
        nome: 'Ana',
        sobrenome: 'Souza',
        cpf: VALID_CPF_A,
        data_adesao: new Date('2026-01-01'),
        email: 'ana@example.com',
      },
      userId: u.id,
      tenantId: t.id,
    });

    expect(cliente.id).toBeDefined();
    expect(cliente.nome).toBe('Ana');
    expect(cliente.cpf_hash).not.toBeNull();
    expect(titular.is_titular).toBe(true);
    expect(titular.parentesco).toBe('titular');
    expect(titular.nome).toBe('Ana');
    expect(titular.sobrenome).toBe('Souza');
    expect(titular.cpf_hash?.toString('hex')).toBe(cliente.cpf_hash?.toString('hex'));

    // idade never persisted
    expect(Object.keys(cliente)).not.toContain('idade');

    // exactly 1 passageiro
    const all = await prismaBase.passageiro.findMany({ where: { cliente_id: cliente.id } });
    expect(all.length).toBe(1);
  });

  it('CPF_DUPLICATE on second insert in the same tenant', async () => {
    const t = await createTestTenant();
    const u = await createTestUser({ tenant_id: t.id });

    await createClienteWithTitular({
      data: { nome: 'A', cpf: VALID_CPF_A, data_adesao: new Date('2026-01-01') },
      userId: u.id,
      tenantId: t.id,
    });
    await expect(
      createClienteWithTitular({
        data: { nome: 'B', cpf: VALID_CPF_A, data_adesao: new Date('2026-01-01') },
        userId: u.id,
        tenantId: t.id,
      }),
    ).rejects.toMatchObject({ code: 'CPF_DUPLICATE' });
  });

  it('same CPF in different tenants coexists', async () => {
    const tA = await createTestTenant();
    const tB = await createTestTenant();
    const uA = await createTestUser({ tenant_id: tA.id });
    const uB = await createTestUser({ tenant_id: tB.id });

    await createClienteWithTitular({
      data: { nome: 'A', cpf: VALID_CPF_A, data_adesao: new Date('2026-01-01') },
      userId: uA.id,
      tenantId: tA.id,
    });
    const { cliente } = await createClienteWithTitular({
      data: { nome: 'B', cpf: VALID_CPF_A, data_adesao: new Date('2026-01-01') },
      userId: uB.id,
      tenantId: tB.id,
    });
    expect(cliente.tenant_id).toBe(tB.id);
  });

  it('writes audit row client_created', async () => {
    const t = await createTestTenant();
    const u = await createTestUser({ tenant_id: t.id });
    const { cliente } = await createClienteWithTitular({
      data: { nome: 'Ana', data_adesao: new Date('2026-01-01') },
      userId: u.id,
      tenantId: t.id,
    });
    const log = await prismaBase.auditLog.findFirst({
      where: { action: 'client_created', entity_id: cliente.id },
    });
    expect(log).not.toBeNull();
    expect(log!.entity_type).toBe('Cliente');
    expect(log!.tenant_id).toBe(t.id);
  });
});

describe('archiveCliente + restoreCliente cascade', () => {
  it('archives cliente and all its passageiros, then restores both', async () => {
    const t = await createTestTenant();
    const u = await createTestUser({ tenant_id: t.id });
    const { cliente } = await createClienteWithTitular({
      data: { nome: 'X', cpf: VALID_CPF_A, data_adesao: new Date('2026-01-01') },
      userId: u.id,
      tenantId: t.id,
    });
    // Add a second passageiro (a familiar) via raw prismaBase
    await prismaBase.passageiro.create({
      data: {
        tenant_id: t.id,
        cliente_id: cliente.id,
        nome: 'Filho',
        is_titular: false,
        parentesco: 'filho',
      },
    });

    const res = await archiveCliente({ clienteId: cliente.id, userId: u.id, tenantId: t.id });
    expect(res.passageiros_arrastados).toBe(2);

    const aliveCliente = await prismaBase.cliente.findFirst({
      where: { id: cliente.id, deleted_at: null },
    });
    expect(aliveCliente).toBeNull();
    const alivePassageiros = await prismaBase.passageiro.findMany({
      where: { cliente_id: cliente.id, deleted_at: null },
    });
    expect(alivePassageiros.length).toBe(0);

    const restored = await restoreCliente({
      clienteId: cliente.id,
      userId: u.id,
      tenantId: t.id,
    });
    expect(restored.passageiros_restaurados).toBe(2);

    const aliveAgain = await prismaBase.cliente.findFirst({
      where: { id: cliente.id, deleted_at: null },
    });
    expect(aliveAgain).not.toBeNull();
  });

  it('restoreCliente leaves independently-archived passageiros archived', async () => {
    const t = await createTestTenant();
    const u = await createTestUser({ tenant_id: t.id });
    const { cliente } = await createClienteWithTitular({
      data: { nome: 'X', data_adesao: new Date('2026-01-01') },
      userId: u.id,
      tenantId: t.id,
    });
    // Archive a familiar 1 hour BEFORE archiving the cliente — outside the
    // cascade window.
    const independent = await prismaBase.passageiro.create({
      data: {
        tenant_id: t.id,
        cliente_id: cliente.id,
        nome: 'Independente',
        is_titular: false,
        deleted_at: new Date(Date.now() - 60 * 60 * 1000),
        deleted_by: u.id,
      },
    });

    await archiveCliente({ clienteId: cliente.id, userId: u.id, tenantId: t.id });
    await restoreCliente({ clienteId: cliente.id, userId: u.id, tenantId: t.id });

    const stillArchived = await prismaBase.passageiro.findFirst({
      where: { id: independent.id },
    });
    expect(stillArchived?.deleted_at).not.toBeNull();
  });

  it('archive writes client_archived audit row with passageiros_arrastados', async () => {
    const t = await createTestTenant();
    const u = await createTestUser({ tenant_id: t.id });
    const { cliente } = await createClienteWithTitular({
      data: { nome: 'X', data_adesao: new Date('2026-01-01') },
      userId: u.id,
      tenantId: t.id,
    });
    await archiveCliente({ clienteId: cliente.id, userId: u.id, tenantId: t.id });
    const log = await prismaBase.auditLog.findFirst({
      where: { action: 'client_archived', entity_id: cliente.id },
    });
    expect(log).not.toBeNull();
    expect((log!.payload as any).passageiros_arrastados).toBe(1);
  });
});

describe('updateCliente', () => {
  it('updates non-PII field, preserves cpf_hash when cpf absent from patch', async () => {
    const t = await createTestTenant();
    const u = await createTestUser({ tenant_id: t.id });
    const { cliente } = await createClienteWithTitular({
      data: { nome: 'Old', cpf: VALID_CPF_A, data_adesao: new Date('2026-01-01') },
      userId: u.id,
      tenantId: t.id,
    });
    const originalHash = cliente.cpf_hash?.toString('hex');

    const updated = await updateCliente({
      clienteId: cliente.id,
      patch: { nome: 'New' },
      userId: u.id,
      tenantId: t.id,
    });
    expect(updated.nome).toBe('New');
    expect(updated.cpf_hash?.toString('hex')).toBe(originalHash);
  });

  it('recomputes cpf_hash when patch.cpf provided', async () => {
    const t = await createTestTenant();
    const u = await createTestUser({ tenant_id: t.id });
    const { cliente } = await createClienteWithTitular({
      data: { nome: 'X', cpf: VALID_CPF_A, data_adesao: new Date('2026-01-01') },
      userId: u.id,
      tenantId: t.id,
    });
    const originalHash = cliente.cpf_hash?.toString('hex');
    const updated = await updateCliente({
      clienteId: cliente.id,
      patch: { cpf: VALID_CPF_B },
      userId: u.id,
      tenantId: t.id,
    });
    expect(updated.cpf_hash?.toString('hex')).not.toBe(originalHash);
  });

  it('NOT_FOUND if cliente does not exist', async () => {
    const t = await createTestTenant();
    const u = await createTestUser({ tenant_id: t.id });
    await expect(
      updateCliente({
        clienteId: '00000000-0000-0000-0000-000000000000',
        patch: { nome: 'x' },
        userId: u.id,
        tenantId: t.id,
      }),
    ).rejects.toBeInstanceOf(ServiceError);
  });
});

describe('createTestCliente factory smoke', () => {
  it('produces a row with cpf_hash when cpf provided', async () => {
    const t = await createTestTenant();
    const c = await createTestCliente({ tenant_id: t.id, cpf: VALID_CPF_A });
    expect(c.cpf_hash).not.toBeNull();
  });
});
