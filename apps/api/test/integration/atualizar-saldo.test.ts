/**
 * POST /api/v1/contas/:id/atualizar-saldo — integration (Plan 03-04).
 *
 * Cobertura:
 *   - 200 igual → conta.saldo_atualizado_em+proximo_lembrete_saldo + audit
 *     saldo_confirmado + lembrete saldo_mensal criado (disparar_em = data + 1m)
 *   - 400 SALDO_DIVERGENTE com envelope.data populado (diferenca,
 *     sugestao_ajuste); estado NÃO altera; audit saldo_divergencia_detectada
 *   - Pós ajuste manual via POST /movimentacoes (03-03) retornar a atualizar-
 *     saldo dá 200 igual
 *   - Idempotência: 2x atualizar-saldo NÃO duplica lembrete
 *   - Cross-tenant → 404
 *   - Body inválido (Zod) / CONTA_INATIVA / saldo 0 sem movs
 *   - Mi-#3 plan-check: data=31/jan → proximo_lembrete_saldo=28/fev (clamp)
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

async function lancarMov(
  token: string,
  contaId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const res = await app.inject({
    method: 'POST',
    url: `/api/v1/contas/${contaId}/movimentacoes`,
    headers: { authorization: `Bearer ${token}` },
    payload,
  });
  if (res.statusCode !== 201) {
    throw new Error(`lancarMov failed: ${res.statusCode} ${res.payload}`);
  }
}

describe('POST /api/v1/contas/:id/atualizar-saldo', () => {
  it('401 sem bearer', async () => {
    const { contaId } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/atualizar-saldo`,
      payload: { saldo_informado: 0, data: '2026-06-13' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('200 status:igual → atualiza conta + cria lembrete + audit saldo_confirmado', async () => {
    const { token, contaId, tenantId } = await bootstrap();
    // 3 entrada_compra de 1000 milhas → saldo = 3000.
    for (let i = 0; i < 3; i += 1) {
      await lancarMov(token, contaId, {
        data_movimento: '2026-06-01',
        tipo: 'entrada_compra',
        quantidade: 1000,
        custo_total_brl: 100,
      });
    }

    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/atualizar-saldo`,
      headers: { authorization: `Bearer ${token}` },
      payload: { saldo_informado: 3000, data: '2026-06-13' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.status).toBe('igual');
    expect(body.data.saldo_calculado).toBe(3000);
    expect(body.data.saldo_informado).toBe(3000);
    expect(body.data.saldo_atualizado_em).toBe('2026-06-13');
    expect(body.data.proximo_lembrete_saldo).toBe('2026-07-13');

    const conta = await prismaBase.contaPrograma.findUniqueOrThrow({
      where: { id: contaId },
    });
    expect(conta.saldo_atualizado_em?.toISOString().slice(0, 10)).toBe('2026-06-13');
    expect(conta.proximo_lembrete_saldo?.toISOString().slice(0, 10)).toBe('2026-07-13');

    const lembretes = await prismaBase.lembrete.findMany({
      where: {
        tenant_id: tenantId,
        tipo: 'saldo_mensal',
        entidade_id: contaId,
        deleted_at: null,
      },
    });
    expect(lembretes).toHaveLength(1);
    expect(lembretes[0].status).toBe('pendente');
    expect(lembretes[0].canal).toBe('painel');
    expect(lembretes[0].disparar_em.toISOString().slice(0, 10)).toBe('2026-07-13');

    const audit = await prismaBase.auditLog.findFirst({
      where: { tenant_id: tenantId, action: 'saldo_confirmado' },
    });
    expect(audit).not.toBeNull();
    expect(audit!.entity_id).toBe(contaId);
    const payload = audit!.payload as Record<string, unknown>;
    expect(payload.saldo).toBe(3000);
    expect(payload.data).toBe('2026-06-13');
  });

  it('400 SALDO_DIVERGENTE quando saldo_informado !== calculado; estado intacto + audit', async () => {
    const { token, contaId, tenantId } = await bootstrap();
    for (let i = 0; i < 3; i += 1) {
      await lancarMov(token, contaId, {
        data_movimento: '2026-06-01',
        tipo: 'entrada_compra',
        quantidade: 1000,
        custo_total_brl: 100,
      });
    }

    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/atualizar-saldo`,
      headers: { authorization: `Bearer ${token}` },
      payload: { saldo_informado: 2500, data: '2026-06-13' },
    });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.success).toBe(false);
    expect(body.errors[0].code).toBe('SALDO_DIVERGENTE');
    expect(body.errors[0].field).toBe('saldo_informado');
    // M-#4 plan-check: envelope.data populado mesmo com success:false.
    expect(body.data.saldo_calculado).toBe(3000);
    expect(body.data.saldo_informado).toBe(2500);
    expect(body.data.diferenca).toBe(-500);
    expect(body.data.sugestao_ajuste.tipo).toBe('ajuste_negativo');
    expect(body.data.sugestao_ajuste.quantidade).toBe(500);

    // Estado da conta NÃO altera.
    const conta = await prismaBase.contaPrograma.findUniqueOrThrow({
      where: { id: contaId },
    });
    expect(conta.saldo_atualizado_em).toBeNull();
    expect(conta.proximo_lembrete_saldo).toBeNull();

    // Nenhum lembrete criado.
    const lembCount = await prismaBase.lembrete.count({
      where: { tenant_id: tenantId, entidade_id: contaId, deleted_at: null },
    });
    expect(lembCount).toBe(0);

    // Audit registra a divergência.
    const audit = await prismaBase.auditLog.findFirst({
      where: { tenant_id: tenantId, action: 'saldo_divergencia_detectada' },
    });
    expect(audit).not.toBeNull();
    const payload = audit!.payload as Record<string, unknown>;
    expect(payload.saldo_calculado).toBe(3000);
    expect(payload.saldo_informado).toBe(2500);
    expect(payload.diferenca).toBe(-500);
  });

  it('400 SALDO_DIVERGENTE com saldo_informado > calculado → ajuste_positivo', async () => {
    const { token, contaId } = await bootstrap();
    await lancarMov(token, contaId, {
      data_movimento: '2026-06-01',
      tipo: 'entrada_compra',
      quantidade: 1000,
      custo_total_brl: 100,
    });

    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/atualizar-saldo`,
      headers: { authorization: `Bearer ${token}` },
      payload: { saldo_informado: 1500, data: '2026-06-13' },
    });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.data.diferenca).toBe(500);
    expect(body.data.sugestao_ajuste.tipo).toBe('ajuste_positivo');
    expect(body.data.sugestao_ajuste.quantidade).toBe(500);
  });

  it('após divergência + ajuste manual via POST /movimentacoes → retentar dá 200 igual', async () => {
    const { token, contaId, tenantId } = await bootstrap();
    for (let i = 0; i < 3; i += 1) {
      await lancarMov(token, contaId, {
        data_movimento: '2026-06-01',
        tipo: 'entrada_compra',
        quantidade: 1000,
        custo_total_brl: 100,
      });
    }

    // 1) Divergente (programa cobrou 500 que não foi contabilizado).
    const r1 = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/atualizar-saldo`,
      headers: { authorization: `Bearer ${token}` },
      payload: { saldo_informado: 2500, data: '2026-06-13' },
    });
    expect(r1.statusCode).toBe(400);

    // 2) Gestor lança ajuste_negativo via endpoint da 03-03.
    await lancarMov(token, contaId, {
      data_movimento: '2026-06-13',
      tipo: 'ajuste_negativo',
      quantidade: 500,
      descricao: 'Ajuste — programa cobrou taxa não contabilizada',
    });

    // 3) Retenta. Saldo agora bate.
    const r2 = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/atualizar-saldo`,
      headers: { authorization: `Bearer ${token}` },
      payload: { saldo_informado: 2500, data: '2026-06-13' },
    });
    expect(r2.statusCode).toBe(200);
    expect(r2.json().data.status).toBe('igual');

    const conta = await prismaBase.contaPrograma.findUniqueOrThrow({
      where: { id: contaId },
    });
    expect(conta.saldo_atualizado_em?.toISOString().slice(0, 10)).toBe('2026-06-13');

    // Audit deve ter as 3 ações: divergência + movimentacao_created + saldo_confirmado.
    const actions = await prismaBase.auditLog.findMany({
      where: { tenant_id: tenantId },
      orderBy: { created_at: 'asc' },
      select: { action: true },
    });
    const acts = actions.map((a) => a.action);
    expect(acts).toContain('saldo_divergencia_detectada');
    expect(acts).toContain('movimentacao_created');
    expect(acts).toContain('saldo_confirmado');
  });

  it('idempotência: 2x atualizar-saldo com mesmo valor → 1 lembrete (update, não create)', async () => {
    const { token, contaId, tenantId } = await bootstrap();
    await lancarMov(token, contaId, {
      data_movimento: '2026-06-01',
      tipo: 'entrada_compra',
      quantidade: 1000,
      custo_total_brl: 100,
    });

    const r1 = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/atualizar-saldo`,
      headers: { authorization: `Bearer ${token}` },
      payload: { saldo_informado: 1000, data: '2026-06-13' },
    });
    expect(r1.statusCode).toBe(200);

    const r2 = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/atualizar-saldo`,
      headers: { authorization: `Bearer ${token}` },
      payload: { saldo_informado: 1000, data: '2026-06-20' },
    });
    expect(r2.statusCode).toBe(200);

    const lembretes = await prismaBase.lembrete.findMany({
      where: {
        tenant_id: tenantId,
        tipo: 'saldo_mensal',
        entidade_id: contaId,
        deleted_at: null,
      },
    });
    // Não duplicou — upsert renovou o mesmo registro.
    expect(lembretes).toHaveLength(1);
    // disparar_em é da 2ª chamada (20/jun + 1m = 20/jul).
    expect(lembretes[0].disparar_em.toISOString().slice(0, 10)).toBe('2026-07-20');
  });

  it('clamp fim de mês (Mi-#3): data=2026-01-31 → proximo_lembrete_saldo=2026-02-28', async () => {
    const { token, contaId } = await bootstrap();
    // saldo zero — não precisa lançar mov; saldo_informado=0.
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/atualizar-saldo`,
      headers: { authorization: `Bearer ${token}` },
      payload: { saldo_informado: 0, data: '2026-01-31' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.proximo_lembrete_saldo).toBe('2026-02-28');

    const conta = await prismaBase.contaPrograma.findUniqueOrThrow({
      where: { id: contaId },
    });
    expect(conta.proximo_lembrete_saldo?.toISOString().slice(0, 10)).toBe('2026-02-28');
  });

  it('200 igual quando conta sem nenhuma movimentação + saldo_informado=0', async () => {
    const { token, contaId } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/atualizar-saldo`,
      headers: { authorization: `Bearer ${token}` },
      payload: { saldo_informado: 0, data: '2026-06-13' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.status).toBe('igual');
    expect(res.json().data.saldo_calculado).toBe(0);
  });

  it('404 cross-tenant: user de tenant B → conta de tenant A não existe', async () => {
    const a = await bootstrap();

    const tB = await createTestTenant();
    const uB = await createTestUser({ tenant_id: tB.id, role: 'admin' });
    const tokenB = await loginAndGetToken(app, uB.email, uB.passwordPlain);

    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${a.contaId}/atualizar-saldo`,
      headers: { authorization: `Bearer ${tokenB}` },
      payload: { saldo_informado: 0, data: '2026-06-13' },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().errors[0].code).toBe('NOT_FOUND');
  });

  it('404 conta inexistente', async () => {
    const { token } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/00000000-0000-0000-0000-000000000000/atualizar-saldo`,
      headers: { authorization: `Bearer ${token}` },
      payload: { saldo_informado: 0, data: '2026-06-13' },
    });
    expect(res.statusCode).toBe(404);
  });

  it('400 CONTA_INATIVA quando conta está inativa', async () => {
    const { token, contaId } = await bootstrap();
    // Marca como inativa via PATCH.
    await app.inject({
      method: 'PATCH',
      url: `/api/v1/contas/${contaId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { status: 'inativa' },
    });
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/atualizar-saldo`,
      headers: { authorization: `Bearer ${token}` },
      payload: { saldo_informado: 0, data: '2026-06-13' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().errors[0].code).toBe('CONTA_INATIVA');
  });

  it('400 Zod multi-error quando body inválido (saldo negativo + data inválida)', async () => {
    const { token, contaId } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/atualizar-saldo`,
      headers: { authorization: `Bearer ${token}` },
      payload: { saldo_informado: -100, data: 'not-a-date' },
    });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.success).toBe(false);
    expect(body.errors.length).toBeGreaterThanOrEqual(2);
    const fields = body.errors.map((e: { field?: string }) => e.field);
    expect(fields).toContain('saldo_informado');
    expect(fields).toContain('data');
  });
});
