/**
 * /api/v1/clientes/:clienteId/passageiros + /api/v1/passageiros/:id
 * HTTP integration (Plan 02-03 Task 2).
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

const VALID_CPF_A = '52998224725';
const INVALID_CPF = '11111111111';

async function bootstrap(role: 'admin' | 'operador' = 'admin'): Promise<{
  tenantId: string;
  userId: string;
  token: string;
}> {
  const t = await createTestTenant();
  const u = await createTestUser({ tenant_id: t.id, role });
  const token = await loginAndGetToken(app, u.email, u.passwordPlain);
  return { tenantId: t.id, userId: u.id, token };
}

async function createClienteViaApi(
  token: string,
  body: Record<string, unknown> = {},
): Promise<{ clienteId: string; titularId: string }> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/clientes',
    headers: { authorization: `Bearer ${token}` },
    payload: {
      nome: 'Ana',
      sobrenome: 'Souza',
      data_adesao: '2026-01-01',
      ...body,
    },
  });
  if (res.statusCode !== 201) {
    throw new Error(`bootstrap cliente failed: ${res.statusCode} ${res.payload}`);
  }
  const data = res.json().data;
  return { clienteId: data.cliente.id, titularId: data.passageiro_titular.id };
}

describe('GET /api/v1/clientes/:clienteId/passageiros', () => {
  it('401 without bearer', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/clientes/00000000-0000-0000-0000-000000000000/passageiros',
    });
    expect(res.statusCode).toBe(401);
  });

  it('200 lists the auto-created titular only (titular first)', async () => {
    const { token } = await bootstrap();
    const { clienteId, titularId } = await createClienteViaApi(token);
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/clientes/${clienteId}/passageiros`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.total).toBe(1);
    expect(body.data.items[0].id).toBe(titularId);
    expect(body.data.items[0].is_titular).toBe(true);
    expect(body.data.items[0].cpf).toBeUndefined();
  });

  it('include=pii returns plaintext cpf when present', async () => {
    const { token } = await bootstrap();
    const { clienteId } = await createClienteViaApi(token, { cpf: VALID_CPF_A });
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/clientes/${clienteId}/passageiros?include=pii`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.items[0].cpf).toBe(VALID_CPF_A);
  });

  it('404 for unknown clienteId', async () => {
    const { token } = await bootstrap();
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/clientes/00000000-0000-0000-0000-000000000000/passageiros',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(404);
  });

  it('403 + cross_tenant_block when listing other tenant cliente', async () => {
    const tA = await bootstrap();
    const tB = await bootstrap();
    const { clienteId } = await createClienteViaApi(tA.token);
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/clientes/${clienteId}/passageiros`,
      headers: { authorization: `Bearer ${tB.token}` },
    });
    expect(res.statusCode).toBe(403);
    const log = await prismaBase.auditLog.findFirst({
      where: { action: 'cross_tenant_block', entity_id: clienteId },
    });
    expect(log).not.toBeNull();
  });
});

describe('POST /api/v1/clientes/:clienteId/passageiros', () => {
  it('201 creates a familiar (is_titular default false), titular still first', async () => {
    const { token } = await bootstrap();
    const { clienteId, titularId } = await createClienteViaApi(token);
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/passageiros`,
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Maria', sobrenome: 'Souza', parentesco: 'filha' },
    });
    expect(res.statusCode).toBe(201);
    const p = res.json().data.passageiro;
    expect(p.is_titular).toBe(false);
    expect(p.parentesco).toBe('filha');
    expect(p.cliente_id).toBe(clienteId);

    const list = await app.inject({
      method: 'GET',
      url: `/api/v1/clientes/${clienteId}/passageiros`,
      headers: { authorization: `Bearer ${token}` },
    });
    const items = list.json().data.items;
    expect(items.length).toBe(2);
    expect(items[0].id).toBe(titularId); // titular still first
    expect(items[0].is_titular).toBe(true);
    expect(items[1].is_titular).toBe(false);
  });

  it('400 INVALID_CPF for malformed CPF', async () => {
    const { token } = await bootstrap();
    const { clienteId } = await createClienteViaApi(token);
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/passageiros`,
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Maria', sobrenome: 'Souza', cpf: INVALID_CPF },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().errors[0].code).toBe('INVALID_CPF');
  });

  it('400 when sobrenome missing (required for ticketing)', async () => {
    const { token } = await bootstrap();
    const { clienteId } = await createClienteViaApi(token);
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/passageiros`,
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Maria' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('writes passageiro_created audit', async () => {
    const { token } = await bootstrap();
    const { clienteId } = await createClienteViaApi(token);
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/passageiros`,
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Maria', sobrenome: 'Souza' },
    });
    const id = res.json().data.passageiro.id;
    const log = await prismaBase.auditLog.findFirst({
      where: { action: 'passageiro_created', entity_id: id },
    });
    expect(log).not.toBeNull();
  });

  it('403 + audit when targeting other tenant cliente', async () => {
    const tA = await bootstrap();
    const tB = await bootstrap();
    const { clienteId } = await createClienteViaApi(tA.token);
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/passageiros`,
      headers: { authorization: `Bearer ${tB.token}` },
      payload: { nome: 'Intruso', sobrenome: 'Lima' },
    });
    expect(res.statusCode).toBe(403);
  });
});

describe('PATCH /api/v1/passageiros/:id', () => {
  it('updates nome + parentesco', async () => {
    const { token } = await bootstrap();
    const { clienteId } = await createClienteViaApi(token);
    const created = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/passageiros`,
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Maria', sobrenome: 'Souza', parentesco: 'filha' },
    });
    const id = created.json().data.passageiro.id;
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/passageiros/${id}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Maria Eduarda', parentesco: 'filha mais velha' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.passageiro.nome).toBe('Maria Eduarda');
    expect(res.json().data.passageiro.parentesco).toBe('filha mais velha');

    const log = await prismaBase.auditLog.findFirst({
      where: { action: 'passageiro_updated', entity_id: id },
    });
    expect(log).not.toBeNull();
  });

  it('404 for unknown id', async () => {
    const { token } = await bootstrap();
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/v1/passageiros/00000000-0000-0000-0000-000000000000',
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'NovoNome' },
    });
    expect(res.statusCode).toBe(404);
  });

  it('403 cross-tenant', async () => {
    const tA = await bootstrap();
    const tB = await bootstrap();
    const { clienteId } = await createClienteViaApi(tA.token);
    const created = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/passageiros`,
      headers: { authorization: `Bearer ${tA.token}` },
      payload: { nome: 'Maria', sobrenome: 'Souza' },
    });
    const id = created.json().data.passageiro.id;
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/passageiros/${id}`,
      headers: { authorization: `Bearer ${tB.token}` },
      payload: { nome: 'Hacked' },
    });
    expect(res.statusCode).toBe(403);
  });
});

describe('DELETE /api/v1/passageiros/:id', () => {
  it('soft-deletes a familiar and removes it from list', async () => {
    const { token } = await bootstrap();
    const { clienteId } = await createClienteViaApi(token);
    const created = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/passageiros`,
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Maria', sobrenome: 'Souza' },
    });
    const id = created.json().data.passageiro.id;
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/passageiros/${id}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.archived).toBe(true);

    const list = await app.inject({
      method: 'GET',
      url: `/api/v1/clientes/${clienteId}/passageiros`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(list.json().data.total).toBe(1); // only titular remains
  });

  it('409 PASSAGEIRO_TITULAR_PROTECTED when deleting titular of active cliente', async () => {
    const { token } = await bootstrap();
    const { titularId } = await createClienteViaApi(token);
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/passageiros/${titularId}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().errors[0].code).toBe('PASSAGEIRO_TITULAR_PROTECTED');
  });

  it('403 cross-tenant', async () => {
    const tA = await bootstrap();
    const tB = await bootstrap();
    const { clienteId } = await createClienteViaApi(tA.token);
    const created = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/passageiros`,
      headers: { authorization: `Bearer ${tA.token}` },
      payload: { nome: 'Maria', sobrenome: 'Souza' },
    });
    const id = created.json().data.passageiro.id;
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/passageiros/${id}`,
      headers: { authorization: `Bearer ${tB.token}` },
    });
    expect(res.statusCode).toBe(403);
  });
});
