/**
 * Asserts POST /api/v1/clientes auto-creates exactly 1 passageiro is_titular=true
 * mirroring cliente data (PAX-01, D-07).
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/app.js';
import { prismaBase } from '../../src/lib/prisma.js';
import { resetDb } from '../helpers/test-db.js';
import {
  createTestTenant,
  createTestUser,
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

describe('titular auto-creation', () => {
  it('POST /clientes inserts exactly 1 passageiro is_titular=true mirroring fields', async () => {
    const t = await createTestTenant();
    const u = await createTestUser({ tenant_id: t.id });
    const token = await loginAndGetToken(app, u.email, u.passwordPlain);

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/clientes',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        nome: 'Ana',
        sobrenome: 'Souza',
        cpf: '52998224725',
        data_adesao: '2026-01-01',
        data_nascimento: '1990-01-01',
      },
    });
    expect(res.statusCode).toBe(201);
    const clienteId = res.json().data.cliente.id;

    const passageiros = await prismaBase.passageiro.findMany({
      where: { cliente_id: clienteId, tenant_id: t.id },
    });
    expect(passageiros.length).toBe(1);
    const p = passageiros[0]!;
    expect(p.is_titular).toBe(true);
    expect(p.parentesco).toBe('titular');
    expect(p.nome).toBe('Ana');
    expect(p.sobrenome).toBe('Souza');
    expect(p.cpf_hash).not.toBeNull();

    // cpf_hash mirrors cliente's
    const cliente = await prismaBase.cliente.findFirst({ where: { id: clienteId } });
    expect(p.cpf_hash?.toString('hex')).toBe(cliente!.cpf_hash?.toString('hex'));
  });
});
