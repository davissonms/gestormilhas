/**
 * Login integration tests.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/app.js';
import { prismaBase } from '../../src/lib/prisma.js';
import { resetDb } from '../helpers/test-db.js';
import { seedTwoTenants } from '../helpers/seed-test-data.js';

let app: FastifyInstance;

beforeEach(async () => {
  await resetDb();
  app = await buildApp({ loggerOptions: false });
  await app.ready();
});

afterAll(async () => {
  await prismaBase.$disconnect();
});

describe('POST /api/v1/auth/login', () => {
  it('returns 200 + JWT with tenant_id + sets refresh cookie + writes login_success audit', async () => {
    const world = await seedTwoTenants();
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: world.adminA.email, password: world.passwordPlain },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(typeof body.data.access_token).toBe('string');
    expect(body.data.user.email).toBe('admin@acme.test');
    expect(body.data.user.tenant.slug).toBe('acme');

    // JWT must carry tenant_id (do NOT verify signature — just decode payload)
    const payloadPart = body.data.access_token.split('.')[1];
    const decoded = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
    expect(decoded.tenant_id).toBe(world.tenantA.id);
    expect(decoded.user_id).toBe(world.adminA.id);
    expect(decoded.role).toBe('admin');

    // Refresh cookie set
    const setCookie = res.headers['set-cookie'];
    const cookies = Array.isArray(setCookie) ? setCookie.join(';') : setCookie ?? '';
    expect(cookies).toMatch(/refresh_token=/);
    expect(cookies).toMatch(/HttpOnly/i);

    // Audit row
    const audits = await prismaBase.auditLog.findMany({
      where: { tenant_id: world.tenantA.id, action: 'login_success' },
    });
    expect(audits.length).toBe(1);
    expect(audits[0]!.user_id).toBe(world.adminA.id);
  });

  it('returns 401 + AUTH_INVALID_CREDENTIALS for wrong password', async () => {
    const world = await seedTwoTenants();
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: world.adminA.email, password: 'WrongPassword123!' },
    });
    expect(res.statusCode).toBe(401);
    const body = res.json();
    expect(body.success).toBe(false);
    expect(body.errors[0].code).toBe('AUTH_INVALID_CREDENTIALS');

    const audits = await prismaBase.auditLog.findMany({
      where: { tenant_id: world.tenantA.id, action: 'login_failed' },
    });
    expect(audits.length).toBe(1);
    expect((audits[0]!.payload as any).reason).toBe('wrong_password');
  });

  it('returns 401 + AUTH_INVALID_CREDENTIALS for unknown email (no enumeration)', async () => {
    await seedTwoTenants();
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'nobody@nowhere.test', password: 'TestPassword123!' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().errors[0].code).toBe('AUTH_INVALID_CREDENTIALS');
  });

  it('returns 401 for inactive user', async () => {
    const world = await seedTwoTenants();
    await prismaBase.user.update({ where: { id: world.adminA.id }, data: { ativo: false } });
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: world.adminA.email, password: world.passwordPlain },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().errors[0].code).toBe('AUTH_INVALID_CREDENTIALS');
  });

  it('rate-limits at 10 logins/min/IP', async () => {
    const world = await seedTwoTenants();
    let last = 0;
    for (let i = 0; i < 11; i++) {
      const r = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: world.adminA.email, password: 'wrong' },
        remoteAddress: '10.0.0.42',
      });
      last = r.statusCode;
    }
    expect(last).toBe(429);
  });
});
