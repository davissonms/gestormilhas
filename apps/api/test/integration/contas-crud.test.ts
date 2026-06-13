/**
 * /api/v1/contas + /api/v1/clientes/:clienteId/contas CRUD integration (Plan 03-02).
 *
 * Cobertura: happy path POST/GET/PATCH/DELETE, validações (Zod, IMMUTABLE_FIELD),
 * partial-unique CONTA_DUPLICATE + reentrante pós soft-delete, cliente arquivado,
 * archive bloqueado por movimentações ativas, saldo derivado da view.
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

async function bootstrap(): Promise<{
  tenantId: string;
  userId: string;
  token: string;
  clienteId: string;
}> {
  const t = await createTestTenant();
  const u = await createTestUser({ tenant_id: t.id, role: 'admin' });
  const cli = await createTestCliente({ tenant_id: t.id, created_by: u.id });
  const token = await loginAndGetToken(app, u.email, u.passwordPlain);
  return { tenantId: t.id, userId: u.id, token, clienteId: cli.id };
}

describe('POST /api/v1/clientes/:clienteId/contas', () => {
  it('401 sem bearer', async () => {
    const { clienteId } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/contas`,
      payload: { programa: 'Smiles', tipo_programa: 'aereo' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('201 happy path com envelope ok + saldo zero + audit row', async () => {
    const { token, clienteId, tenantId } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
      payload: { programa: 'Smiles', tipo_programa: 'aereo', numero_conta: 'SMI-1' },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.conta.programa).toBe('Smiles');
    expect(body.data.conta.tipo_programa).toBe('aereo');
    expect(body.data.conta.numero_conta).toBe('SMI-1');
    expect(body.data.conta.status).toBe('ativa');
    expect(body.data.conta.saldo).toEqual({
      saldo: 0,
      cpm_medio_brl: 0,
      custo_acumulado_entradas_brl: 0,
      milhas_acumuladas_entradas: 0,
      data_ultima_movimentacao: null,
    });
    expect(body.data.conta.tenant_id).toBe(tenantId);

    const audit = await prismaBase.auditLog.findFirst({
      where: { tenant_id: tenantId, action: 'conta_programa_created' },
    });
    expect(audit).not.toBeNull();
    expect(audit!.entity_type).toBe('ContaPrograma');
    expect(audit!.entity_id).toBe(body.data.conta.id);
  });

  it('400 quando tipo_programa inválido (Zod failMany)', async () => {
    const { token, clienteId } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
      payload: { programa: 'Smiles', tipo_programa: 'foo' },
    });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.success).toBe(false);
    expect(body.errors.length).toBeGreaterThan(0);
  });

  it('404 NOT_FOUND quando cliente não existe', async () => {
    const { token } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/00000000-0000-0000-0000-000000000000/contas`,
      headers: { authorization: `Bearer ${token}` },
      payload: { programa: 'Smiles', tipo_programa: 'aereo' },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().errors[0].code).toBe('NOT_FOUND');
  });

  it('404 NOT_FOUND quando cliente arquivado', async () => {
    const { token, clienteId, tenantId } = await bootstrap();
    await prismaBase.cliente.update({
      where: { id: clienteId, tenant_id: tenantId },
      data: { deleted_at: new Date() },
    });
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
      payload: { programa: 'Smiles', tipo_programa: 'aereo' },
    });
    expect(res.statusCode).toBe(404);
  });

  it('409 CONTA_DUPLICATE quando (programa, numero_conta) repetem', async () => {
    const { token, clienteId } = await bootstrap();
    const a = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
      payload: { programa: 'Smiles', tipo_programa: 'aereo', numero_conta: 'SMI-1' },
    });
    expect(a.statusCode).toBe(201);
    const dup = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
      payload: { programa: 'Smiles', tipo_programa: 'aereo', numero_conta: 'SMI-1' },
    });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().errors[0].code).toBe('CONTA_DUPLICATE');
  });

  it('partial unique reentrante: archive + re-cadastro mesmo (programa, numero_conta) → 201', async () => {
    const { token, clienteId } = await bootstrap();
    const a = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
      payload: { programa: 'Smiles', tipo_programa: 'aereo', numero_conta: 'SMI-1' },
    });
    expect(a.statusCode).toBe(201);
    const id = a.json().data.conta.id;
    const del = await app.inject({
      method: 'DELETE',
      url: `/api/v1/contas/${id}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(del.statusCode).toBe(200);
    const b = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
      payload: { programa: 'Smiles', tipo_programa: 'aereo', numero_conta: 'SMI-1' },
    });
    expect(b.statusCode).toBe(201);
    expect(b.json().data.conta.id).not.toBe(id);
  });
});

describe('GET /api/v1/clientes/:clienteId/contas', () => {
  it('200 [] quando cliente sem contas', async () => {
    const { token, clienteId } = await bootstrap();
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.items).toEqual([]);
  });

  it('200 [..2..] com saldo zero (sem movs) ordenado por (tipo, programa)', async () => {
    const { token, clienteId } = await bootstrap();
    await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
      payload: { programa: 'Livelo', tipo_programa: 'banco' },
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
      payload: { programa: 'Smiles', tipo_programa: 'aereo' },
    });
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const items = res.json().data.items;
    expect(items).toHaveLength(2);
    expect(items[0].tipo_programa).toBe('aereo');
    expect(items[0].programa).toBe('Smiles');
    expect(items[1].tipo_programa).toBe('banco');
    for (const c of items) {
      expect(c.saldo.saldo).toBe(0);
      expect(c.saldo.cpm_medio_brl).toBe(0);
    }
  });

  it('saldo derivado da view: inserir movs direto → list reflete saldo + CPM', async () => {
    const { token, clienteId, tenantId, userId } = await bootstrap();
    const created = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
      payload: { programa: 'Smiles', tipo_programa: 'aereo' },
    });
    const id = created.json().data.conta.id;
    // entrada de 1000 milhas a R$ 25
    await prismaBase.movimentacaoMilha.create({
      data: {
        tenant_id: tenantId,
        conta_programa_id: id,
        data_movimento: new Date('2026-02-01'),
        tipo: 'entrada_compra',
        quantidade: 1000n,
        sinal: 1,
        custo_total_brl: '25.00',
        created_by: userId,
        updated_by: userId,
      },
    });
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
    });
    const item = res.json().data.items[0];
    expect(item.saldo.saldo).toBe(1000);
    expect(item.saldo.milhas_acumuladas_entradas).toBe(1000);
    expect(item.saldo.custo_acumulado_entradas_brl).toBe(25);
    expect(item.saldo.cpm_medio_brl).toBe(25); // 25 BRL / 1000 milhas * 1000 = 25
    expect(item.saldo.data_ultima_movimentacao).toBe('2026-02-01');
  });
});

describe('GET /api/v1/contas/:id', () => {
  it('200 com precisa_conferir = true (sem saldo_atualizado_em)', async () => {
    const { token, clienteId } = await bootstrap();
    const c = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
      payload: { programa: 'Smiles', tipo_programa: 'aereo' },
    });
    const id = c.json().data.conta.id;
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/${id}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.conta.precisa_conferir).toBe(true);
    expect(res.json().data.conta.saldo_atualizado_em).toBeNull();
  });

  it('404 quando id inexistente', async () => {
    const { token } = await bootstrap();
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/00000000-0000-0000-0000-000000000000`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(404);
  });
});

describe('PATCH /api/v1/contas/:id', () => {
  it('200 atualiza status para inativa', async () => {
    const { token, clienteId } = await bootstrap();
    const c = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
      payload: { programa: 'Smiles', tipo_programa: 'aereo' },
    });
    const id = c.json().data.conta.id;
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/contas/${id}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { status: 'inativa' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.conta.status).toBe('inativa');
  });

  it('400 IMMUTABLE_FIELD ao tentar alterar saldo_atualizado_em', async () => {
    const { token, clienteId } = await bootstrap();
    const c = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
      payload: { programa: 'Smiles', tipo_programa: 'aereo' },
    });
    const id = c.json().data.conta.id;
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/contas/${id}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { saldo_atualizado_em: '2026-02-01' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().errors[0].code).toBe('IMMUTABLE_FIELD');
    expect(res.json().errors[0].field).toBe('saldo_atualizado_em');
  });

  it('400 IMMUTABLE_FIELD ao tentar alterar proximo_lembrete_saldo', async () => {
    const { token, clienteId } = await bootstrap();
    const c = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
      payload: { programa: 'Smiles', tipo_programa: 'aereo' },
    });
    const id = c.json().data.conta.id;
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/contas/${id}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { proximo_lembrete_saldo: '2026-03-01' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().errors[0].code).toBe('IMMUTABLE_FIELD');
  });

  it('400 EMPTY_PATCH em body vazio', async () => {
    const { token, clienteId } = await bootstrap();
    const c = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
      payload: { programa: 'Smiles', tipo_programa: 'aereo' },
    });
    const id = c.json().data.conta.id;
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/contas/${id}`,
      headers: { authorization: `Bearer ${token}` },
      payload: {},
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('DELETE /api/v1/contas/:id', () => {
  it('200 + soft-delete quando sem movs; GET subsequente → 404', async () => {
    const { token, clienteId, tenantId } = await bootstrap();
    const c = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
      payload: { programa: 'Smiles', tipo_programa: 'aereo' },
    });
    const id = c.json().data.conta.id;
    const del = await app.inject({
      method: 'DELETE',
      url: `/api/v1/contas/${id}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(del.statusCode).toBe(200);
    expect(del.json().data.archived).toBe(true);

    const row = await prismaBase.contaPrograma.findFirst({
      where: { id, tenant_id: tenantId },
    });
    expect(row!.deleted_at).not.toBeNull();

    const get = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/${id}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(get.statusCode).toBe(404);

    const audit = await prismaBase.auditLog.findFirst({
      where: { tenant_id: tenantId, action: 'conta_programa_archived' },
    });
    expect(audit).not.toBeNull();
  });

  it('409 CONTA_HAS_MOVIMENTACOES quando há mov ativa', async () => {
    const { token, clienteId, tenantId, userId } = await bootstrap();
    const c = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
      payload: { programa: 'Smiles', tipo_programa: 'aereo' },
    });
    const id = c.json().data.conta.id;
    await prismaBase.movimentacaoMilha.create({
      data: {
        tenant_id: tenantId,
        conta_programa_id: id,
        data_movimento: new Date('2026-02-01'),
        tipo: 'entrada_compra',
        quantidade: 500n,
        sinal: 1,
        custo_total_brl: '10.00',
        created_by: userId,
        updated_by: userId,
      },
    });
    const del = await app.inject({
      method: 'DELETE',
      url: `/api/v1/contas/${id}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(del.statusCode).toBe(409);
    expect(del.json().errors[0].code).toBe('CONTA_HAS_MOVIMENTACOES');

    // Soft-deletar a mov libera o archive da conta
    await prismaBase.movimentacaoMilha.updateMany({
      where: { conta_programa_id: id, tenant_id: tenantId },
      data: { deleted_at: new Date(), deleted_by: userId },
    });
    const del2 = await app.inject({
      method: 'DELETE',
      url: `/api/v1/contas/${id}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(del2.statusCode).toBe(200);
  });

  it('404 quando id inexistente', async () => {
    const { token } = await bootstrap();
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/contas/00000000-0000-0000-0000-000000000000`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(404);
  });
});
