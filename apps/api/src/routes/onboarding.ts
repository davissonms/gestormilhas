/**
 * Onboarding authenticated endpoints (Plan 02-04).
 *
 *   POST   /api/v1/onboarding/links              create link + QR
 *   GET    /api/v1/onboarding/respostas          list submissions (paginated, filterable by status)
 *   POST   /api/v1/onboarding/:id/importar       transactional import
 *   POST   /api/v1/onboarding/:id/descartar      mark descartado
 *
 * All require auth + tenant context. Cross-tenant access blocked via
 * tenantGuard before invoking the service.
 */
import type { FastifyInstance } from 'fastify';
import { ok, fail } from '@gestormilhas/shared';
import { authPreHandler, withTenantContext } from '../middleware/auth.js';
import { prismaBase } from '../lib/prisma.js';
import { tenantGuard } from '../middleware/tenant.js';
import { maskCpf } from '../lib/encryption.js';
import { ServiceError } from '../lib/service-error.js';
import {
  createOnboardingLink,
  importOnboarding,
  discardOnboarding,
} from '../services/onboarding.js';

function mapServiceErrorStatus(code: string): number {
  switch (code) {
    case 'INVALID_STATE_TRANSITION':
    case 'INVALID_PAYLOAD':
    case 'CPF_DUPLICATE':
      return 409;
    case 'NOT_FOUND':
      return 404;
    case 'TENANT_FORBIDDEN':
      return 403;
    default:
      return 400;
  }
}

interface ResumoShape {
  nome: string | null;
  cpf_masked: string | null;
  passageiros_count: number;
  programas_count: number;
}

function buildResumo(respostas: unknown): ResumoShape {
  const r = (respostas ?? {}) as {
    dados_pessoais?: { nome?: string; cpf?: string };
    passageiros?: unknown[];
    programas_declarados?: unknown[];
  };
  const dp = r.dados_pessoais ?? {};
  return {
    nome: typeof dp.nome === 'string' ? dp.nome : null,
    cpf_masked: typeof dp.cpf === 'string' && dp.cpf.length > 0 ? maskCpf(dp.cpf) : null,
    passageiros_count: Array.isArray(r.passageiros) ? r.passageiros.length : 0,
    programas_count: Array.isArray(r.programas_declarados) ? r.programas_declarados.length : 0,
  };
}

export async function onboardingRoutes(app: FastifyInstance): Promise<void> {
  // ----------------------- POST /onboarding/links -----------------------
  app.post(
    '/onboarding/links',
    { preHandler: authPreHandler },
    async (req, reply) => {
      return withTenantContext(req, async () => {
        const result = await createOnboardingLink({
          userId: req.user!.user_id,
          tenantId: req.user!.tenant_id,
        });
        return reply.code(201).send(ok(result));
      });
    },
  );

  // -------------------- GET /onboarding/respostas -----------------------
  app.get<{
    Querystring: { status?: string; page?: string; pageSize?: string };
  }>(
    '/onboarding/respostas',
    { preHandler: authPreHandler },
    async (req, reply) => {
      const status = req.query?.status;
      const page = Math.max(1, Number(req.query?.page ?? 1) || 1);
      const pageSize = Math.min(100, Math.max(1, Number(req.query?.pageSize ?? 25) || 25));
      const validStatuses = new Set(['enviado', 'respondido', 'importado', 'descartado']);
      if (status && !validStatuses.has(status)) {
        return reply.code(400).send(fail('VALIDATION_ERROR', 'status inválido', 'status'));
      }
      return withTenantContext(req, async () => {
        const where: { tenant_id: string; status?: any } = {
          tenant_id: req.user!.tenant_id,
        };
        if (status) where.status = status;
        const [total, rows] = await Promise.all([
          prismaBase.formularioOnboarding.count({ where }),
          prismaBase.formularioOnboarding.findMany({
            where,
            orderBy: { created_at: 'desc' },
            skip: (page - 1) * pageSize,
            take: pageSize,
          }),
        ]);
        const items = rows.map((r) => ({
          id: r.id,
          token: r.token,
          status: r.status,
          created_at: r.created_at.toISOString(),
          lgpd_aceite_em: r.lgpd_aceite_em ? r.lgpd_aceite_em.toISOString() : null,
          cliente_id: r.cliente_id,
          resumo: buildResumo(r.respostas),
        }));
        return reply.send(ok({ items, page, pageSize, total }));
      });
    },
  );

  // ----------------- GET /onboarding/respostas/:id ----------------------
  app.get<{ Params: { id: string } }>(
    '/onboarding/respostas/:id',
    { preHandler: authPreHandler },
    async (req, reply) => {
      return withTenantContext(req, async () => {
        const form = await prismaBase.formularioOnboarding.findFirst({
          where: { id: req.params.id },
        });
        if (!form) {
          return reply.code(404).send(fail('NOT_FOUND', 'Formulário não encontrado', 'id'));
        }
        if (!(await tenantGuard(reply, form, 'FormularioOnboarding'))) return;
        return reply.send(
          ok({
            id: form.id,
            token: form.token,
            status: form.status,
            cliente_id: form.cliente_id,
            created_at: form.created_at.toISOString(),
            lgpd_aceite_em: form.lgpd_aceite_em ? form.lgpd_aceite_em.toISOString() : null,
            lgpd_aceite_ip: form.lgpd_aceite_ip,
            lgpd_aceite_user_agent: form.lgpd_aceite_user_agent,
            respostas: form.respostas,
            resumo: buildResumo(form.respostas),
          }),
        );
      });
    },
  );

  // ------------------ POST /onboarding/:id/importar ---------------------
  app.post<{ Params: { id: string } }>(
    '/onboarding/:id/importar',
    { preHandler: authPreHandler },
    async (req, reply) => {
      return withTenantContext(req, async () => {
        const form = await prismaBase.formularioOnboarding.findFirst({
          where: { id: req.params.id },
        });
        if (!form) {
          return reply.code(404).send(fail('NOT_FOUND', 'Formulário não encontrado', 'id'));
        }
        if (!(await tenantGuard(reply, form, 'FormularioOnboarding'))) return;
        try {
          const result = await importOnboarding({
            formId: form.id,
            userId: req.user!.user_id,
            tenantId: req.user!.tenant_id,
          });
          return reply.send(ok(result));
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

  // ----------------- POST /onboarding/:id/descartar ---------------------
  app.post<{ Params: { id: string } }>(
    '/onboarding/:id/descartar',
    { preHandler: authPreHandler },
    async (req, reply) => {
      return withTenantContext(req, async () => {
        const form = await prismaBase.formularioOnboarding.findFirst({
          where: { id: req.params.id },
        });
        if (!form) {
          return reply.code(404).send(fail('NOT_FOUND', 'Formulário não encontrado', 'id'));
        }
        if (!(await tenantGuard(reply, form, 'FormularioOnboarding'))) return;
        try {
          await discardOnboarding({
            formId: form.id,
            userId: req.user!.user_id,
            tenantId: req.user!.tenant_id,
          });
          return reply.send(ok({ ok: true }));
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
