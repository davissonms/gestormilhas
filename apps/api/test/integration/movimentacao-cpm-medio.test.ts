/**
 * CPM médio — prova matemática ponderada (Plan 03-03, D-14 + LC-05).
 *
 * CPM médio = SUM(custo entradas) / SUM(milhas entradas) * 1000
 *  - Saídas NÃO alteram CPM (não entram no SUM).
 *  - Entradas com custo=0 DILUEM o CPM (numerador estagna, denominador cresce).
 *  - Ajuste_negativo é saída (sinal=-1) → não entra no CPM.
 *  - Soft-delete de entrada recalcula CPM imediatamente.
 *  - Coluna cpm_brl (GENERATED) por linha é (custo/qtd)*1000 — não aceita INSERT explícito.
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

async function setupConta(): Promise<{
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

async function metaSaldo(token: string, contaId: string): Promise<{
  saldo: number;
  cpm_medio_brl: number;
  custo_acumulado_entradas_brl: number;
  milhas_acumuladas_entradas: number;
}> {
  const res = await app.inject({
    method: 'GET',
    url: `/api/v1/contas/${contaId}/extrato`,
    headers: { authorization: `Bearer ${token}` },
  });
  expect(res.statusCode).toBe(200);
  return res.json().data.meta;
}

async function lancarEntrada(opts: {
  token: string;
  contaId: string;
  qtd: number;
  custo: number;
  data: string;
}): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: `/api/v1/contas/${opts.contaId}/movimentacoes`,
    headers: { authorization: `Bearer ${opts.token}` },
    payload: {
      data_movimento: opts.data,
      tipo: 'entrada_compra',
      quantidade: opts.qtd,
      custo_total_brl: opts.custo,
    },
  });
  if (res.statusCode !== 201) throw new Error(`lancar failed: ${res.payload}`);
  return res.json().data.movimentacao.id;
}

describe('CPM médio — prova ponderada (D-14, LC-05)', () => {
  it('CPM ponderado clássico: (1000@100, 2000@200, 5000@500) → CPM=100', async () => {
    const { token, contaId } = await setupConta();
    // entradas: 1000@100, 2000@200, 5000@500
    // CPM = (100+200+500)*1000 / (1000+2000+5000) = 800000/8000 = 100
    await lancarEntrada({ token, contaId, qtd: 1000, custo: 100, data: '2026-02-01' });
    await lancarEntrada({ token, contaId, qtd: 2000, custo: 200, data: '2026-02-02' });
    await lancarEntrada({ token, contaId, qtd: 5000, custo: 500, data: '2026-02-03' });
    const meta = await metaSaldo(token, contaId);
    expect(meta.saldo).toBe(8000);
    expect(meta.custo_acumulado_entradas_brl).toBe(800);
    expect(meta.milhas_acumuladas_entradas).toBe(8000);
    expect(meta.cpm_medio_brl).toBeCloseTo(100, 4);
  });

  it('saída (saida_emissao via raw) NÃO altera CPM', async () => {
    const { token, contaId, tenantId, userId } = await setupConta();
    await lancarEntrada({ token, contaId, qtd: 1000, custo: 100, data: '2026-02-01' });
    await lancarEntrada({ token, contaId, qtd: 2000, custo: 200, data: '2026-02-02' });
    const before = await metaSaldo(token, contaId);
    expect(before.cpm_medio_brl).toBeCloseTo(100, 4); // 300/3000*1000=100

    // saída de 500 (via raw — saida_emissao reservada)
    await prismaBase.movimentacaoMilha.create({
      data: {
        tenant_id: tenantId,
        conta_programa_id: contaId,
        data_movimento: new Date('2026-02-03'),
        tipo: 'saida_emissao',
        quantidade: 500n,
        sinal: -1,
        custo_total_brl: '0',
        created_by: userId,
        updated_by: userId,
      },
    });

    const after = await metaSaldo(token, contaId);
    expect(after.saldo).toBe(2500); // 3000 - 500
    expect(after.cpm_medio_brl).toBeCloseTo(100, 4); // INALTERADO
    expect(after.custo_acumulado_entradas_brl).toBe(300);
    expect(after.milhas_acumuladas_entradas).toBe(3000);
  });

  it('entrada com custo=0 DILUI o CPM (bônus barateia milheiro)', async () => {
    const { token, contaId, tenantId, userId } = await setupConta();
    await lancarEntrada({ token, contaId, qtd: 1000, custo: 100, data: '2026-02-01' });
    const before = await metaSaldo(token, contaId);
    expect(before.cpm_medio_brl).toBeCloseTo(100, 4); // 100/1000*1000=100

    // Entrada de bônus 1000 milhas SEM custo (via raw — entrada_bonus reservada Fase 5).
    await prismaBase.movimentacaoMilha.create({
      data: {
        tenant_id: tenantId,
        conta_programa_id: contaId,
        data_movimento: new Date('2026-02-02'),
        tipo: 'entrada_bonus',
        quantidade: 1000n,
        sinal: 1,
        custo_total_brl: '0',
        created_by: userId,
        updated_by: userId,
      },
    });
    const after = await metaSaldo(token, contaId);
    // CPM = 100 / 2000 * 1000 = 50 (DILUÍDO)
    expect(after.cpm_medio_brl).toBeCloseTo(50, 4);
    expect(after.milhas_acumuladas_entradas).toBe(2000);
    expect(after.custo_acumulado_entradas_brl).toBe(100);
  });

  it('ajuste_negativo (sinal=-1) NÃO altera CPM', async () => {
    const { token, contaId } = await setupConta();
    await lancarEntrada({ token, contaId, qtd: 1000, custo: 100, data: '2026-02-01' });
    await lancarEntrada({ token, contaId, qtd: 2000, custo: 200, data: '2026-02-02' });
    const before = await metaSaldo(token, contaId);
    expect(before.cpm_medio_brl).toBeCloseTo(100, 4);

    await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/movimentacoes`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        data_movimento: '2026-02-03',
        tipo: 'ajuste_negativo',
        quantidade: 200,
        descricao: 'ajuste para abater erro',
      },
    });
    const after = await metaSaldo(token, contaId);
    expect(after.saldo).toBe(2800);
    expect(after.cpm_medio_brl).toBeCloseTo(100, 4); // INALTERADO
  });

  it('ajuste_positivo (sinal=+1) com custo=0 DILUI CPM', async () => {
    const { token, contaId } = await setupConta();
    await lancarEntrada({ token, contaId, qtd: 1000, custo: 100, data: '2026-02-01' });
    // CPM antes = 100
    await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaId}/movimentacoes`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        data_movimento: '2026-02-02',
        tipo: 'ajuste_positivo',
        quantidade: 1000,
        descricao: 'corrigindo subnotificação',
        // sem custo_total_brl → default 0
      },
    });
    const meta = await metaSaldo(token, contaId);
    // CPM = 100 / 2000 * 1000 = 50
    expect(meta.cpm_medio_brl).toBeCloseTo(50, 4);
  });

  it('soft-delete de entrada recalcula CPM (numerador + denominador caem)', async () => {
    const { token, contaId } = await setupConta();
    const id1 = await lancarEntrada({ token, contaId, qtd: 1000, custo: 100, data: '2026-02-01' });
    await lancarEntrada({ token, contaId, qtd: 2000, custo: 600, data: '2026-02-02' });
    // CPM = (100+600)/3000*1000 = 233.3333...
    const before = await metaSaldo(token, contaId);
    expect(before.cpm_medio_brl).toBeCloseTo((700 / 3000) * 1000, 3);

    await app.inject({
      method: 'DELETE',
      url: `/api/v1/movimentacoes/${id1}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { motivo: 'corrigindo lançamento errado' },
    });

    const after = await metaSaldo(token, contaId);
    // sobrou: 2000 milhas @ R$600 → CPM = 600/2000*1000 = 300
    expect(after.cpm_medio_brl).toBeCloseTo(300, 4);
    expect(after.milhas_acumuladas_entradas).toBe(2000);
    expect(after.custo_acumulado_entradas_brl).toBe(600);
  });

  it('cpm_brl por linha = (custo/qtd)*1000 (coluna GENERATED)', async () => {
    const { token, contaId } = await setupConta();
    await lancarEntrada({ token, contaId, qtd: 1000, custo: 100, data: '2026-02-01' });
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/${contaId}/extrato`,
      headers: { authorization: `Bearer ${token}` },
    });
    const item = res.json().data.items[0];
    expect(item.cpm_brl).toBe(100); // (100/1000)*1000
  });

  it('INSERT explícito em cpm_brl falha — Postgres 428C9 (generated column)', async () => {
    const { tenantId, contaId, userId } = await setupConta();
    // Postgres rejeita escrita em coluna GENERATED. Garantia inegociável da fonte de verdade.
    await expect(
      prismaBase.$executeRawUnsafe(
        `INSERT INTO movimentacao_milha
           (tenant_id, conta_programa_id, data_movimento, tipo, quantidade, sinal,
            custo_total_brl, cpm_brl, created_by, updated_by)
         VALUES ($1::uuid, $2::uuid, '2026-02-01'::date, 'entrada_compra',
                 1000::bigint, 1, 100, 999.9999, $3::uuid, $3::uuid)`,
        tenantId,
        contaId,
        userId,
      ),
    ).rejects.toThrow(/generated column|428C9/i);
  });
});
