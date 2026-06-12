/**
 * DELETE + restore + include_archived integration (Plan 02-02 Task 3).
 * Admin-only enforcement, cascade to passageiros, audit rows.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/app.js';
import { prismaBase } from '../../src/lib/prisma.js';
import { resetDb } from '../helpers/test-db.js';
import {
  createTestTenant,
  createTestUser,
  loginAndGetToken,
} from '../helpers/factories.js';

let app: FastifyInstance;

beforeEach(async () => {
  await resetDb();
  app = await buildApp({ loggerOptions: false });
  await app.ready();
});

afterAll(async () => {
  await prismaBase.$disconnect();
});

async function seedClienteAsAdmin(): Promise<{
  tenantId: string;
  adminToken: string;
  operatorToken: string;
  clienteId: string;
}> {
  const t = await createTestTenant();
  const admin = await createTestUser({ tenant_id: t.id, role: 'admin' });
  const operator = await createTestUser({ tenant_id: t.id, role: 'operador' });
  const adminToken = await loginAndGetToken(app, admin.email, admin.passwordPlain);
  const operatorToken = await loginAndGetToken(app, operator.email, operator.passwordPlain);
  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/clientes',
    headers: { authorization: `Bearer ${adminToken}` },
    payload: { nome: 'Xavi', data_adesao: '2026-01-01', cpf: '52998224725' },
  });
  if (created.statusCode !== 201) {
    throw new Error(`seed POST failed: ${created.payload}`);
  }
  return {
    tenantId: t.id,
    adminToken,
    operatorToken,
    clienteId: created.json().data.cliente.id,
  };
}

describe('DELETE /api/v1/clientes/:id', () => {
  it('operator cannot archive → 403 FORBIDDEN_ROLE', async () => {
    const { operatorToken, clienteId } = await seedClienteAsAdmin();
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/clientes/${clienteId}`,
      headers: { authorization: `Bearer ${operatorToken}` },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().errors[0].code).toBe('FORBIDDEN_ROLE');
  });

  it('admin archives + cascade soft-deletes passageiros + writes audit', async () => {
    const { adminToken, clienteId } = await seedClienteAsAdmin();
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/clientes/${clienteId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.archived).toBe(true);
    expect(body.data.passageiros_arrastados).toBe(1);

    const archived = await prismaBase.cliente.findFirst({
      where: { id: clienteId },
    });
    expect(archived?.deleted_at).not.toBeNull();
    const alivePass = await prismaBase.passageiro.findMany({
      where: { cliente_id: clienteId, deleted_at: null },
    });
    expect(alivePass.length).toBe(0);

    const log = await prismaBase.auditLog.findFirst({
      where: { action: 'client_archived', entity_id: clienteId },
    });
    expect(log).not.toBeNull();
  });
});

describe('GET /api/v1/clientes?include_archived', () => {
  it('default list excludes archived', async () => {
    const { adminToken, clienteId } = await seedClienteAsAdmin();
    await app.inject({
      method: 'DELETE',
      url: `/api/v1/clientes/${clienteId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/clientes',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(res.json().data.items.length).toBe(0);
  });

  it('admin with ?include_archived=true sees archived', async () => {
    const { adminToken, clienteId } = await seedClienteAsAdmin();
    await app.inject({
      method: 'DELETE',
      url: `/api/v1/clientes/${clienteId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/clientes?include_archived=true',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.items.length).toBe(1);
  });

  it('operator with ?include_archived=true → 403', async () => {
    const { operatorToken } = await seedClienteAsAdmin();
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/clientes?include_archived=true',
      headers: { authorization: `Bearer ${operatorToken}` },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().errors[0].code).toBe('FORBIDDEN_ROLE');
  });
});

describe('POST /api/v1/clientes/:id/restore', () => {
  it('operator cannot restore → 403', async () => {
    const { adminToken, operatorToken, clienteId } = await seedClienteAsAdmin();
    await app.inject({
      method: 'DELETE',
      url: `/api/v1/clientes/${clienteId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/restore`,
      headers: { authorization: `Bearer ${operatorToken}` },
    });
    expect(res.statusCode).toBe(403);
  });

  it('admin restores cliente + cascade-archived passageiros + writes audit', async () => {
    const { adminToken, clienteId } = await seedClienteAsAdmin();
    await app.inject({
      method: 'DELETE',
      url: `/api/v1/clientes/${clienteId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/restore`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.restored).toBe(true);
    expect(res.json().data.passageiros_restaurados).toBe(1);

    const alive = await prismaBase.cliente.findFirst({
      where: { id: clienteId, deleted_at: null },
    });
    expect(alive).not.toBeNull();
    const alivePass = await prismaBase.passageiro.findMany({
      where: { cliente_id: clienteId, deleted_at: null },
    });
    expect(alivePass.length).toBe(1);

    const log = await prismaBase.auditLog.findFirst({
      where: { action: 'client_restored', entity_id: clienteId },
    });
    expect(log).not.toBeNull();
  });
});
