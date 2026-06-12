/**
 * Phase 2 schema integration tests (02-01).
 *
 * Proves the partial unique indexes, soft-delete semantics, and Phase 1
 * cleanup all behave as designed:
 *   - cpf_hash unique blocks duplicate CPFs within a tenant.
 *   - Soft-deleted cliente frees the slot — a new active cliente with the
 *     same CPF in the same tenant is allowed.
 *   - passageiro_titular partial unique allows at most 1 active titular per cliente.
 *   - phase1_pii_smoke table no longer exists (information_schema check).
 *   - GET /_test/user-by-id-bypass returns 404 (route deleted, never registered).
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/app.js';
import { prismaBase } from '../../src/lib/prisma.js';
import { cpfHash } from '../../src/lib/cpf-hash.js';
import { resetDb } from '../helpers/test-db.js';
import { seedTwoTenants } from '../helpers/seed-test-data.js';

afterAll(async () => {
  await prismaBase.$disconnect();
});

beforeEach(async () => {
  await resetDb();
});

describe('Phase 2 schema: partial unique constraints', () => {
  it('cpf_hash unique blocks duplicate CPF within same tenant (live rows)', async () => {
    const world = await seedTwoTenants();
    const digest = cpfHash('52998224725');

    await prismaBase.cliente.create({
      data: {
        tenant_id: world.tenantA.id,
        nome: 'First',
        cpf_hash: digest,
        data_adesao: new Date('2026-01-01'),
      },
    });

    await expect(
      prismaBase.cliente.create({
        data: {
          tenant_id: world.tenantA.id,
          nome: 'Duplicate',
          cpf_hash: digest,
          data_adesao: new Date('2026-02-01'),
        },
      }),
    ).rejects.toThrow();
  });

  it('same CPF in DIFFERENT tenants is allowed', async () => {
    const world = await seedTwoTenants();
    const digest = cpfHash('52998224725');

    const a = await prismaBase.cliente.create({
      data: {
        tenant_id: world.tenantA.id,
        nome: 'Tenant-A holder',
        cpf_hash: digest,
        data_adesao: new Date('2026-01-01'),
      },
    });
    const b = await prismaBase.cliente.create({
      data: {
        tenant_id: world.tenantB.id,
        nome: 'Tenant-B holder',
        cpf_hash: digest,
        data_adesao: new Date('2026-01-02'),
      },
    });
    expect(a.id).not.toBe(b.id);
  });

  it('NULL cpf_hash is allowed multiple times in same tenant (CPF optional per D-04)', async () => {
    const world = await seedTwoTenants();
    const c1 = await prismaBase.cliente.create({
      data: {
        tenant_id: world.tenantA.id,
        nome: 'Sem CPF 1',
        data_adesao: new Date('2026-01-01'),
      },
    });
    const c2 = await prismaBase.cliente.create({
      data: {
        tenant_id: world.tenantA.id,
        nome: 'Sem CPF 2',
        data_adesao: new Date('2026-01-02'),
      },
    });
    expect(c1.id).not.toBe(c2.id);
  });

  it('soft-deleted cliente frees the cpf_hash slot (re-cadastro permitido)', async () => {
    const world = await seedTwoTenants();
    const digest = cpfHash('52998224725');

    const original = await prismaBase.cliente.create({
      data: {
        tenant_id: world.tenantA.id,
        nome: 'Será arquivado',
        cpf_hash: digest,
        data_adesao: new Date('2026-01-01'),
      },
    });
    // Soft-delete
    await prismaBase.cliente.update({
      where: { id: original.id },
      data: { deleted_at: new Date() },
    });

    // New active row with same CPF must now be insertable.
    const fresh = await prismaBase.cliente.create({
      data: {
        tenant_id: world.tenantA.id,
        nome: 'Novo cadastro',
        cpf_hash: digest,
        data_adesao: new Date('2026-02-01'),
      },
    });
    expect(fresh.id).not.toBe(original.id);
  });

  it('passageiro_titular partial unique allows at most one active titular per cliente', async () => {
    const world = await seedTwoTenants();
    const cliente = await prismaBase.cliente.create({
      data: {
        tenant_id: world.tenantA.id,
        nome: 'Titular Holder',
        data_adesao: new Date('2026-01-01'),
      },
    });
    await prismaBase.passageiro.create({
      data: {
        tenant_id: world.tenantA.id,
        cliente_id: cliente.id,
        nome: 'Titular Primário',
        is_titular: true,
      },
    });

    // Second titular must fail.
    await expect(
      prismaBase.passageiro.create({
        data: {
          tenant_id: world.tenantA.id,
          cliente_id: cliente.id,
          nome: 'Titular Duplo',
          is_titular: true,
        },
      }),
    ).rejects.toThrow();

    // Non-titular passageiros (familiares) are unconstrained.
    const familiar1 = await prismaBase.passageiro.create({
      data: {
        tenant_id: world.tenantA.id,
        cliente_id: cliente.id,
        nome: 'Familiar 1',
        is_titular: false,
      },
    });
    const familiar2 = await prismaBase.passageiro.create({
      data: {
        tenant_id: world.tenantA.id,
        cliente_id: cliente.id,
        nome: 'Familiar 2',
        is_titular: false,
      },
    });
    expect(familiar1.id).not.toBe(familiar2.id);
  });
});

describe('Phase 2 schema: Phase 1 cleanup', () => {
  it('phase1_pii_smoke table no longer exists', async () => {
    const rows = await prismaBase.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'phase1_pii_smoke'
    `;
    expect(rows).toHaveLength(0);
  });

  it('Phase 2 tables ARE present', async () => {
    const rows = await prismaBase.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN ('clientes', 'passageiros', 'formularios_onboarding')
      ORDER BY table_name
    `;
    expect(rows.map((r) => r.table_name)).toEqual([
      'clientes',
      'formularios_onboarding',
      'passageiros',
    ]);
  });

  it('GET /_test/user-by-id-bypass returns 404 (route deleted)', async () => {
    const app: FastifyInstance = await buildApp({ loggerOptions: false });
    await app.ready();
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/_test/user-by-id-bypass/00000000-0000-0000-0000-000000000000',
    });
    await app.close();
    expect(res.statusCode).toBe(404);
  });
});
