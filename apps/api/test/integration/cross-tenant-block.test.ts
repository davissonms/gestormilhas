/**
 * Cross-tenant block test (CORE-02, SEC-05, T-01-C-09).
 *
 * Phase 2 update (D-20): the legacy `/_test/user-by-id-bypass/:id` route was
 * deleted because exposing an auth-bypass-lite route under NODE_ENV=test was
 * a security smell waiting to leak into prod. The probe is now expressed
 * directly against `Cliente` (Phase 2 domain table) by:
 *   1. seeding a Cliente row in Tenant A,
 *   2. running the tenantGuard() check from inside a `runWithContext` block
 *      scoped to Tenant B,
 *   3. asserting both the reply (403 + TENANT_FORBIDDEN) and the audit row
 *      (`cross_tenant_block` with attacker = Tenant B, target = Tenant A).
 *
 * The first scenario (Tenant A → /api/v1/clientes for their own tenant)
 * is preserved verbatim — proves the auth-chain still works end-to-end.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { buildApp } from '../../src/app.js';
import { prismaBase } from '../../src/lib/prisma.js';
import { resetDb } from '../helpers/test-db.js';
import { seedTwoTenants } from '../helpers/seed-test-data.js';
import { tenantGuard } from '../../src/middleware/tenant.js';
import { runWithContext } from '../../src/middleware/request-context.js';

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

/** Minimal FastifyReply double — captures status + payload from `tenantGuard`. */
function fakeReply(): {
  reply: FastifyReply;
  statusCode: () => number | undefined;
  payload: () => unknown;
} {
  let _status: number | undefined;
  let _payload: unknown;
  const r: any = {
    code(n: number) {
      _status = n;
      return r;
    },
    send(p: unknown) {
      _payload = p;
      return r;
    },
  };
  return { reply: r as FastifyReply, statusCode: () => _status, payload: () => _payload };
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

  it('Tenant B attempting to load Tenant A Cliente → 403 + audit row', async () => {
    const world = await seedTwoTenants();
    // Seed a Cliente in Tenant A directly via prismaBase (bypass extension to
    // assign tenant_id from the test seed — same pattern used by Phase 1 seeds).
    const cliente = await prismaBase.cliente.create({
      data: {
        tenant_id: world.tenantA.id,
        nome: 'Vítima',
        data_adesao: new Date('2026-01-01'),
      },
    });

    // Simulate authenticated request as Tenant B admin. We exercise tenantGuard
    // directly within the Tenant B context to replicate what an HTTP route
    // would do once `GET /api/v1/clientes/:id` exists (Plan 02-02).
    const { reply, statusCode, payload } = fakeReply();
    const passed = await runWithContext(
      {
        tenantId: world.tenantB.id,
        userId: world.adminB.id,
        role: 'admin',
        ip: '127.0.0.1',
        userAgent: 'vitest',
      },
      async () => tenantGuard(reply, cliente, 'Cliente'),
    );

    expect(passed).toBe(false);
    expect(statusCode()).toBe(403);
    expect((payload() as any).errors[0].code).toBe('TENANT_FORBIDDEN');

    const audits = await prismaBase.auditLog.findMany({
      where: { action: 'cross_tenant_block' },
    });
    expect(audits.length).toBe(1);
    expect(audits[0]!.tenant_id).toBe(world.tenantB.id); // attacker
    expect(audits[0]!.entity_id).toBe(cliente.id); // victim id
    expect(audits[0]!.entity_type).toBe('Cliente');
    expect((audits[0]!.payload as any).target_tenant_id).toBe(world.tenantA.id);
  });
});
