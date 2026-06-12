/**
 * Cross-tenant block test (CORE-02, SEC-05, T-01-C-09).
 *
 * Logs in as Tenant A admin, then hits a test-only route that attempts to
 * load a Tenant B user by id. tenantGuard() must respond 403 + audit row
 * `cross_tenant_block` with tenant_id = attacker, entity_id = victim.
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

async function loginAs(email: string, password: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, password },
  });
  return res.json().data.access_token;
}

describe('cross-tenant block', () => {
  it('Tenant A can access /clientes for their own tenant (200, empty list)', async () => {
    const world = await seedTwoTenants();
    const token = await loginAs(world.adminA.email, world.passwordPlain);
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/clientes',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.items).toEqual([]);
  });

  it('Tenant A attempting to load Tenant B user → 403 + audit row', async () => {
    const world = await seedTwoTenants();
    const tokenA = await loginAs(world.adminA.email, world.passwordPlain);

    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/_test/user-by-id-bypass/${world.adminB.id}`,
      headers: { authorization: `Bearer ${tokenA}` },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().errors[0].code).toBe('TENANT_FORBIDDEN');

    const audits = await prismaBase.auditLog.findMany({
      where: { action: 'cross_tenant_block' },
    });
    expect(audits.length).toBe(1);
    // attacker's tenant
    expect(audits[0]!.tenant_id).toBe(world.tenantA.id);
    // victim's id captured
    expect(audits[0]!.entity_id).toBe(world.adminB.id);
    expect(audits[0]!.entity_type).toBe('User');
    expect((audits[0]!.payload as any).target_tenant_id).toBe(world.tenantB.id);
  });
});
