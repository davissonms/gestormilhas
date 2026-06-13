/**
 * v_saldo_conta — prova matemática do saldo (Plan 03-03, D-25 + LC-07).
 *
 * Casos:
 *   1. Soma básica: 5 entradas + 2 saídas → saldo = SUM(quantidade*sinal).
 *   2. Soft-delete recalcula automaticamente (próxima leitura da view).
 *   3. Isolamento LC-07: 2 contas do mesmo cliente, mesmo tenant → saldos
 *      diferentes; nenhum endpoint agrega cross-conta (auditado por inspeção
 *      do código fonte + ausência de SUM cross-conta).
 *   4. quantidade=0 (via $queryRaw bypass) → cpm_brl=NULL (NULLIF defesa).
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

interface SaldoRow {
  conta_programa_id: string;
  saldo: bigint;
  custo_acumulado_entradas: { toString(): string } | null;
  milhas_acumuladas_entradas: bigint;
}

async function readView(contaId: string): Promise<SaldoRow | null> {
  const rows = await prismaBase.$queryRaw<SaldoRow[]>`
    SELECT conta_programa_id, saldo, custo_acumulado_entradas, milhas_acumuladas_entradas
      FROM v_saldo_conta
     WHERE conta_programa_id = ${contaId}::uuid
  `;
  return rows[0] ?? null;
}

async function setupConta(): Promise<{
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

describe('v_saldo_conta — prova matemática do saldo', () => {
  it('Caso 1: 5 entradas + 2 saídas → saldo = SUM(quantidade*sinal)', async () => {
    const { token, contaId, tenantId, userId } = await setupConta();
    // 5 entradas via API: 1000, 500, 2000, 100, 50 = 3650
    for (const [data, qtd] of [
      ['2026-02-01', 1000],
      ['2026-02-02', 500],
      ['2026-02-03', 2000],
      ['2026-02-04', 100],
      ['2026-02-05', 50],
    ] as const) {
      const r = await app.inject({
        method: 'POST',
        url: `/api/v1/contas/${contaId}/movimentacoes`,
        headers: { authorization: `Bearer ${token}` },
        payload: {
          data_movimento: data,
          tipo: 'entrada_compra',
          quantidade: qtd,
          custo_total_brl: qtd * 0.05, // só pra ter custo
        },
      });
      expect(r.statusCode).toBe(201);
    }
    // 2 saídas via prismaBase direto (saida_emissao reservada — Fase 4)
    for (const [data, qtd] of [
      ['2026-02-06', 300],
      ['2026-02-07', 200],
    ] as const) {
      await prismaBase.movimentacaoMilha.create({
        data: {
          tenant_id: tenantId,
          conta_programa_id: contaId,
          data_movimento: new Date(data),
          tipo: 'saida_emissao',
          quantidade: BigInt(qtd),
          sinal: -1,
          custo_total_brl: '0',
          created_by: userId,
          updated_by: userId,
        },
      });
    }
    // saldo esperado = (1000+500+2000+100+50) - (300+200) = 3650 - 500 = 3150
    const row = await readView(contaId);
    expect(row).not.toBeNull();
    expect(Number(row!.saldo)).toBe(3150);
    expect(Number(row!.milhas_acumuladas_entradas)).toBe(3650);
  });

  it('Caso 2: soft-delete de 1 entrada recalcula o saldo na view', async () => {
    const { token, contaId } = await setupConta();
    const ids: string[] = [];
    for (const qtd of [1000, 2000, 500]) {
      const r = await app.inject({
        method: 'POST',
        url: `/api/v1/contas/${contaId}/movimentacoes`,
        headers: { authorization: `Bearer ${token}` },
        payload: {
          data_movimento: '2026-02-01',
          tipo: 'entrada_compra',
          quantidade: qtd,
          custo_total_brl: 10,
        },
      });
      ids.push(r.json().data.movimentacao.id);
    }
    const before = await readView(contaId);
    expect(Number(before!.saldo)).toBe(3500);

    // soft-delete a mov de 2000
    await app.inject({
      method: 'DELETE',
      url: `/api/v1/movimentacoes/${ids[1]}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { motivo: 'lançamento duplicado em correção' },
    });

    const after = await readView(contaId);
    expect(Number(after!.saldo)).toBe(1500); // 3500 - 2000
    expect(Number(after!.milhas_acumuladas_entradas)).toBe(1500);
  });

  it('Caso 3 LC-07: 2 contas do mesmo cliente → saldos isolados; nenhum endpoint agrega', async () => {
    const { token, clienteId } = await setupConta();
    // cria conta B no mesmo cliente
    const b = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
      payload: { programa: 'Livelo', tipo_programa: 'banco' },
    });
    const contaBId = b.json().data.conta.id;
    const listRes = await app.inject({
      method: 'GET',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
    });
    const items = listRes.json().data.items;
    const contaA = items.find((c: any) => c.programa === 'Smiles');
    const contaAId = contaA.id;

    // Lança 3×1000 em A, 1×5000 em B (via API).
    for (let i = 0; i < 3; i++) {
      await app.inject({
        method: 'POST',
        url: `/api/v1/contas/${contaAId}/movimentacoes`,
        headers: { authorization: `Bearer ${token}` },
        payload: {
          data_movimento: '2026-02-01',
          tipo: 'entrada_compra',
          quantidade: 1000,
          custo_total_brl: 50,
        },
      });
    }
    await app.inject({
      method: 'POST',
      url: `/api/v1/contas/${contaBId}/movimentacoes`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        data_movimento: '2026-02-01',
        tipo: 'entrada_compra',
        quantidade: 5000,
        custo_total_brl: 100,
      },
    });

    const getA = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/${contaAId}`,
      headers: { authorization: `Bearer ${token}` },
    });
    const getB = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/${contaBId}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(getA.json().data.conta.saldo.saldo).toBe(3000);
    expect(getB.json().data.conta.saldo.saldo).toBe(5000);

    // Endpoints da listagem trazem items separados — sem campo "saldo_total".
    const listAgain = await app.inject({
      method: 'GET',
      url: `/api/v1/clientes/${clienteId}/contas`,
      headers: { authorization: `Bearer ${token}` },
    });
    const list = listAgain.json().data;
    expect(list.items).toHaveLength(2);
    expect(list).not.toHaveProperty('saldo_total');
    expect(list).not.toHaveProperty('saldo_consolidado');
    expect(list.items.map((c: any) => c.saldo.saldo).sort()).toEqual([3000, 5000]);

    // Auditoria estática: source files NÃO contêm SUM cross-conta.
    const contasSrc = readFileSync(
      resolve(__dirname, '../../src/services/contas.ts'),
      'utf8',
    );
    const movSrc = readFileSync(
      resolve(__dirname, '../../src/services/movimentacoes.ts'),
      'utf8',
    );
    // Nenhum SUM agregando cross-conta deve existir.
    expect(contasSrc).not.toMatch(/SUM\([^)]*cliente_id/i);
    expect(movSrc).not.toMatch(/SUM\([^)]*cliente_id/i);
    expect(contasSrc).not.toMatch(/saldo_total/);
    expect(movSrc).not.toMatch(/saldo_total/);
  });

  it('Caso 4: quantidade=0 via raw bypass → cpm_brl=NULL (NULLIF defesa)', async () => {
    const { tenantId, contaId, userId } = await setupConta();
    // Zod barra quantidade=0 no path manual. Inserimos via prismaBase direto
    // para provar que a coluna GENERATED com NULLIF(quantidade,0) não divide por zero.
    await prismaBase.movimentacaoMilha.create({
      data: {
        tenant_id: tenantId,
        conta_programa_id: contaId,
        data_movimento: new Date('2026-02-01'),
        tipo: 'entrada_bonus',
        quantidade: 0n,
        sinal: 1,
        custo_total_brl: '100',
        created_by: userId,
        updated_by: userId,
      },
    });
    const rows = await prismaBase.$queryRaw<{ cpm_brl: unknown }[]>`
      SELECT cpm_brl FROM movimentacao_milha
       WHERE conta_programa_id = ${contaId}::uuid AND quantidade = 0::bigint
    `;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.cpm_brl).toBeNull();
  });
});
