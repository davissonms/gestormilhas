/**
 * GET /api/v1/lembretes — lista lembretes do tenant (Plan 03-04, D-11).
 *
 * Query:
 *   - status?: pendente|disparado|resolvido|ignorado (sem default — sem filtro
 *     retorna todos os status)
 *   - page (default 1) / pageSize (default 20, max 100)
 *
 * Ordenado por `disparar_em ASC` (próximos primeiro).
 *
 * Cross-tenant: garantido pelo filtro explícito `tenant_id` em
 * services/lembretes.ts + Lembrete está em TENANT_SCOPED_MODELS (defesa em
 * profundidade T-03-12).
 */
import type { FastifyInstance } from 'fastify';
import {
  ok,
  failMany,
  listLembretesQuerySchema,
} from '@gestormilhas/shared';
import { authPreHandler, withTenantContext } from '../middleware/auth.js';
import { zodIssuesToApiErrors } from '../lib/zod-issues.js';
import { listLembretes } from '../services/lembretes.js';

export async function lembretesRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/lembretes',
    { preHandler: authPreHandler },
    async (req, reply) => {
      const parsed = listLembretesQuerySchema.safeParse(req.query ?? {});
      if (!parsed.success) {
        return reply
          .code(400)
          .send(failMany(zodIssuesToApiErrors(parsed.error), 'Validation failed'));
      }
      return withTenantContext(req, async () => {
        const result = await listLembretes({
          tenantId: req.user!.tenant_id,
          status: parsed.data.status,
          page: parsed.data.page,
          pageSize: parsed.data.pageSize,
        });
        return reply.send(ok(result));
      });
    },
  );
}
