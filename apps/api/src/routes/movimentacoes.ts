/**
 * MovimentacaoMilha endpoints (Plan 03-03).
 *
 *   POST   /api/v1/contas/:id/movimentacoes
 *   DELETE /api/v1/movimentacoes/:id
 *   GET    /api/v1/contas/:id/extrato
 *
 * Phase 3 expõe POST manual APENAS para 3 tipos (D-04). Soft-delete exige
 * motivo ≥10 chars. Extrato paginado com meta `saldo + cpm_medio_brl` vindos
 * de `v_saldo_conta` (não do filtro). Cross-tenant → 404.
 */
import type { FastifyInstance } from 'fastify';
import {
  ok,
  fail,
  failMany,
  createMovimentacaoSchema,
  deleteMovimentacaoSchema,
  extratoQuerySchema,
} from '@gestormilhas/shared';
import { authPreHandler, withTenantContext } from '../middleware/auth.js';
import { zodIssuesToApiErrors } from '../lib/zod-issues.js';
import { ServiceError } from '../lib/service-error.js';
import { serializeMovimentacao } from '../lib/serialize-movimentacao.js';
import { prismaBase } from '../lib/prisma.js';
import {
  lancarMovimentacao,
  softDeleteMovimentacao,
  listarExtrato,
} from '../services/movimentacoes.js';

function mapStatus(code: string): number {
  switch (code) {
    case 'NOT_FOUND':
      return 404;
    case 'CONTA_INATIVA':
    case 'INVALID_TIPO':
      return 400;
    default:
      return 400;
  }
}

export async function movimentacoesRoutes(app: FastifyInstance): Promise<void> {
  // ----------------- POST /contas/:id/movimentacoes ---------------------
  app.post<{ Params: { id: string } }>(
    '/contas/:id/movimentacoes',
    { preHandler: authPreHandler },
    async (req, reply) => {
      const parsed = createMovimentacaoSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send(failMany(zodIssuesToApiErrors(parsed.error), 'Validation failed'));
      }
      return withTenantContext(req, async () => {
        try {
          // Re-fetch mov após create para incluir cpm_brl GENERATED pelo Postgres.
          const created = await lancarMovimentacao({
            contaId: req.params.id,
            data: parsed.data,
            tenantId: req.user!.tenant_id,
            userId: req.user!.user_id,
          });
          const fresh = await prismaBase.movimentacaoMilha.findFirstOrThrow({
            where: { id: created.id, tenant_id: req.user!.tenant_id },
          });
          return reply
            .code(201)
            .send(ok({ movimentacao: serializeMovimentacao(fresh) }));
        } catch (err) {
          if (err instanceof ServiceError) {
            return reply
              .code(mapStatus(err.code))
              .send(fail(err.code, err.message, err.field));
          }
          throw err;
        }
      });
    },
  );

  // -------------------- DELETE /movimentacoes/:id -----------------------
  app.delete<{ Params: { id: string } }>(
    '/movimentacoes/:id',
    { preHandler: authPreHandler },
    async (req, reply) => {
      const parsed = deleteMovimentacaoSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return reply
          .code(400)
          .send(failMany(zodIssuesToApiErrors(parsed.error), 'Validation failed'));
      }
      return withTenantContext(req, async () => {
        try {
          const mov = await softDeleteMovimentacao({
            movId: req.params.id,
            motivo: parsed.data.motivo,
            tenantId: req.user!.tenant_id,
            userId: req.user!.user_id,
          });
          return reply.send(
            ok({ archived: true, movimentacao_id: mov.id, motivo: parsed.data.motivo }),
          );
        } catch (err) {
          if (err instanceof ServiceError) {
            return reply
              .code(mapStatus(err.code))
              .send(fail(err.code, err.message, err.field));
          }
          throw err;
        }
      });
    },
  );

  // ------------------- GET /contas/:id/extrato --------------------------
  app.get<{ Params: { id: string } }>(
    '/contas/:id/extrato',
    { preHandler: authPreHandler },
    async (req, reply) => {
      const parsed = extratoQuerySchema.safeParse(req.query ?? {});
      if (!parsed.success) {
        return reply
          .code(400)
          .send(failMany(zodIssuesToApiErrors(parsed.error), 'Validation failed'));
      }
      return withTenantContext(req, async () => {
        try {
          const extrato = await listarExtrato({
            contaId: req.params.id,
            query: parsed.data,
            tenantId: req.user!.tenant_id,
          });
          return reply.send(ok(extrato));
        } catch (err) {
          if (err instanceof ServiceError) {
            return reply
              .code(mapStatus(err.code))
              .send(fail(err.code, err.message, err.field));
          }
          throw err;
        }
      });
    },
  );
}
