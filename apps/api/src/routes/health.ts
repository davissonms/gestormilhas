/**
 * GET /api/v1/health — liveness + DB ping (no auth).
 */
import type { FastifyInstance } from 'fastify';
import { ok, fail } from '@gestormilhas/shared';
import { prismaBase } from '../lib/prisma.js';

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get('/health', async (_req, reply) => {
    try {
      const r = await prismaBase.$queryRaw<Array<{ one: number }>>`SELECT 1 AS one`;
      const dbOk = r[0]?.one === 1;
      return reply.send(ok({ status: 'ok', db: dbOk ? 'ok' : 'down' }));
    } catch (err) {
      return reply.code(503).send(fail('INTERNAL_ERROR', 'DB unreachable'));
    }
  });
}
