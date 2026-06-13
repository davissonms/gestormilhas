/**
 * Phase 3 schema integration tests (03-01).
 *
 * Proves:
 *   - cpm_brl is a STORED generated column (rejects explicit INSERT).
 *   - v_saldo_conta aggregates saldo + custos corretamente (3 movs → soma).
 *   - partial unique conta_tenant_programa_numero_unique_alive (M-1) bloqueia
 *     duplicação entre rows vivas mas permite re-cadastro pós soft-delete.
 *   - 5+ indexes parciais Phase 3 presentes em pg_indexes.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { prismaBase } from '../../src/lib/prisma.js';
import { resetDb } from '../helpers/test-db.js';
import { seedTwoTenants } from '../helpers/seed-test-data.js';

afterAll(async () => {
  await prismaBase.$disconnect();
});

beforeEach(async () => {
  await resetDb();
});

async function seedClienteAndConta() {
  const world = await seedTwoTenants();
  const cliente = await prismaBase.cliente.create({
    data: {
      tenant_id: world.tenantA.id,
      nome: 'Cliente Phase 3',
      data_adesao: new Date('2026-01-01'),
    },
  });
  const conta = await prismaBase.contaPrograma.create({
    data: {
      tenant_id: world.tenantA.id,
      cliente_id: cliente.id,
      programa: 'Smiles',
      tipo_programa: 'aereo',
      numero_conta: 'SM123',
    },
  });
  return { world, cliente, conta };
}

describe('Phase 3 schema: cpm_brl GENERATED STORED', () => {
  it('reject explicit cpm_brl on INSERT (Postgres 428C9 generated column)', async () => {
    const { world, conta } = await seedClienteAndConta();
    await expect(
      prismaBase.$executeRawUnsafe(
        `INSERT INTO movimentacao_milha
         (tenant_id, conta_programa_id, data_movimento, tipo, quantidade, sinal, custo_total_brl, cpm_brl)
         VALUES ($1::uuid, $2::uuid, '2026-01-01', 'entrada_compra', 1000, 1, 25, 99)`,
        world.tenantA.id,
        conta.id,
      ),
    ).rejects.toThrow(/generated column|cpm_brl/i);
  });

  it('cpm_brl auto-derived: 25 BRL / 1000 milhas * 1000 = 25.0000', async () => {
    const { world, conta } = await seedClienteAndConta();
    await prismaBase.movimentacaoMilha.create({
      data: {
        tenant_id: world.tenantA.id,
        conta_programa_id: conta.id,
        data_movimento: new Date('2026-01-01'),
        tipo: 'entrada_compra',
        quantidade: 1000n,
        sinal: 1,
        custo_total_brl: '25',
      },
    });
    const row = await prismaBase.movimentacaoMilha.findFirst({
      where: { conta_programa_id: conta.id },
    });
    expect(row?.cpm_brl?.toString()).toBe('25');
  });
});

describe('Phase 3 schema: v_saldo_conta view', () => {
  it('aggregates 2 entradas + 1 saida correctly', async () => {
    const { world, conta } = await seedClienteAndConta();
    // 2 entradas: 1000 + 500 = 1500 milhas, custo 25 + 10 = 35 BRL
    // 1 saida: -300 milhas
    // Saldo esperado = 1200
    await prismaBase.movimentacaoMilha.createMany({
      data: [
        {
          tenant_id: world.tenantA.id,
          conta_programa_id: conta.id,
          data_movimento: new Date('2026-01-01'),
          tipo: 'entrada_compra',
          quantidade: 1000n,
          sinal: 1,
          custo_total_brl: '25',
        },
        {
          tenant_id: world.tenantA.id,
          conta_programa_id: conta.id,
          data_movimento: new Date('2026-01-02'),
          tipo: 'ajuste_positivo',
          quantidade: 500n,
          sinal: 1,
          custo_total_brl: '10',
        },
        {
          tenant_id: world.tenantA.id,
          conta_programa_id: conta.id,
          data_movimento: new Date('2026-01-05'),
          tipo: 'saida_emissao',
          quantidade: 300n,
          sinal: -1,
          custo_total_brl: '0',
        },
      ],
    });

    const rows = await prismaBase.$queryRawUnsafe<
      Array<{
        conta_programa_id: string;
        saldo: bigint;
        custo_acumulado_entradas: string;
        milhas_acumuladas_entradas: bigint;
      }>
    >(`SELECT * FROM v_saldo_conta WHERE conta_programa_id = $1::uuid`, conta.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.saldo).toBe(1200n);
    expect(Number(rows[0]!.custo_acumulado_entradas)).toBe(35);
    expect(rows[0]!.milhas_acumuladas_entradas).toBe(1500n);
  });

  it('filters deleted_at IS NULL — soft-deleted mov não aparece no saldo', async () => {
    const { world, conta } = await seedClienteAndConta();
    const mov = await prismaBase.movimentacaoMilha.create({
      data: {
        tenant_id: world.tenantA.id,
        conta_programa_id: conta.id,
        data_movimento: new Date('2026-01-01'),
        tipo: 'entrada_compra',
        quantidade: 1000n,
        sinal: 1,
        custo_total_brl: '25',
      },
    });
    // soft-delete bypass tenant ext to set deleted_at directly
    await prismaBase.movimentacaoMilha.update({
      where: { id: mov.id },
      data: { deleted_at: new Date() },
    });
    const rows = await prismaBase.$queryRawUnsafe<Array<{ saldo: bigint }>>(
      `SELECT saldo FROM v_saldo_conta WHERE conta_programa_id = $1::uuid`,
      conta.id,
    );
    expect(rows).toHaveLength(0);
  });
});

describe('Phase 3 schema: partial unique on conta_programa (M-1)', () => {
  it('rejects duplicate (tenant, cliente, programa, numero_conta) between alive rows', async () => {
    const { world, cliente } = await seedClienteAndConta();
    // First insert already happened (SM123). Try same again.
    await expect(
      prismaBase.contaPrograma.create({
        data: {
          tenant_id: world.tenantA.id,
          cliente_id: cliente.id,
          programa: 'Smiles',
          tipo_programa: 'aereo',
          numero_conta: 'SM123',
        },
      }),
    ).rejects.toThrow(/conta_tenant_programa_numero_unique_alive|Unique constraint/);
  });

  it('allows re-cadastro after soft-delete', async () => {
    const { world, cliente, conta } = await seedClienteAndConta();
    await prismaBase.contaPrograma.update({
      where: { id: conta.id },
      data: { deleted_at: new Date() },
    });
    // Re-create with same key — should succeed.
    const novo = await prismaBase.contaPrograma.create({
      data: {
        tenant_id: world.tenantA.id,
        cliente_id: cliente.id,
        programa: 'Smiles',
        tipo_programa: 'aereo',
        numero_conta: 'SM123',
      },
    });
    expect(novo.id).not.toBe(conta.id);
  });
});

describe('Phase 3 schema: partial indexes presence', () => {
  it('5 phase-3 partial indexes are created', async () => {
    const rows = await prismaBase.$queryRawUnsafe<Array<{ indexname: string }>>(
      `SELECT indexname FROM pg_indexes
       WHERE indexname IN (
         'idx_mov_conta_data',
         'idx_mov_referencia',
         'idx_conta_cliente',
         'idx_conta_lembrete',
         'idx_lembretes_tenant_status_disparar',
         'conta_tenant_programa_numero_unique_alive'
       )`,
    );
    expect(rows.length).toBeGreaterThanOrEqual(6);
  });
});
