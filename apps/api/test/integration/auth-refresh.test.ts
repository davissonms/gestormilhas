/**
 * Refresh-token rotation tests (D-17).
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/app.js';
import { prismaBase } from '../../src/lib/prisma.js';
import { hashRefreshToken } from '../../src/lib/jwt.js';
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

function extractRefreshCookie(setCookie: string | string[] | undefined): string {
  const all = Array.isArray(setCookie) ? setCookie : [setCookie ?? ''];
  const match = all.find((c) => c.startsWith('refresh_token='));
  if (!match) throw new Error('no refresh_token cookie');
  return match.split(';')[0]!.replace('refresh_token=', '');
}

describe('POST /api/v1/auth/refresh', () => {
  it('rotates: old token revoked, new access + cookie issued', async () => {
    const world = await seedTwoTenants();
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: world.adminA.email, password: world.passwordPlain },
    });
    const cookieValue = extractRefreshCookie(login.headers['set-cookie']);
    const oldHash = hashRefreshToken(cookieValue);

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { cookie: `refresh_token=${cookieValue}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(typeof body.data.access_token).toBe('string');

    const old = await prismaBase.refreshToken.findUnique({ where: { token_hash: oldHash } });
    expect(old?.revoked_at).not.toBeNull();

    // New cookie
    const newCookie = extractRefreshCookie(res.headers['set-cookie']);
    expect(newCookie).not.toBe(cookieValue);
  });

  it('rejects re-use of rotated (now-revoked) token', async () => {
    const world = await seedTwoTenants();
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: world.adminA.email, password: world.passwordPlain },
    });
    const cookieValue = extractRefreshCookie(login.headers['set-cookie']);

    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { cookie: `refresh_token=${cookieValue}` },
    });

    const reuse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { cookie: `refresh_token=${cookieValue}` },
    });
    expect(reuse.statusCode).toBe(401);
    expect(reuse.json().errors[0].code).toBe('AUTH_TOKEN_INVALID');
  });

  it('rejects expired refresh token', async () => {
    const world = await seedTwoTenants();
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: world.adminA.email, password: world.passwordPlain },
    });
    const cookieValue = extractRefreshCookie(login.headers['set-cookie']);
    const hash = hashRefreshToken(cookieValue);
    await prismaBase.refreshToken.update({
      where: { token_hash: hash },
      data: { expires_at: new Date(Date.now() - 1000) },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { cookie: `refresh_token=${cookieValue}` },
    });
    expect(res.statusCode).toBe(401);
  });
});
