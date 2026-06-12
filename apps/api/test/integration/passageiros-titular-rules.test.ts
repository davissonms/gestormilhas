/**
 * Titular uniqueness HTTP-level tests (Plan 02-03 Task 2).
 *
 * Covers Mi-6: titular swap is not automatic. The UI demotes the current
 * titular first (PATCH is_titular=false) then promotes another (PATCH
 * is_titular=true). Concurrent promotion paths fight over the partial-unique
 * index and exactly one wins.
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

async function bootstrap(): Promise<{ tenantId: string; token: string }> {
  const t = await createTestTenant();
  const u = await createTestUser({ tenant_id: t.id });
  const token = await loginAndGetToken(app, u.email, u.passwordPlain);
  return { tenantId: t.id, token };
}

async function createClienteViaApi(
  token: string,
): Promise<{ clienteId: string; titularId: string }> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/clientes',
    headers: { authorization: `Bearer ${token}` },
    payload: { nome: 'Ana', sobrenome: 'Souza', data_adesao: '2026-01-01' },
  });
  const data = res.json().data;
  return { clienteId: data.cliente.id, titularId: data.passageiro_titular.id };
}

describe('Titular uniqueness rules (HTTP)', () => {
  it('POST with is_titular=true while titular exists → 409 TITULAR_ALREADY_EXISTS', async () => {
    const { token } = await bootstrap();
    const { clienteId } = await createClienteViaApi(token);
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/passageiros`,
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Bruno', sobrenome: 'Souza', is_titular: true },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().errors[0].code).toBe('TITULAR_ALREADY_EXISTS');
  });

  it('PATCH familiar to is_titular=true while titular exists → 409', async () => {
    const { token } = await bootstrap();
    const { clienteId } = await createClienteViaApi(token);
    const created = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/passageiros`,
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Maria', sobrenome: 'Souza' },
    });
    const familiarId = created.json().data.passageiro.id;
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/passageiros/${familiarId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { is_titular: true },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().errors[0].code).toBe('TITULAR_ALREADY_EXISTS');
  });

  it('explicit two-step swap succeeds: demote titular, then promote familiar', async () => {
    const { token } = await bootstrap();
    const { clienteId, titularId } = await createClienteViaApi(token);
    const created = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/passageiros`,
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Maria', sobrenome: 'Souza' },
    });
    const familiarId = created.json().data.passageiro.id;

    // Demote current titular
    const demote = await app.inject({
      method: 'PATCH',
      url: `/api/v1/passageiros/${titularId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { is_titular: false },
    });
    expect(demote.statusCode).toBe(200);

    // While there is no titular, the original titular CAN be deleted (no
    // longer the active titular). Verify it can be re-promoted instead.
    // Promote familiar
    const promote = await app.inject({
      method: 'PATCH',
      url: `/api/v1/passageiros/${familiarId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { is_titular: true },
    });
    expect(promote.statusCode).toBe(200);
    expect(promote.json().data.passageiro.is_titular).toBe(true);
  });

  it('after archiving the original titular, new titular can be created via POST', async () => {
    const { token } = await bootstrap();
    const { clienteId, titularId } = await createClienteViaApi(token);
    // Demote so DELETE is allowed
    await app.inject({
      method: 'PATCH',
      url: `/api/v1/passageiros/${titularId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { is_titular: false },
    });
    const del = await app.inject({
      method: 'DELETE',
      url: `/api/v1/passageiros/${titularId}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(del.statusCode).toBe(200);

    // Now a new titular can be created.
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/passageiros`,
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Novo', sobrenome: 'Titular', is_titular: true },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().data.passageiro.is_titular).toBe(true);
  });

  it('concurrent promotion race: exactly one wins, the other gets 409', async () => {
    const { token } = await bootstrap();
    const { clienteId, titularId } = await createClienteViaApi(token);
    // Demote first so two familiares are candidates.
    await app.inject({
      method: 'PATCH',
      url: `/api/v1/passageiros/${titularId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { is_titular: false },
    });
    const a = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/passageiros`,
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Aline', sobrenome: 'Xavier' },
    });
    const b = await app.inject({
      method: 'POST',
      url: `/api/v1/clientes/${clienteId}/passageiros`,
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Bruno', sobrenome: 'Yamada' },
    });
    const aId = a.json().data.passageiro.id;
    const bId = b.json().data.passageiro.id;

    const [pa, pb] = await Promise.all([
      app.inject({
        method: 'PATCH',
        url: `/api/v1/passageiros/${aId}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { is_titular: true },
      }),
      app.inject({
        method: 'PATCH',
        url: `/api/v1/passageiros/${bId}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { is_titular: true },
      }),
    ]);
    const statuses = [pa.statusCode, pb.statusCode].sort();
    expect(statuses).toEqual([200, 409]);

    // Sanity: exactly one active titular exists.
    const titulars = await prismaBase.passageiro.findMany({
      where: { cliente_id: clienteId, is_titular: true, deleted_at: null },
    });
    expect(titulars.length).toBe(1);
  });
});
