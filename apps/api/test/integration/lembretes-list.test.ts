/**
 * GET /api/v1/lembretes — integration (Plan 03-04, D-11).
 *
 * Cobertura:
 *   - Tenant A vê só os lembretes de A; tenant B vê só os de B (T-03-12).
 *   - Filtro por status.
 *   - Ordem por disparar_em ASC.
 *   - Paginação.
 *   - 400 Zod para status inválido.
 *   - Vazio quando não há rows.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/app.js';
import { prismaBase } from '../../src/lib/prisma.js';
import { resetDb } from '../helpers/test-db.js';
import {
  createTestTenant,
  createTestUser,
  createTestCliente,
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

async function createLembrete(args: {
  tenantId: string;
  contaId: string;
  clienteId: string;
  userId: string;
  status?: 'pendente' | 'disparado' | 'resolvido' | 'ignorado';
  disparar_em: Date;
}): Promise<void> {
  await prismaBase.lembrete.create({
    data: {
      tenant_id: args.tenantId,
      tipo: 'saldo_mensal',
      entidade_tipo: 'conta_programa',
      entidade_id: args.contaId,
      cliente_id: args.clienteId,
      disparar_em: args.disparar_em,
      canal: 'painel',
      status: args.status ?? 'pendente',
      mensagem: 'Confirmar saldo do programa',
      created_by: args.userId,
      updated_by: args.userId,
    },
  });
}

async function setupTenant(): Promise<{
  tenantId: string;
  userId: string;
  token: string;
  clienteId: string;
  contaId: string;
}> {
  const t = await createTestTenant();
  const u = await createTestUser({ tenant_id: t.id, role: 'admin' });
  const cli = await createTestCliente({ tenant_id: t.id, created_by: u.id });
  const token = await loginAndGetToken(app, u.email, u.passwordPlain);
  // Cria conta para servir de entidade_id válida (FK Lembrete não tem,
  // mas mantemos coerência semântica).
  const c = await app.inject({
    method: 'POST',
    url: `/api/v1/clientes/${cli.id}/contas`,
    headers: { authorization: `Bearer ${token}` },
    payload: { programa: 'Smiles', tipo_programa: 'aereo' },
  });
  return {
    tenantId: t.id,
    userId: u.id,
    token,
    clienteId: cli.id,
    contaId: c.json().data.conta.id,
  };
}

describe('GET /api/v1/lembretes', () => {
  it('401 sem bearer', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/lembretes' });
    expect(res.statusCode).toBe(401);
  });

  it('200 vazio quando não há rows', async () => {
    const { token } = await setupTenant();
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/lembretes',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.items).toEqual([]);
    expect(res.json().data.total).toBe(0);
  });

  it('tenant A vê só rows de A (cross-tenant block)', async () => {
    const A = await setupTenant();
    const B = await setupTenant();

    await createLembrete({
      tenantId: A.tenantId,
      contaId: A.contaId,
      clienteId: A.clienteId,
      userId: A.userId,
      disparar_em: new Date('2026-07-01'),
    });
    await createLembrete({
      tenantId: A.tenantId,
      contaId: A.contaId,
      clienteId: A.clienteId,
      userId: A.userId,
      status: 'resolvido',
      disparar_em: new Date('2026-07-15'),
    });
    await createLembrete({
      tenantId: B.tenantId,
      contaId: B.contaId,
      clienteId: B.clienteId,
      userId: B.userId,
      disparar_em: new Date('2026-08-01'),
    });

    const resA = await app.inject({
      method: 'GET',
      url: '/api/v1/lembretes',
      headers: { authorization: `Bearer ${A.token}` },
    });
    expect(resA.statusCode).toBe(200);
    expect(resA.json().data.items).toHaveLength(2);
    expect(resA.json().data.total).toBe(2);

    const resB = await app.inject({
      method: 'GET',
      url: '/api/v1/lembretes',
      headers: { authorization: `Bearer ${B.token}` },
    });
    expect(resB.statusCode).toBe(200);
    expect(resB.json().data.items).toHaveLength(1);
    expect(resB.json().data.items[0].entidade_id).toBe(B.contaId);
  });

  it('filtra por status=pendente; ordena por disparar_em ASC', async () => {
    const A = await setupTenant();
    await createLembrete({
      tenantId: A.tenantId,
      contaId: A.contaId,
      clienteId: A.clienteId,
      userId: A.userId,
      disparar_em: new Date('2026-09-15T00:00:00Z'),
    });
    await createLembrete({
      tenantId: A.tenantId,
      contaId: A.contaId,
      clienteId: A.clienteId,
      userId: A.userId,
      disparar_em: new Date('2026-07-01T00:00:00Z'),
    });
    await createLembrete({
      tenantId: A.tenantId,
      contaId: A.contaId,
      clienteId: A.clienteId,
      userId: A.userId,
      status: 'resolvido',
      disparar_em: new Date('2026-06-01T00:00:00Z'),
    });

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/lembretes?status=pendente',
      headers: { authorization: `Bearer ${A.token}` },
    });
    expect(res.statusCode).toBe(200);
    const items = res.json().data.items;
    expect(items).toHaveLength(2);
    expect(items[0].disparar_em.startsWith('2026-07-01')).toBe(true);
    expect(items[1].disparar_em.startsWith('2026-09-15')).toBe(true);
    items.forEach((i: { status: string }) => expect(i.status).toBe('pendente'));
  });

  it('paginação: pageSize=1&page=2 retorna 1 item (o segundo)', async () => {
    const A = await setupTenant();
    for (let i = 1; i <= 3; i += 1) {
      await createLembrete({
        tenantId: A.tenantId,
        contaId: A.contaId,
        clienteId: A.clienteId,
        userId: A.userId,
        disparar_em: new Date(`2026-0${i}-01T00:00:00Z`),
      });
    }
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/lembretes?pageSize=1&page=2',
      headers: { authorization: `Bearer ${A.token}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json().data;
    expect(body.items).toHaveLength(1);
    expect(body.total).toBe(3);
    expect(body.page).toBe(2);
    expect(body.pageSize).toBe(1);
    expect(body.items[0].disparar_em.startsWith('2026-02')).toBe(true);
  });

  it('400 Zod quando status inválido', async () => {
    const { token } = await setupTenant();
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/lembretes?status=invalido',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().success).toBe(false);
  });
});
