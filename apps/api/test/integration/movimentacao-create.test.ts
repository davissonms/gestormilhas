/**
 * POST /api/v1/contas/:id/movimentacoes — integration (Plan 03-03).
 *
 * Cobertura:
 *   - Happy path para cada tipo manual (entrada_compra, ajuste_positivo, ajuste_negativo).
 *   - Sinal derivado pelo backend (body com sinal é ignorado).
 *   - Validações Zod: CUSTO_REQUIRED, DESCRICAO_REQUIRED_FOR_AJUSTE.
 *   - Tipos reservados (saida_emissao, entrada_transferencia, etc.) → 400 Zod.
 *   - CONTA_INATIVA / NOT_FOUND / cross-tenant 404.
 *   - cpm_brl GENERATED pelo Postgres bate com (custo/quantidade)*1000.
 *   - Audit row escrita com payload.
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
  contaId: string;
}> {
  const t = await createTestTenant();
  const u = await createTestUser({ tenant_id: t.id, role: 'admin' });
  const cli = await createTestCliente({ tenant_id: t.id, created_by: u.id });
  const token = await loginAndGetToken(app, u.email, u.passwordPlain);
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

describe('POST /api/v1/contas/:id/movimentacoes', () => {
  it('401 sem bearer', async () => {
    const { contaId } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/movimentacoes`,
      payload: {
        data_movimento: '2026-02-01',
        tipo: 'entrada_compra',
        quantidade: 1000,
        custo_total_brl: 100,
      },
    });
    expect(res.statusCode).toBe(401);
  });

  it('201 entrada_compra happy path — sinal=+1, cpm_brl GENERATED = 100', async () => {
    const { token, contaId, tenantId } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/movimentacoes`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        data_movimento: '2026-02-01',
        tipo: 'entrada_compra',
        quantidade: 1000,
        custo_total_brl: 100,
      },
    });
    expect(res.statusCode).toBe(201);
    const mov = res.json().data.movimentacao;
    expect(mov.tipo).toBe('entrada_compra');
    expect(mov.sinal).toBe(1);
    expect(mov.quantidade).toBe(1000);
    expect(mov.custo_total_brl).toBe(100);
    // cpm_brl = (custo/quantidade)*1000 = (100/1000)*1000 = 100
    expect(mov.cpm_brl).toBe(100);
    expect(mov.data_movimento).toBe('2026-02-01');

    const audit = await prismaBase.auditLog.findFirst({
      where: { tenant_id: tenantId, action: 'movimentacao_created' },
    });
    expect(audit).not.toBeNull();
    expect(audit!.entity_id).toBe(mov.id);
    const payload = audit!.payload as Record<string, unknown>;
    expect(payload.tipo).toBe('entrada_compra');
    expect(payload.sinal).toBe(1);
  });

  it('201 ajuste_positivo happy path — sinal=+1, custo opcional default 0', async () => {
    const { token, contaId } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/movimentacoes`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        data_movimento: '2026-02-02',
        tipo: 'ajuste_positivo',
        quantidade: 250,
        descricao: 'ajuste manual de saldo',
      },
    });
    expect(res.statusCode).toBe(201);
    const mov = res.json().data.movimentacao;
    expect(mov.sinal).toBe(1);
    expect(mov.custo_total_brl).toBe(0);
    expect(mov.cpm_brl).toBe(0); // custo=0 → cpm=0
    expect(mov.descricao).toBe('ajuste manual de saldo');
  });

  it('201 ajuste_negativo happy path — sinal=-1', async () => {
    const { token, contaId } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/movimentacoes`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        data_movimento: '2026-02-03',
        tipo: 'ajuste_negativo',
        quantidade: 500,
        descricao: 'estorno por erro de cadastro',
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().data.movimentacao.sinal).toBe(-1);
  });

  it('400 CUSTO_REQUIRED quando entrada_compra sem custo', async () => {
    const { token, contaId } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/movimentacoes`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        data_movimento: '2026-02-01',
        tipo: 'entrada_compra',
        quantidade: 1000,
      },
    });
    expect(res.statusCode).toBe(400);
    const errs = res.json().errors;
    expect(errs.some((e: any) => e.code === 'CUSTO_REQUIRED')).toBe(true);
  });

  it('400 CUSTO_REQUIRED quando entrada_compra com custo=0', async () => {
    const { token, contaId } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/movimentacoes`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        data_movimento: '2026-02-01',
        tipo: 'entrada_compra',
        quantidade: 1000,
        custo_total_brl: 0,
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().errors.some((e: any) => e.code === 'CUSTO_REQUIRED')).toBe(true);
  });

  it('400 DESCRICAO_REQUIRED_FOR_AJUSTE quando ajuste sem descricao', async () => {
    const { token, contaId } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/movimentacoes`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        data_movimento: '2026-02-02',
        tipo: 'ajuste_positivo',
        quantidade: 100,
      },
    });
    expect(res.statusCode).toBe(400);
    expect(
      res.json().errors.some((e: any) => e.code === 'DESCRICAO_REQUIRED_FOR_AJUSTE'),
    ).toBe(true);
  });

  it('400 Zod recusa tipo saida_emissao (reservado para Fase 4)', async () => {
    const { token, contaId } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/movimentacoes`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        data_movimento: '2026-02-01',
        tipo: 'saida_emissao',
        quantidade: 500,
        descricao: 'tentativa direta',
      },
    });
    expect(res.statusCode).toBe(400);
    // Zod restringe enum aos 3 manuais → erro no campo `tipo`
    expect(res.json().errors[0].field).toBe('tipo');
  });

  it('400 Zod recusa tipo entrada_transferencia (reservado para Fase 5)', async () => {
    const { token, contaId } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/movimentacoes`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        data_movimento: '2026-02-01',
        tipo: 'entrada_transferencia',
        quantidade: 500,
        descricao: 'x',
      },
    });
    expect(res.statusCode).toBe(400);
  });

  it('sinal vindo no body é ignorado — service deriva do tipo', async () => {
    const { token, contaId } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/movimentacoes`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        data_movimento: '2026-02-01',
        tipo: 'entrada_compra',
        quantidade: 1000,
        custo_total_brl: 100,
        sinal: -99,
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().data.movimentacao.sinal).toBe(1);
  });

  it('400 CONTA_INATIVA quando conta com status=inativa', async () => {
    const { token, contaId } = await bootstrap();
    await prismaBase.contaPrograma.update({
      where: { id: contaId },
      data: { status: 'inativa' },
    });
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/movimentacoes`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        data_movimento: '2026-02-01',
        tipo: 'entrada_compra',
        quantidade: 1000,
        custo_total_brl: 100,
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().errors[0].code).toBe('CONTA_INATIVA');
  });

  it('404 quando conta inexistente', async () => {
    const { token } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/00000000-0000-0000-0000-000000000000/movimentacoes`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        data_movimento: '2026-02-01',
        tipo: 'entrada_compra',
        quantidade: 1000,
        custo_total_brl: 100,
      },
    });
    expect(res.statusCode).toBe(404);
  });

  it('404 cross-tenant: user B → POST mov na conta de tenant A', async () => {
    const a = await bootstrap();
    const tB = await createTestTenant();
    const uB = await createTestUser({ tenant_id: tB.id, role: 'admin' });
    const tokenB = await loginAndGetToken(app, uB.email, uB.passwordPlain);
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${a.contaId}/movimentacoes`,
      headers: { authorization: `Bearer ${tokenB}` },
      payload: {
        data_movimento: '2026-02-01',
        tipo: 'entrada_compra',
        quantidade: 1000,
        custo_total_brl: 100,
      },
    });
    expect(res.statusCode).toBe(404);
    // garante que a mov NÃO foi escrita
    const movs = await prismaBase.movimentacaoMilha.findMany({
      where: { conta_programa_id: a.contaId },
    });
    expect(movs).toHaveLength(0);
  });

  it('cpm_brl GENERATED: 2000 milhas / R$200 = 100,00 BRL/1000 milhas', async () => {
    const { token, contaId } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/movimentacoes`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        data_movimento: '2026-02-01',
        tipo: 'entrada_compra',
        quantidade: 2000,
        custo_total_brl: 200,
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().data.movimentacao.cpm_brl).toBe(100);
  });
});
