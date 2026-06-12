/**
 * Onboarding PUBLIC endpoints (Plan 02-04, D-11..D-16, SEC-04).
 *
 *   GET  /api/v1/public/onboarding/:token   form schema + tenant name
 *   POST /api/v1/public/onboarding/:token   submit (LGPD server-captured)
 *
 * NO auth, NO tenant context — token is the only credential.
 * Rate-limit 10/min/IP (D-11) — overrides the global 100/min in app.ts.
 *
 * LGPD aceite_em/ip/user_agent are captured SERVER-SIDE from req — body
 * input for those fields is silently ignored (T-02-19 anti-forgery).
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  ok,
  fail,
  failMany,
  submitOnboardingSchema,
  ONBOARDING_FORM_SCHEMA,
} from '@gestormilhas/shared';
import { zodIssuesToApiErrors } from '../lib/zod-issues.js';
import { ServiceError } from '../lib/service-error.js';
import {
  getOnboardingFormByToken,
  submitOnboarding,
} from '../services/onboarding.js';

const PUBLIC_RATE_LIMIT = {
  rateLimit: {
    max: 10,
    timeWindow: '1 minute',
    keyGenerator: (req: FastifyRequest) => req.ip,
  },
};

export async function publicOnboardingRoutes(app: FastifyInstance): Promise<void> {
  // -------------------- GET /public/onboarding/:token -------------------
  app.get<{ Params: { token: string } }>(
    '/public/onboarding/:token',
    { config: PUBLIC_RATE_LIMIT },
    async (req, reply) => {
      const form = await getOnboardingFormByToken(req.params.token);
      if (!form) {
        return reply.code(404).send(fail('FORM_NOT_FOUND', 'Formulário não encontrado', 'token'));
      }
      if (form.status === 'importado' || form.status === 'descartado') {
        return reply.code(410).send(fail('FORM_GONE', 'Formulário não está mais disponível', 'token'));
      }
      return reply.send(
        ok({
          tenant_nome: form.tenant.nome,
          status: form.status as 'enviado' | 'respondido',
          schema: ONBOARDING_FORM_SCHEMA,
        }),
      );
    },
  );

  // -------------------- POST /public/onboarding/:token ------------------
  app.post<{ Params: { token: string } }>(
    '/public/onboarding/:token',
    { config: PUBLIC_RATE_LIMIT },
    async (req, reply) => {
      const parsed = submitOnboardingSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send(failMany(zodIssuesToApiErrors(parsed.error), 'Validation failed'));
      }
      const ip = req.ip ?? null;
      const ua = typeof req.headers['user-agent'] === 'string'
        ? req.headers['user-agent']
        : null;
      try {
        const result = await submitOnboarding({
          token: req.params.token,
          payload: parsed.data,
          ip,
          userAgent: ua,
        });
        return reply.send(ok({ ok: true, form_id: result.form_id }));
      } catch (err) {
        if (err instanceof ServiceError) {
          const status =
            err.code === 'FORM_NOT_FOUND'
              ? 404
              : err.code === 'FORM_GONE'
                ? 410
                : 409;
          return reply.code(status).send(fail(err.code, err.message, err.field));
        }
        throw err;
      }
    },
  );
}
