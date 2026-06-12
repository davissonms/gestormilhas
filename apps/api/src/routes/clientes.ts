/**
 * GET /api/v1/clientes — Phase 1 placeholder.
 *
 * Returns an empty paginated list. Proves the full auth + tenant chain:
 * requires Bearer token → AuthPreHandler validates JWT → withTenantContext
 * pushes tenant_id into AsyncLocalStorage. Phase 2 wires actual rows.
 */
import type { FastifyInstance } from 'fastify';
import { ok, fail, paginationSchema } from '@gestormilhas/shared';
import { authPreHandler, withTenantContext } from '../middleware/auth.js';

export async function clientesRoutes(app: FastifyInstance): Promise<void> {
  app.get('/clientes', { preHandler: authPreHandler }, async (req, reply) => {
    const parsed = paginationSchema.safeParse(req.query);
    if (!parsed.success) {
      return reply.code(400).send(
        fail(
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid query',
          parsed.error.issues[0]?.path.join('.') ?? undefined,
        ),
      );
    }
    return withTenantContext(req, async () => {
      const { page, pageSize } = parsed.data;
      return reply.send(ok({ items: [], page, pageSize, total: 0 }));
    });
  });
}
