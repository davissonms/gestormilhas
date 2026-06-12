/**
 * Cliente endpoints (Plan 02-02).
 *
 *   GET    /api/v1/clientes
 *   POST   /api/v1/clientes
 *   GET    /api/v1/clientes/:id
 *   PATCH  /api/v1/clientes/:id
 *   DELETE /api/v1/clientes/:id            (admin only)
 *   POST   /api/v1/clientes/:id/restore    (admin only)
 *   GET    /api/v1/clientes/:id/historico  (empty + typed contract, D-09)
 *
 * All endpoints require auth (Bearer + tenant context). All mutations write
 * a `client_*` audit row via the service layer.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  ok,
  fail,
  failMany,
  createClienteSchema,
  updateClienteSchema,
  listClientesQuerySchema,
  type HistoricoResponse,
} from '@gestormilhas/shared';
import { authPreHandler, withTenantContext } from '../middleware/auth.js';
import { prismaBase } from '../lib/prisma.js';
import { cpfHash } from '../lib/cpf-hash.js';
import { audit } from '../lib/audit.js';
import { tenantGuard } from '../middleware/tenant.js';
import { zodIssuesToApiErrors } from '../lib/zod-issues.js';
import { ServiceError } from '../lib/service-error.js';
import {
  serializeCliente,
  serializePassageiro,
} from '../lib/serialize-cliente.js';
import {
  createClienteWithTitular,
  updateCliente,
  archiveCliente,
  restoreCliente,
} from '../services/clientes.js';

/** Role guard. Returns true if allowed; false (and replies + audits) otherwise. */
async function requireRole(
  req: FastifyRequest,
  reply: FastifyReply,
  roles: Array<'admin' | 'operador'>,
): Promise<boolean> {
  if (!req.user || !roles.includes(req.user.role)) {
    await audit({
      action: 'forbidden_role_attempt',
      entity_type: 'Cliente',
      payload: {
        required_roles: roles,
        actual_role: req.user?.role ?? null,
        path: req.url,
      },
    });
    reply.code(403).send(fail('FORBIDDEN_ROLE', 'Insufficient role'));
    return false;
  }
  return true;
}

function mapServiceErrorStatus(code: string): number {
  switch (code) {
    case 'CPF_DUPLICATE':
      return 409;
    case 'NOT_FOUND':
    case 'NOT_ARCHIVED':
      return 404;
    case 'FORBIDDEN_ROLE':
      return 403;
    default:
      return 400;
  }
}

export async function clientesRoutes(app: FastifyInstance): Promise<void> {
  // ---------------------------- GET /clientes ----------------------------
  app.get('/clientes', { preHandler: authPreHandler }, async (req, reply) => {
    const parsed = listClientesQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return reply
        .code(400)
        .send(failMany(zodIssuesToApiErrors(parsed.error), 'Invalid query'));
    }
    const { page, pageSize, q, cpf, include_archived } = parsed.data;

    if (include_archived && req.user?.role !== 'admin') {
      await audit({
        action: 'forbidden_role_attempt',
        entity_type: 'Cliente',
        tenant_id: req.user!.tenant_id,
        user_id: req.user!.user_id,
        payload: { reason: 'include_archived requires admin', path: req.url },
      });
      return reply
        .code(403)
        .send(fail('FORBIDDEN_ROLE', 'Only admin can list archived clientes'));
    }

    return withTenantContext(req, async () => {
      const where: any = { tenant_id: req.user!.tenant_id };
      if (!include_archived) where.deleted_at = null;
      if (q) {
        where.OR = [
          { nome: { contains: q, mode: 'insensitive' } },
          { email: { contains: q, mode: 'insensitive' } },
        ];
      }
      if (cpf) {
        where.cpf_hash = cpfHash(cpf);
      }
      const [total, rows] = await Promise.all([
        prismaBase.cliente.count({ where }),
        prismaBase.cliente.findMany({
          where,
          orderBy: { created_at: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
      ]);
      const items = await Promise.all(rows.map((r) => serializeCliente(r)));
      return reply.send(ok({ items, page, pageSize, total }));
    });
  });

  // ---------------------------- POST /clientes ---------------------------
  app.post('/clientes', { preHandler: authPreHandler }, async (req, reply) => {
    const parsed = createClienteSchema.safeParse(req.body);
    if (!parsed.success) {
      const errors = zodIssuesToApiErrors(parsed.error);
      return reply.code(400).send(failMany(errors, 'Validation failed'));
    }
    return withTenantContext(req, async () => {
      try {
        const { cliente, titular } = await createClienteWithTitular({
          data: parsed.data,
          userId: req.user!.user_id,
          tenantId: req.user!.tenant_id,
        });
        const [serCliente, serTitular] = await Promise.all([
          serializeCliente(cliente, { passageirosCount: 1 }),
          serializePassageiro(titular),
        ]);
        return reply
          .code(201)
          .send(ok({ cliente: serCliente, passageiro_titular: serTitular }));
      } catch (err) {
        if (err instanceof ServiceError) {
          return reply
            .code(mapServiceErrorStatus(err.code))
            .send(fail(err.code, err.message, err.field));
        }
        throw err;
      }
    });
  });

  // --------------------------- GET /clientes/:id -------------------------
  app.get<{ Params: { id: string } }>(
    '/clientes/:id',
    { preHandler: authPreHandler },
    async (req, reply) => {
      const includePii = (req.query as any)?.include === 'pii';
      return withTenantContext(req, async () => {
        const cliente = await prismaBase.cliente.findFirst({
          where: { id: req.params.id },
        });
        if (!cliente) {
          return reply.code(404).send(fail('NOT_FOUND', 'Cliente não encontrado', 'id'));
        }
        if (!(await tenantGuard(reply, cliente, 'Cliente'))) return;

        const passageiros = await prismaBase.passageiro.findMany({
          where: {
            cliente_id: cliente.id,
            tenant_id: cliente.tenant_id,
            deleted_at: null,
          },
          orderBy: [{ is_titular: 'desc' }, { created_at: 'asc' }],
        });
        const [serCliente, serPassageiros] = await Promise.all([
          serializeCliente(cliente, {
            includePii,
            passageirosCount: passageiros.length,
          }),
          Promise.all(passageiros.map((p) => serializePassageiro(p, { includePii }))),
        ]);
        return reply.send(
          ok({ cliente: serCliente, passageiros: serPassageiros }),
        );
      });
    },
  );

  // ------------------------- PATCH /clientes/:id -------------------------
  app.patch<{ Params: { id: string } }>(
    '/clientes/:id',
    { preHandler: authPreHandler },
    async (req, reply) => {
      const parsed = updateClienteSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send(failMany(zodIssuesToApiErrors(parsed.error), 'Validation failed'));
      }
      return withTenantContext(req, async () => {
        // Cross-tenant guard before mutating.
        const existing = await prismaBase.cliente.findFirst({
          where: { id: req.params.id },
        });
        if (!existing) {
          return reply.code(404).send(fail('NOT_FOUND', 'Cliente não encontrado', 'id'));
        }
        if (!(await tenantGuard(reply, existing, 'Cliente'))) return;
        if (existing.deleted_at !== null) {
          return reply
            .code(404)
            .send(fail('NOT_FOUND', 'Cliente arquivado', 'id'));
        }
        try {
          const updated = await updateCliente({
            clienteId: req.params.id,
            patch: parsed.data,
            userId: req.user!.user_id,
            tenantId: req.user!.tenant_id,
          });
          const serialized = await serializeCliente(updated);
          return reply.send(ok({ cliente: serialized }));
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

  // ------------------------- DELETE /clientes/:id ------------------------
  app.delete<{ Params: { id: string } }>(
    '/clientes/:id',
    { preHandler: authPreHandler },
    async (req, reply) => {
      if (!(await requireRole(req, reply, ['admin']))) return;
      return withTenantContext(req, async () => {
        const existing = await prismaBase.cliente.findFirst({
          where: { id: req.params.id },
        });
        if (!existing) {
          return reply.code(404).send(fail('NOT_FOUND', 'Cliente não encontrado', 'id'));
        }
        if (!(await tenantGuard(reply, existing, 'Cliente'))) return;
        if (existing.deleted_at !== null) {
          return reply
            .code(404)
            .send(fail('NOT_FOUND', 'Cliente já arquivado', 'id'));
        }
        try {
          const res = await archiveCliente({
            clienteId: req.params.id,
            userId: req.user!.user_id,
            tenantId: req.user!.tenant_id,
          });
          return reply.send(
            ok({
              archived: true,
              cliente_id: res.cliente_id,
              passageiros_arrastados: res.passageiros_arrastados,
            }),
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

  // ---------------------- POST /clientes/:id/restore ---------------------
  app.post<{ Params: { id: string } }>(
    '/clientes/:id/restore',
    { preHandler: authPreHandler },
    async (req, reply) => {
      if (!(await requireRole(req, reply, ['admin']))) return;
      return withTenantContext(req, async () => {
        const existing = await prismaBase.cliente.findFirst({
          where: { id: req.params.id },
        });
        if (!existing) {
          return reply.code(404).send(fail('NOT_FOUND', 'Cliente não encontrado', 'id'));
        }
        if (!(await tenantGuard(reply, existing, 'Cliente'))) return;
        try {
          const res = await restoreCliente({
            clienteId: req.params.id,
            userId: req.user!.user_id,
            tenantId: req.user!.tenant_id,
          });
          return reply.send(
            ok({
              restored: true,
              cliente_id: res.cliente_id,
              passageiros_restaurados: res.passageiros_restaurados,
            }),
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

  // --------------------- GET /clientes/:id/historico ---------------------
  // Phase 4+ will populate by UNION SELECT over emissões / transferências /
  // movimentações / demandas. Today: empty + typed contract.
  app.get<{ Params: { id: string } }>(
    '/clientes/:id/historico',
    { preHandler: authPreHandler },
    async (req, reply) => {
      return withTenantContext(req, async () => {
        const cliente = await prismaBase.cliente.findFirst({
          where: { id: req.params.id },
        });
        if (!cliente) {
          return reply.code(404).send(fail('NOT_FOUND', 'Cliente não encontrado', 'id'));
        }
        if (!(await tenantGuard(reply, cliente, 'Cliente'))) return;
        const payload: HistoricoResponse = { items: [], has_more: false };
        return reply.send(ok(payload));
      });
    },
  );
}
