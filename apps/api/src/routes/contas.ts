/**
 * Conta endpoints (Plan 03-02).
 *
 *   POST   /api/v1/clientes/:clienteId/contas
 *   GET    /api/v1/clientes/:clienteId/contas
 *   GET    /api/v1/contas/:id
 *   PATCH  /api/v1/contas/:id
 *   DELETE /api/v1/contas/:id
 *
 * All endpoints require auth (Bearer + tenant context). Cross-tenant retorna
 * 404 (mesmo padrão de clientes — não vaza existência). Mutations escrevem
 * audit `conta_programa_*` via service layer.
 *
 * Saldo + CPM SEMPRE derivados de `v_saldo_conta` (D-17). Nenhum endpoint
 * retorna agregação cross-programa (LC-07).
 */
import type { FastifyInstance } from 'fastify';
import {
  ok,
  fail,
  failMany,
  createContaSchema,
  updateContaSchema,
  updateContaForbiddenKeys,
} from '@gestormilhas/shared';
import { authPreHandler, withTenantContext } from '../middleware/auth.js';
import { prismaBase } from '../lib/prisma.js';
import { zodIssuesToApiErrors } from '../lib/zod-issues.js';
import { ServiceError } from '../lib/service-error.js';
import {
  serializeConta,
  serializeContaDetail,
  serializeSaldo,
} from '../lib/serialize-conta.js';
import {
  createConta,
  listContasByCliente,
  getContaWithSaldo,
  updateConta,
  archiveConta,
} from '../services/contas.js';

function mapServiceErrorStatus(code: string): number {
  switch (code) {
    case 'NOT_FOUND':
      return 404;
    case 'CONTA_DUPLICATE':
    case 'CONTA_HAS_MOVIMENTACOES':
      return 409;
    default:
      return 400;
  }
}

export async function contasRoutes(app: FastifyInstance): Promise<void> {
  // ------------------ POST /clientes/:clienteId/contas -------------------
  app.post<{ Params: { clienteId: string } }>(
    '/clientes/:clienteId/contas',
    { preHandler: authPreHandler },
    async (req, reply) => {
      const parsed = createContaSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send(failMany(zodIssuesToApiErrors(parsed.error), 'Validation failed'));
      }
      return withTenantContext(req, async () => {
        try {
          const conta = await createConta({
            data: { ...parsed.data, cliente_id: req.params.clienteId },
            tenantId: req.user!.tenant_id,
            userId: req.user!.user_id,
          });
          // Conta acabou de ser criada — saldo é vazio. Evita query desnecessária.
          return reply
            .code(201)
            .send(ok({ conta: serializeConta(conta, serializeSaldo(null)) }));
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

  // ------------------ GET /clientes/:clienteId/contas --------------------
  app.get<{ Params: { clienteId: string } }>(
    '/clientes/:clienteId/contas',
    { preHandler: authPreHandler },
    async (req, reply) => {
      return withTenantContext(req, async () => {
        // Cliente existe + não arquivado? → 404 caso contrário (não vaza existência).
        const cliente = await prismaBase.cliente.findFirst({
          where: {
            id: req.params.clienteId,
            tenant_id: req.user!.tenant_id,
            deleted_at: null,
          },
          select: { id: true },
        });
        if (!cliente) {
          return reply
            .code(404)
            .send(fail('NOT_FOUND', 'Cliente não encontrado', 'cliente_id'));
        }
        const items = await listContasByCliente({
          clienteId: req.params.clienteId,
          tenantId: req.user!.tenant_id,
        });
        return reply.send(ok({ items }));
      });
    },
  );

  // -------------------------- GET /contas/:id ---------------------------
  app.get<{ Params: { id: string } }>(
    '/contas/:id',
    { preHandler: authPreHandler },
    async (req, reply) => {
      return withTenantContext(req, async () => {
        const result = await getContaWithSaldo({
          id: req.params.id,
          tenantId: req.user!.tenant_id,
        });
        if (!result) {
          return reply.code(404).send(fail('NOT_FOUND', 'Conta não encontrada', 'id'));
        }
        return reply.send(
          ok({ conta: serializeContaDetail(result.row, result.saldo) }),
        );
      });
    },
  );

  // -------------------------- PATCH /contas/:id -------------------------
  app.patch<{ Params: { id: string } }>(
    '/contas/:id',
    { preHandler: authPreHandler },
    async (req, reply) => {
      // Rejeita campos imutáveis ANTES do Zod (que ignora unknown keys em .partial()).
      const body = (req.body ?? {}) as Record<string, unknown>;
      for (const k of updateContaForbiddenKeys) {
        if (k in body) {
          return reply
            .code(400)
            .send(
              fail(
                'IMMUTABLE_FIELD',
                `Campo "${k}" não pode ser alterado via PATCH (owned pelo livro-caixa/lembrete)`,
                k,
              ),
            );
        }
      }
      const parsed = updateContaSchema.safeParse(body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send(failMany(zodIssuesToApiErrors(parsed.error), 'Validation failed'));
      }
      return withTenantContext(req, async () => {
        try {
          await updateConta({
            id: req.params.id,
            data: parsed.data,
            tenantId: req.user!.tenant_id,
            userId: req.user!.user_id,
          });
          // Re-fetch para incluir saldo + precisa_conferir no response.
          const result = await getContaWithSaldo({
            id: req.params.id,
            tenantId: req.user!.tenant_id,
          });
          if (!result) {
            return reply
              .code(404)
              .send(fail('NOT_FOUND', 'Conta não encontrada', 'id'));
          }
          return reply.send(
            ok({ conta: serializeContaDetail(result.row, result.saldo) }),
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

  // ------------------------- DELETE /contas/:id -------------------------
  app.delete<{ Params: { id: string } }>(
    '/contas/:id',
    { preHandler: authPreHandler },
    async (req, reply) => {
      return withTenantContext(req, async () => {
        try {
          const conta = await archiveConta({
            id: req.params.id,
            tenantId: req.user!.tenant_id,
            userId: req.user!.user_id,
          });
          return reply.send(ok({ archived: true, conta_id: conta.id }));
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
