/**
 * /clientes placeholder tests — proves the auth+tenant chain end-to-end.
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

describe('GET /api/v1/clientes', () => {
  it('401 without Authorization header', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/clientes' });
    expect(res.statusCode).toBe(401);
    expect(res.json().errors[0].code).toBe('AUTH_UNAUTHORIZED');
  });

  it('200 + empty paginated envelope with valid token', async () => {
    const world = await seedTwoTenants();
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: world.adminA.email, password: world.passwordPlain },
    });
    const token = login.json().data.access_token;

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/clientes',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data).toEqual({ items: [], page: 1, pageSize: 20, total: 0 });
  });

  it('400 + VALIDATION_ERROR for pageSize=999', async () => {
    const world = await seedTwoTenants();
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: world.adminA.email, password: world.passwordPlain },
    });
    const token = login.json().data.access_token;

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/clientes?pageSize=999',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().errors[0].code).toBe('VALIDATION_ERROR');
  });
});
