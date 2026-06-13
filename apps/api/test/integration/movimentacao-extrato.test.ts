/**
 * GET /api/v1/contas/:id/extrato — integration (Plan 03-03).
 *
 * Cobertura:
 *   - Paginação default (page=1, pageSize=20) e custom.
 *   - max pageSize = 100 (coerce).
 *   - Filtro por tipo (manual + tipo reservado p/ extrato).
 *   - Filtro por janela from/to.
 *   - Ordenação: data_movimento DESC, created_at DESC.
 *   - meta: total + saldo + cpm_medio_brl bate com view.
 *   - 404 conta inexistente / cross-tenant.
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

async function seedExtrato(
  token: string,
  contaId: string,
  tenantId: string,
  userId: string,
): Promise<void> {
  // 3 entrada_compra (datas escalonadas)
  for (const [data, qtd, custo] of [
    ['2026-01-01', 1000, 100],
    ['2026-01-15', 2000, 200],
    ['2026-02-01', 500, 50],
  ] as const) {
    await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/movimentacoes`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        data_movimento: data,
        tipo: 'entrada_compra',
        quantidade: qtd,
        custo_total_brl: custo,
      },
    });
  }
  // 2 ajuste_positivo
  await app.inject({
    method: 'POST',
    url: `/api/v1/contas/${contaId}/movimentacoes`,
    headers: { authorization: `Bearer ${token}` },
    payload: {
      data_movimento: '2026-01-20',
      tipo: 'ajuste_positivo',
      quantidade: 100,
      descricao: 'ajuste 1',
    },
  });
  await app.inject({
    method: 'POST',
    url: `/api/v1/contas/${contaId}/movimentacoes`,
    headers: { authorization: `Bearer ${token}` },
    payload: {
      data_movimento: '2026-02-05',
      tipo: 'ajuste_positivo',
      quantidade: 50,
      descricao: 'ajuste 2',
    },
  });
  // 1 ajuste_negativo
  await app.inject({
    method: 'POST',
    url: `/api/v1/contas/${contaId}/movimentacoes`,
    headers: { authorization: `Bearer ${token}` },
    payload: {
      data_movimento: '2026-02-10',
      tipo: 'ajuste_negativo',
      quantidade: 300,
      descricao: 'ajuste neg',
    },
  });
  // 1 saida_emissao injetada direto (reservada — não passa pela API)
  await prismaBase.movimentacaoMilha.create({
    data: {
      tenant_id: tenantId,
      conta_programa_id: contaId,
      data_movimento: new Date('2026-02-15'),
      tipo: 'saida_emissao',
      quantidade: 800n,
      sinal: -1,
      custo_total_brl: '0',
      created_by: userId,
      updated_by: userId,
    },
  });
}

describe('GET /api/v1/contas/:id/extrato', () => {
  it('200 vazio com meta saldo=0', async () => {
    const { token, contaId } = await bootstrap();
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/${contaId}/extrato`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(data.items).toEqual([]);
    expect(data.meta).toEqual({
      total: 0,
      page: 1,
      pageSize: 20,
      saldo: 0,
      cpm_medio_brl: 0,
      custo_acumulado_entradas_brl: 0,
      milhas_acumuladas_entradas: 0,
    });
  });

  it('200 lista 7 movs ordenadas por data DESC, created_at DESC', async () => {
    const { token, contaId, tenantId, userId } = await bootstrap();
    await seedExtrato(token, contaId, tenantId, userId);
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/${contaId}/extrato`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(data.meta.total).toBe(7);
    expect(data.items).toHaveLength(7);
    // primeira é a mais recente (2026-02-15 saida_emissao)
    expect(data.items[0].data_movimento).toBe('2026-02-15');
    expect(data.items[0].tipo).toBe('saida_emissao');
    // última (item[6]) é a mais antiga (2026-01-01)
    expect(data.items[6].data_movimento).toBe('2026-01-01');
  });

  it('paginação: pageSize=3 + page=2 retorna terça-quinta movs', async () => {
    const { token, contaId, tenantId, userId } = await bootstrap();
    await seedExtrato(token, contaId, tenantId, userId);
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/${contaId}/extrato?page=2&pageSize=3`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(data.items).toHaveLength(3);
    expect(data.meta.page).toBe(2);
    expect(data.meta.pageSize).toBe(3);
    expect(data.meta.total).toBe(7);
  });

  it('pageSize=200 é cap=100 — mas Zod max(100) → coerce válido sem rejeitar 100', async () => {
    const { token, contaId, tenantId, userId } = await bootstrap();
    await seedExtrato(token, contaId, tenantId, userId);
    // pageSize=200 viola max(100) → 400 Zod (defesa: cliente passa máx 100).
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/${contaId}/extrato?pageSize=200`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(400);
    // pageSize=100 OK
    const ok = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/${contaId}/extrato?pageSize=100`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().data.meta.pageSize).toBe(100);
  });

  it('filtro por tipo=entrada_compra retorna 3 items', async () => {
    const { token, contaId, tenantId, userId } = await bootstrap();
    await seedExtrato(token, contaId, tenantId, userId);
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/${contaId}/extrato?tipo=entrada_compra`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(data.meta.total).toBe(3);
    for (const m of data.items) expect(m.tipo).toBe('entrada_compra');
  });

  it('filtro por tipo=saida_emissao (reservado) retorna 1 item', async () => {
    const { token, contaId, tenantId, userId } = await bootstrap();
    await seedExtrato(token, contaId, tenantId, userId);
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/${contaId}/extrato?tipo=saida_emissao`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.meta.total).toBe(1);
  });

  it('filtro por from/to limita janela', async () => {
    const { token, contaId, tenantId, userId } = await bootstrap();
    await seedExtrato(token, contaId, tenantId, userId);
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/${contaId}/extrato?from=2026-02-01&to=2026-02-10`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    // 2026-02-01 (entrada), 2026-02-05 (ajuste_pos), 2026-02-10 (ajuste_neg)
    expect(data.meta.total).toBe(3);
    for (const m of data.items) {
      expect(m.data_movimento >= '2026-02-01' && m.data_movimento <= '2026-02-10').toBe(true);
    }
  });

  it('meta.saldo + cpm_medio_brl bate com view (independente do filtro)', async () => {
    const { token, contaId, tenantId, userId } = await bootstrap();
    await seedExtrato(token, contaId, tenantId, userId);
    // saldo = entradas (1000+2000+500+100+50=3650) - ajuste_neg(300) - saida_emissao(800)
    //       = 3650 - 300 - 800 = 2550
    // entradas+CPM: custo=350 / milhas=3500 * 1000 = 100
    // (entradas: 3 entrada_compra + 2 ajuste_positivo; ajustes têm custo=0 e diluem
    //  → custo total entradas = 100+200+50+0+0 = 350; milhas entradas = 1000+2000+500+100+50 = 3650)
    // Recalculando: cpm = (350/3650)*1000 ≈ 95.8904
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/${contaId}/extrato?tipo=entrada_compra`,
      headers: { authorization: `Bearer ${token}` },
    });
    const meta = res.json().data.meta;
    // Saldo da CONTA (não do filtro): 3650 - 300 - 800 = 2550
    expect(meta.saldo).toBe(2550);
    expect(meta.milhas_acumuladas_entradas).toBe(3650);
    expect(meta.custo_acumulado_entradas_brl).toBe(350);
    expect(meta.cpm_medio_brl).toBeCloseTo((350 / 3650) * 1000, 3);
  });

  it('404 quando conta inexistente', async () => {
    const { token } = await bootstrap();
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/00000000-0000-0000-0000-000000000000/extrato`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(404);
  });

  it('404 cross-tenant', async () => {
    const a = await bootstrap();
    const tB = await createTestTenant();
    const uB = await createTestUser({ tenant_id: tB.id, role: 'admin' });
    const tokenB = await loginAndGetToken(app, uB.email, uB.passwordPlain);
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/${a.contaId}/extrato`,
      headers: { authorization: `Bearer ${tokenB}` },
    });
    expect(res.statusCode).toBe(404);
  });
});
