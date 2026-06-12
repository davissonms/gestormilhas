/**
 * POST /api/v1/onboarding/links + GET /onboarding/respostas (Plan 02-04 Task 2).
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

async function bootstrap(): Promise<{ tenantId: string; userId: string; token: string }> {
  const t = await createTestTenant();
  const u = await createTestUser({ tenant_id: t.id });
  const token = await loginAndGetToken(app, u.email, u.passwordPlain);
  return { tenantId: t.id, userId: u.id, token };
}

describe('POST /api/v1/onboarding/links', () => {
  it('401 without bearer', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/v1/onboarding/links' });
    expect(res.statusCode).toBe(401);
  });

  it('201 returns token (64 chars), url with WEB_ORIGIN, base64 QR', async () => {
    const { token } = await bootstrap();
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/links',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(201);
    const data = res.json().data;
    expect(data.token).toMatch(/^[A-Za-z0-9_-]{64}$/);
    expect(data.url).toBe(`http://localhost:3000/onboarding/${data.token}`);
    expect(data.qr_code_base64.startsWith('data:image/png;base64,')).toBe(true);
    expect(data.status).toBe('enviado');
  });

  it('audit row onboarding_link_created written', async () => {
    const { tenantId, token } = await bootstrap();
    await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/links',
      headers: { authorization: `Bearer ${token}` },
    });
    const audits = await prismaBase.auditLog.findMany({
      where: { tenant_id: tenantId, action: 'onboarding_link_created' },
    });
    expect(audits).toHaveLength(1);
  });

  it('two consecutive POSTs produce distinct tokens', async () => {
    const { token } = await bootstrap();
    const r1 = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/links',
      headers: { authorization: `Bearer ${token}` },
    });
    const r2 = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/links',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(r1.json().data.token).not.toBe(r2.json().data.token);
  });
});

describe('GET /api/v1/onboarding/respostas', () => {
  it('lists with status=enviado returns the link just generated', async () => {
    const { token } = await bootstrap();
    await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/links',
      headers: { authorization: `Bearer ${token}` },
    });
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/onboarding/respostas?status=enviado',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.total).toBe(1);
    expect(body.data.items[0].status).toBe('enviado');
    expect(body.data.items[0].resumo.passageiros_count).toBe(0);
  });

  it('rejects invalid status', async () => {
    const { token } = await bootstrap();
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/onboarding/respostas?status=foobar',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(400);
  });
});
