/**
 * Passageiro endpoints (Plan 02-03, PAX-02).
 *
 *   GET    /api/v1/clientes/:clienteId/passageiros
 *   POST   /api/v1/clientes/:clienteId/passageiros
 *   PATCH  /api/v1/passageiros/:id
 *   DELETE /api/v1/passageiros/:id
 *
 * All endpoints require auth (Bearer + tenant context). All mutations write
 * a passageiro_* audit row via the service layer. Cross-tenant access blocked
 * via tenantGuard on every entity load.
 */
import type { FastifyInstance } from 'fastify';
import {
  ok,
  fail,
  failMany,
  createPassageiroSchema,
  updatePassageiroSchema,
} from '@gestormilhas/shared';
import { authPreHandler, withTenantContext } from '../middleware/auth.js';
import { prismaBase } from '../lib/prisma.js';
import { tenantGuard } from '../middleware/tenant.js';
import { zodIssuesToApiErrors } from '../lib/zod-issues.js';
import { ServiceError } from '../lib/service-error.js';
import { serializePassageiro } from '../lib/serialize-cliente.js';
import {
  createPassageiro,
  updatePassageiro,
  deletePassageiro,
} from '../services/passageiros.js';

function mapServiceErrorStatus(code: string): number {
  switch (code) {
    case 'TITULAR_ALREADY_EXISTS':
    case 'PASSAGEIRO_TITULAR_PROTECTED':
    case 'CLIENTE_ARCHIVED':
      return 409;
    case 'NOT_FOUND':
      return 404;
    case 'TENANT_FORBIDDEN':
      return 403;
    default:
      return 400;
  }
}

export async function passageirosRoutes(app: FastifyInstance): Promise<void> {
  // ------------------- GET /clientes/:clienteId/passageiros -----------------
  app.get<{ Params: { clienteId: string }; Querystring: { include?: string } }>(
    '/clientes/:clienteId/passageiros',
    { preHandler: authPreHandler },
    async (req, reply) => {
      const includePii = req.query?.include === 'pii';
      return withTenantContext(req, async () => {
        const cliente = await prismaBase.cliente.findFirst({
          where: { id: req.params.clienteId },
        });
        if (!cliente) {
          return reply.code(404).send(fail('NOT_FOUND', 'Cliente não encontrado', 'clienteId'));
        }
        if (!(await tenantGuard(reply, cliente, 'Cliente'))) return;

        const rows = await prismaBase.passageiro.findMany({
          where: {
            cliente_id: cliente.id,
            tenant_id: cliente.tenant_id,
            deleted_at: null,
          },
          orderBy: [{ is_titular: 'desc' }, { created_at: 'asc' }],
        });
        const items = await Promise.all(
          rows.map((p) => serializePassageiro(p, { includePii })),
        );
        return reply.send(ok({ items, total: items.length }));
      });
    },
  );

  // ------------------- POST /clientes/:clienteId/passageiros ----------------
  app.post<{ Params: { clienteId: string } }>(
    '/clientes/:clienteId/passageiros',
    { preHandler: authPreHandler },
    async (req, reply) => {
      const parsed = createPassageiroSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send(failMany(zodIssuesToApiErrors(parsed.error), 'Validation failed'));
      }
      return withTenantContext(req, async () => {
        const cliente = await prismaBase.cliente.findFirst({
          where: { id: req.params.clienteId },
        });
        if (!cliente) {
          return reply.code(404).send(fail('NOT_FOUND', 'Cliente não encontrado', 'clienteId'));
        }
        if (!(await tenantGuard(reply, cliente, 'Cliente'))) return;
        try {
          const passageiro = await createPassageiro({
            clienteId: cliente.id,
            tenantId: req.user!.tenant_id,
            userId: req.user!.user_id,
            data: parsed.data,
          });
          const serialized = await serializePassageiro(passageiro);
          return reply.code(201).send(ok({ passageiro: serialized }));
        } catch (err) {
          if (err instanceof ServiceError) {
            return reply
              .code(mapServiceErrorStatus(err.code))
              .send(fail(err.code, err.message, err.field));
          }
          throw err;
        }
      });
    },
  );

  // ------------------------- PATCH /passageiros/:id -------------------------
  app.patch<{ Params: { id: string } }>(
    '/passageiros/:id',
    { preHandler: authPreHandler },
    async (req, reply) => {
      const parsed = updatePassageiroSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send(failMany(zodIssuesToApiErrors(parsed.error), 'Validation failed'));
      }
      return withTenantContext(req, async () => {
        const existing = await prismaBase.passageiro.findFirst({
          where: { id: req.params.id },
        });
        if (!existing) {
          return reply.code(404).send(fail('NOT_FOUND', 'Passageiro não encontrado', 'id'));
        }
        if (!(await tenantGuard(reply, existing, 'Passageiro'))) return;
        if (existing.deleted_at !== null) {
          return reply.code(404).send(fail('NOT_FOUND', 'Passageiro arquivado', 'id'));
        }
        try {
          const updated = await updatePassageiro({
            passageiroId: req.params.id,
            tenantId: req.user!.tenant_id,
            userId: req.user!.user_id,
            patch: parsed.data,
          });
          const serialized = await serializePassageiro(updated);
          return reply.send(ok({ passageiro: serialized }));
        } catch (err) {
          if (err instanceof ServiceError) {
            return reply
              .code(mapServiceErrorStatus(err.code))
              .send(fail(err.code, err.message, err.field));
          }
          throw err;
        }
      });
    },
  );

  // ------------------------ DELETE /passageiros/:id -------------------------
  app.delete<{ Params: { id: string } }>(
    '/passageiros/:id',
    { preHandler: authPreHandler },
    async (req, reply) => {
      return withTenantContext(req, async () => {
        const existing = await prismaBase.passageiro.findFirst({
          where: { id: req.params.id },
        });
        if (!existing) {
          return reply.code(404).send(fail('NOT_FOUND', 'Passageiro não encontrado', 'id'));
        }
        if (!(await tenantGuard(reply, existing, 'Passageiro'))) return;
        if (existing.deleted_at !== null) {
          return reply.code(404).send(fail('NOT_FOUND', 'Passageiro já arquivado', 'id'));
        }
        try {
          const res = await deletePassageiro({
            passageiroId: req.params.id,
            tenantId: req.user!.tenant_id,
            userId: req.user!.user_id,
          });
          return reply.send(
            ok({ archived: true, passageiro_id: res.passageiro_id }),
          );
        } catch (err) {
          if (err instanceof ServiceError) {
            return reply
              .code(mapServiceErrorStatus(err.code))
              .send(fail(err.code, err.message, err.field));
          }
          throw err;
        }
      });
    },
  );
}
