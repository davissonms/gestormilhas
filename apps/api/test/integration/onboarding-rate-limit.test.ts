/**
 * Rate-limit on /api/v1/public/onboarding/* — 10/min/IP (Plan 02-04 Task 3, D-11).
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

describe('Public onboarding rate-limit', () => {
  it('11 GETs from same IP → 11th is 429 RATE_LIMITED', async () => {
    // Pre-generate one link so the first 10 calls hit a valid form (200);
    // the 11th hits the rate-limit gate before lookup either way.
    const t = await createTestTenant();
    const u = await createTestUser({ tenant_id: t.id });
    const authTok = await loginAndGetToken(app, u.email, u.passwordPlain);
    const linkRes = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/links',
      headers: { authorization: `Bearer ${authTok}` },
    });
    const formToken = linkRes.json().data.token;

    let lastStatus = 0;
    for (let i = 0; i < 11; i += 1) {
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/public/onboarding/${formToken}`,
        remoteAddress: '203.0.113.7',
      });
      lastStatus = res.statusCode;
    }
    expect(lastStatus).toBe(429);
  });
});
