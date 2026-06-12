/**
 * Test-only routes — registered ONLY when env.NODE_ENV === 'test'.
 *
 * `GET /api/v1/_test/user-by-id-bypass/:id` loads a User by id via prismaBase
 * (no tenant filter), then calls `tenantGuard()`. Used by the
 * cross-tenant-block integration test to prove the 403 + audit row contract.
 */
import type { FastifyInstance } from 'fastify';
import { ok } from '@gestormilhas/shared';
import { prismaBase } from '../lib/prisma.js';
import { authPreHandler, withTenantContext } from '../middleware/auth.js';
import { tenantGuard } from '../middleware/tenant.js';

export async function testOnlyRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Params: { id: string } }>(
    '/_test/user-by-id-bypass/:id',
    { preHandler: authPreHandler },
    async (req, reply) => {
      return withTenantContext(req, async () => {
        const loaded = await prismaBase.user.findUnique({ where: { id: req.params.id } });
        const passed = await tenantGuard(reply, loaded, 'User');
        if (!passed) return reply; // tenantGuard already replied
        return reply.send(ok({ id: loaded!.id, email: loaded!.email }));
      });
    },
  );
}
