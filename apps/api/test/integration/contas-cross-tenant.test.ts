/**
 * Cross-tenant isolation para /api/v1/contas (Plan 03-02).
 *
 * Confirma:
 *   - User B nunca vê contas/clientes/saldos de tenant A (404, não 403);
 *   - queryViewSaldosByContaIds com tenant B + id de A → Map vazia (JOIN filtra);
 *   - v_saldo_conta crua NÃO filtra — comprova que isolamento é responsabilidade do JOIN.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { runWithContext } from '../../src/middleware/request-context.js';
import { buildApp } from '../../src/app.js';
import { prismaBase } from '../../src/lib/prisma.js';
import { resetDb } from '../helpers/test-db.js';
import {
  createTestTenant,
  createTestUser,
  createTestCliente,
  loginAndGetToken,
} from '../helpers/factories.js';
import { queryViewSaldosByContaIds } from '../../src/services/contas.js';

let app: FastifyInstance;

beforeEach(async () => {
  await resetDb();
  app = await buildApp({ loggerOptions: false });
  await app.ready();
});

afterAll(async () => {
  await prismaBase.$disconnect();
});

async function buildTwoTenants() {
  const tA = await createTestTenant();
  const tB = await createTestTenant();
  const uA = await createTestUser({ tenant_id: tA.id, role: 'admin' });
  const uB = await createTestUser({ tenant_id: tB.id, role: 'admin' });
  const cA = await createTestCliente({ tenant_id: tA.id, created_by: uA.id });
  const tokenA = await loginAndGetToken(app, uA.email, uA.passwordPlain);
  const tokenB = await loginAndGetToken(app, uB.email, uB.passwordPlain);
  // Conta + mov no tenant A
  const conta = await prismaBase.contaPrograma.create({
    data: {
      tenant_id: tA.id,
      cliente_id: cA.id,
      programa: 'Smiles',
      tipo_programa: 'aereo',
      numero_conta: 'SMI-A',
      created_by: uA.id,
      updated_by: uA.id,
    },
  });
  await prismaBase.movimentacaoMilha.create({
    data: {
      tenant_id: tA.id,
      conta_programa_id: conta.id,
      data_movimento: new Date('2026-02-01'),
      tipo: 'entrada_compra',
      quantidade: 1000n,
      sinal: 1,
      custo_total_brl: '25.00',
      created_by: uA.id,
      updated_by: uA.id,
    },
  });
  return {
    tenantA: tA.id,
    tenantB: tB.id,
    clienteA: cA.id,
    contaA: conta.id,
    tokenA,
    tokenB,
  };
}

describe('Cross-tenant isolation — /contas', () => {
  it('User B → GET /contas/:idDoTenantA → 404', async () => {
    const ctx = await buildTwoTenants();
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/contas/${ctx.contaA}`,
      headers: { authorization: `Bearer ${ctx.tokenB}` },
    });
    expect(res.statusCode).toBe(404);
  });

  it('User B → GET /clientes/:idDoTenantA/contas → 404 (cliente "não existe" para B)', async () => {
    const ctx = await buildTwoTenants();
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/clientes/${ctx.clienteA}/contas`,
      headers: { authorization: `Bearer ${ctx.tokenB}` },
    });
    expect(res.statusCode).toBe(404);
  });

  it('User B → POST /clientes/:idDoTenantA/contas → 404', async () => {
    const ctx = await buildTwoTenants();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${ctx.clienteA}/contas`,
      headers: { authorization: `Bearer ${ctx.tokenB}` },
      payload: { programa: 'Smiles', tipo_programa: 'aereo' },
    });
    expect(res.statusCode).toBe(404);
  });

  it('User B → PATCH /contas/:idDoTenantA → 404', async () => {
    const ctx = await buildTwoTenants();
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/contas/${ctx.contaA}`,
      headers: { authorization: `Bearer ${ctx.tokenB}` },
      payload: { status: 'inativa' },
    });
    expect(res.statusCode).toBe(404);

    // Confirma que conta NÃO mudou
    const row = await prismaBase.contaPrograma.findFirst({
      where: { id: ctx.contaA },
    });
    expect(row!.status).toBe('ativa');
  });

  it('User B → DELETE /contas/:idDoTenantA → 404', async () => {
    const ctx = await buildTwoTenants();
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/contas/${ctx.contaA}`,
      headers: { authorization: `Bearer ${ctx.tokenB}` },
    });
    expect(res.statusCode).toBe(404);

    const row = await prismaBase.contaPrograma.findFirst({
      where: { id: ctx.contaA },
    });
    expect(row!.deleted_at).toBeNull();
  });

  it('v_saldo_conta raw NÃO filtra tenant; queryViewSaldosByContaIds com tenant B → Map vazia', async () => {
    const ctx = await buildTwoTenants();
    // View raw retorna a linha do tenant A (esperado — view não tem tenant_id)
    const rawRows = await prismaBase.$queryRawUnsafe<Array<{ saldo: bigint }>>(
      `SELECT saldo FROM v_saldo_conta WHERE conta_programa_id = $1::uuid`,
      ctx.contaA,
    );
    expect(rawRows).toHaveLength(1);
    expect(rawRows[0]!.saldo).toBe(1000n);

    // Service helper com tenant B no contexto → entrada presente mas SaldoConta vazio
    const saldos = await runWithContext(
      {
        tenantId: ctx.tenantB,
        userId: 'noop',
        role: 'admin',
      },
      () => queryViewSaldosByContaIds([ctx.contaA], ctx.tenantB),
    );
    const saldoB = saldos.get(ctx.contaA);
    expect(saldoB).toBeDefined();
    // JOIN tenant-safe: row da view filtrada → fallback `serializeSaldo(null)` zero.
    expect(saldoB!.saldo).toBe(0);
    expect(saldoB!.milhas_acumuladas_entradas).toBe(0);

    // E com tenant A no contexto → saldo real
    const saldosA = await runWithContext(
      {
        tenantId: ctx.tenantA,
        userId: 'noop',
        role: 'admin',
      },
      () => queryViewSaldosByContaIds([ctx.contaA], ctx.tenantA),
    );
    expect(saldosA.get(ctx.contaA)!.saldo).toBe(1000);
  });
});
