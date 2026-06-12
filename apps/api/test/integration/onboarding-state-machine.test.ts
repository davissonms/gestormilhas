/**
 * Onboarding state-machine transitions (Plan 02-04 Task 2).
 * enviado → respondido → importado | descartado
 * enviado → descartado
 * Anything else → 409 INVALID_STATE_TRANSITION (or FORM_GONE for the public surface).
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

const VALID_CPF = '52998224725';

async function bootstrap(): Promise<{ tenantId: string; token: string }> {
  const t = await createTestTenant();
  const u = await createTestUser({ tenant_id: t.id });
  const token = await loginAndGetToken(app, u.email, u.passwordPlain);
  return { tenantId: t.id, token };
}

async function createLink(authToken: string): Promise<{ id: string; token: string }> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/onboarding/links',
    headers: { authorization: `Bearer ${authToken}` },
  });
  const d = res.json().data;
  return { id: d.id, token: d.token };
}

function submitPayload() {
  return {
    dados_pessoais: { nome: 'Ana', sobrenome: 'Souza', cpf: VALID_CPF },
    passageiros: [],
    programas_declarados: [],
    aceite_lgpd: { aceito: true },
  };
}

describe('Onboarding state machine', () => {
  it('enviado → importar (skipping respondido) → 409 INVALID_STATE_TRANSITION', async () => {
    const { token } = await bootstrap();
    const link = await createLink(token);
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/${link.id}/importar`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().errors[0].code).toBe('INVALID_STATE_TRANSITION');
  });

  it('enviado → descartado allowed', async () => {
    const { token } = await bootstrap();
    const link = await createLink(token);
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/${link.id}/descartar`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
  });

  it('respondido → importado → descartar → 409', async () => {
    const { token } = await bootstrap();
    const link = await createLink(token);
    await app.inject({
      method: 'POST',
      url: `/api/v1/public/onboarding/${link.token}`,
      payload: submitPayload(),
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/${link.id}/importar`,
      headers: { authorization: `Bearer ${token}` },
    });
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/${link.id}/descartar`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(409);
  });

  it('descartado → importar → 409', async () => {
    const { token } = await bootstrap();
    const link = await createLink(token);
    await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/${link.id}/descartar`,
      headers: { authorization: `Bearer ${token}` },
    });
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/${link.id}/importar`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(409);
  });

  it('cross-tenant import → 403', async () => {
    const { token: tokenA } = await bootstrap();
    const linkA = await createLink(tokenA);
    // submit on tenant A's form
    await app.inject({
      method: 'POST',
      url: `/api/v1/public/onboarding/${linkA.token}`,
      payload: submitPayload(),
    });
    // gestor B tries to import
    const { token: tokenB } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/${linkA.id}/importar`,
      headers: { authorization: `Bearer ${tokenB}` },
    });
    expect(res.statusCode).toBe(403);
    const audits = await prismaBase.auditLog.findMany({
      where: { action: 'cross_tenant_block' },
    });
    expect(audits.length).toBeGreaterThan(0);
  });
});
