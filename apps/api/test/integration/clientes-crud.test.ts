/**
 * /api/v1/clientes CRUD integration (Plan 02-02 Task 3).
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
const VALID_CPF_B = '39053344705';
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

describe('GET /api/v1/clientes', () => {
  it('401 without bearer', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/clientes' });
    expect(res.statusCode).toBe(401);
  });

  it('200 + empty paginated envelope', async () => {
    const { token } = await bootstrap();
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/clientes',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data).toEqual({ items: [], page: 1, pageSize: 25, total: 0 });
  });

  it('rejects pageSize > 100', async () => {
    const { token } = await bootstrap();
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/clientes?pageSize=999',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(400);
  });

  it('list returns cpf_masked, never plaintext cpf', async () => {
    const { token } = await bootstrap();
    await app.inject({
      method: 'POST',
      url: '/api/v1/clientes',
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Ana', data_adesao: '2026-01-01', cpf: VALID_CPF_A },
    });
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/clientes',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const item = res.json().data.items[0];
    expect(item.cpf_masked).toBe('***.***.***-25');
    expect(item.cpf).toBeUndefined();
    expect(item.data_nascimento).toBeUndefined();
  });

  it('search by q matches nome case-insensitive', async () => {
    const { token } = await bootstrap();
    for (const nome of ['Ana Souza', 'Bruno Lima', 'aNa Pereira']) {
      await app.inject({
        method: 'POST',
        url: '/api/v1/clientes',
        headers: { authorization: `Bearer ${token}` },
        payload: { nome, data_adesao: '2026-01-01' },
      });
    }
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/clientes?q=ana',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.items.length).toBe(2);
  });

  it('search by cpf hashes server-side', async () => {
    const { token } = await bootstrap();
    await app.inject({
      method: 'POST',
      url: '/api/v1/clientes',
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Ana', data_adesao: '2026-01-01', cpf: VALID_CPF_A },
    });
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/clientes?cpf=${encodeURIComponent('529.982.247-25')}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.items.length).toBe(1);
  });
});

describe('POST /api/v1/clientes', () => {
  it('201 happy path with envelope + masked CPF + idade derived', async () => {
    const { token, tenantId } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/clientes',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        nome: 'Ana',
        sobrenome: 'Souza',
        cpf: '529.982.247-25',
        data_adesao: '2026-01-01',
        data_nascimento: '1990-01-01',
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.cliente.cpf_masked).toBe('***.***.***-25');
    expect(body.data.cliente.cpf).toBeUndefined();
    expect(typeof body.data.cliente.idade).toBe('number');
    expect(body.data.cliente.passageiros_count).toBe(1);
    expect(body.data.passageiro_titular.is_titular).toBe(true);

    // tenant matches
    expect(body.data.cliente.tenant_id).toBe(tenantId);

    // idade is NOT a column
    const raw = await prismaBase.cliente.findFirst({ where: { id: body.data.cliente.id } });
    expect(Object.keys(raw!)).not.toContain('idade');
  });

  it('400 INVALID_CPF on invalid digits', async () => {
    const { token } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/clientes',
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Xavi', data_adesao: '2026-01-01', cpf: INVALID_CPF },
    });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.errors[0].code).toBe('INVALID_CPF');
    expect(body.errors[0].field).toBe('cpf');
  });

  it('409 CPF_DUPLICATE on second insert with same CPF same tenant', async () => {
    const { token } = await bootstrap();
    await app.inject({
      method: 'POST',
      url: '/api/v1/clientes',
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Ana', data_adesao: '2026-01-01', cpf: VALID_CPF_A },
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/clientes',
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Bruno', data_adesao: '2026-01-01', cpf: VALID_CPF_A },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().errors[0].code).toBe('CPF_DUPLICATE');
  });
});

describe('GET /api/v1/clientes/:id', () => {
  it('returns cliente + passageiros + cpf_masked by default', async () => {
    const { token } = await bootstrap();
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/clientes',
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Ana', data_adesao: '2026-01-01', cpf: VALID_CPF_A },
    });
    const id = created.json().data.cliente.id;
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/clientes/${id}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.cliente.cpf_masked).toBe('***.***.***-25');
    expect(body.data.cliente.cpf).toBeUndefined();
    expect(body.data.passageiros.length).toBe(1);
    expect(body.data.passageiros[0].is_titular).toBe(true);
  });

  it('with include=pii returns plaintext cpf', async () => {
    const { token } = await bootstrap();
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/clientes',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        nome: 'Ana',
        data_adesao: '2026-01-01',
        cpf: VALID_CPF_A,
        data_nascimento: '1990-01-01',
      },
    });
    const id = created.json().data.cliente.id;
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/clientes/${id}?include=pii`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.cliente.cpf).toBe('52998224725');
    expect(body.data.cliente.data_nascimento).toBeDefined();
  });

  it('404 NOT_FOUND for unknown id', async () => {
    const { token } = await bootstrap();
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/clientes/00000000-0000-0000-0000-000000000000',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(404);
  });

  it('403 + cross_tenant_block audit when fetching other tenant cliente', async () => {
    const tA = await bootstrap();
    const tB = await bootstrap();
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/clientes',
      headers: { authorization: `Bearer ${tA.token}` },
      payload: { nome: 'Ana', data_adesao: '2026-01-01' },
    });
    const id = created.json().data.cliente.id;

    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/clientes/${id}`,
      headers: { authorization: `Bearer ${tB.token}` },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().errors[0].code).toBe('TENANT_FORBIDDEN');
    const log = await prismaBase.auditLog.findFirst({
      where: { action: 'cross_tenant_block', entity_id: id },
    });
    expect(log).not.toBeNull();
  });
});

describe('PATCH /api/v1/clientes/:id', () => {
  it('updates email and writes client_updated audit', async () => {
    const { token } = await bootstrap();
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/clientes',
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Ana', data_adesao: '2026-01-01' },
    });
    const id = created.json().data.cliente.id;
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/clientes/${id}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { email: 'ana@new.com' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.cliente.email).toBe('ana@new.com');

    const log = await prismaBase.auditLog.findFirst({
      where: { action: 'client_updated', entity_id: id },
    });
    expect(log).not.toBeNull();
  });

  it('rejects invalid CPF in patch with INVALID_CPF', async () => {
    const { token } = await bootstrap();
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/clientes',
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Ana', data_adesao: '2026-01-01' },
    });
    const id = created.json().data.cliente.id;
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/clientes/${id}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { cpf: INVALID_CPF },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().errors[0].code).toBe('INVALID_CPF');
  });
});

describe('GET /api/v1/clientes/:id/historico', () => {
  it('returns { items: [], has_more: false }', async () => {
    const { token } = await bootstrap();
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/clientes',
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Ana', data_adesao: '2026-01-01' },
    });
    const id = created.json().data.cliente.id;
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/clientes/${id}/historico`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data).toEqual({ items: [], has_more: false });
  });
});

// Reference unused imports
void VALID_CPF_B;
