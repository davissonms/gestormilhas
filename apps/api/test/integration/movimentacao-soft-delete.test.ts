/**
 * DELETE /api/v1/movimentacoes/:id — integration (Plan 03-03).
 *
 * Cobertura:
 *   - motivo obrigatório (ausente / vazio / curto → 400 MOTIVO_REQUIRED).
 *   - soft-delete grava deleted_at + motivo_exclusao.
 *   - audit row com payload.motivo.
 *   - saldo recalcula após soft-delete (consulta v_saldo_conta via /extrato meta).
 *   - cross-tenant → 404, mov não tocada.
 *   - mov já deletada → 404.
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
  return { tenantId: t.id, userId: u.id, token, contaId: c.json().data.conta.id };
}

async function lancarEntrada(opts: {
  token: string;
  contaId: string;
  qtd: number;
  custo: number;
  data?: string;
}): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: `/api/v1/contas/${opts.contaId}/movimentacoes`,
    headers: { authorization: `Bearer ${opts.token}` },
    payload: {
      data_movimento: opts.data ?? '2026-02-01',
      tipo: 'entrada_compra',
      quantidade: opts.qtd,
      custo_total_brl: opts.custo,
    },
  });
  if (res.statusCode !== 201) throw new Error(`lancar failed: ${res.payload}`);
  return res.json().data.movimentacao.id;
}

describe('DELETE /api/v1/movimentacoes/:id', () => {
  it('200 happy path: soft-delete + motivo_exclusao + audit', async () => {
    const { token, contaId, tenantId } = await bootstrap();
    const movId = await lancarEntrada({ token, contaId, qtd: 1000, custo: 100 });
    const del = await app.inject({
      method: 'DELETE',
      url: `/api/v1/movimentacoes/${movId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { motivo: 'erro de lançamento corrigido pelo gestor' },
    });
    expect(del.statusCode).toBe(200);
    expect(del.json().data.archived).toBe(true);

    const row = await prismaBase.movimentacaoMilha.findFirst({
      where: { id: movId, tenant_id: tenantId },
    });
    expect(row!.deleted_at).not.toBeNull();
    expect(row!.motivo_exclusao).toBe('erro de lançamento corrigido pelo gestor');

    const audit = await prismaBase.auditLog.findFirst({
      where: { tenant_id: tenantId, action: 'movimentacao_archived' },
    });
    expect(audit).not.toBeNull();
    expect(audit!.entity_id).toBe(movId);
    const payload = audit!.payload as Record<string, unknown>;
    expect(payload.motivo).toBe('erro de lançamento corrigido pelo gestor');
    expect(payload.quantidade_original).toBe('1000');
  });

  it('400 MOTIVO_REQUIRED quando body sem motivo', async () => {
    const { token, contaId } = await bootstrap();
    const movId = await lancarEntrada({ token, contaId, qtd: 1000, custo: 100 });
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/movimentacoes/${movId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: {},
    });
    expect(res.statusCode).toBe(400);
  });

  it('400 MOTIVO_REQUIRED quando motivo < 10 chars', async () => {
    const { token, contaId } = await bootstrap();
    const movId = await lancarEntrada({ token, contaId, qtd: 1000, custo: 100 });
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/movimentacoes/${movId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { motivo: 'curto' },
    });
    expect(res.statusCode).toBe(400);
    const errs = res.json().errors;
    expect(errs.some((e: any) => e.code === 'MOTIVO_REQUIRED')).toBe(true);
  });

  it('400 quando motivo string vazia', async () => {
    const { token, contaId } = await bootstrap();
    const movId = await lancarEntrada({ token, contaId, qtd: 1000, custo: 100 });
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/movimentacoes/${movId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { motivo: '   ' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('404 quando mov já deletada', async () => {
    const { token, contaId } = await bootstrap();
    const movId = await lancarEntrada({ token, contaId, qtd: 1000, custo: 100 });
    await app.inject({
      method: 'DELETE',
      url: `/api/v1/movimentacoes/${movId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { motivo: 'primeira deleção válida' },
    });
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/movimentacoes/${movId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { motivo: 'segunda tentativa redundante' },
    });
    expect(res.statusCode).toBe(404);
  });

  it('404 cross-tenant + mov não tocada', async () => {
    const { token, contaId } = await bootstrap();
    const movId = await lancarEntrada({ token, contaId, qtd: 1000, custo: 100 });
    const tB = await createTestTenant();
    const uB = await createTestUser({ tenant_id: tB.id, role: 'admin' });
    const tokenB = await loginAndGetToken(app, uB.email, uB.passwordPlain);
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/movimentacoes/${movId}`,
      headers: { authorization: `Bearer ${tokenB}` },
      payload: { motivo: 'tentando deletar mov alheia' },
    });
    expect(res.statusCode).toBe(404);
    const row = await prismaBase.movimentacaoMilha.findFirst({ where: { id: movId } });
    expect(row!.deleted_at).toBeNull();
  });

  it('saldo recalcula após soft-delete (view auto-atualiza)', async () => {
    const { token, contaId } = await bootstrap();
    const movId1 = await lancarEntrada({ token, contaId, qtd: 1000, custo: 100 });
    await lancarEntrada({ token, contaId, qtd: 1000, custo: 100, data: '2026-02-02' });
    // saldo inicial = 2000
    const before = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/${contaId}/extrato`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(before.json().data.meta.saldo).toBe(2000);

    // soft-delete mov1
    await app.inject({
      method: 'DELETE',
      url: `/api/v1/movimentacoes/${movId1}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { motivo: 'corrigindo lançamento duplicado' },
    });

    const after = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/${contaId}/extrato`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(after.json().data.meta.saldo).toBe(1000);
    expect(after.json().data.meta.total).toBe(1); // mov soft-deletada some do extrato
  });
});
