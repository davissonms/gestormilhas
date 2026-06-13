/**
 * POST /api/v1/contas/:id/atualizar-saldo — conferência mensal manual
 * (Plan 03-04, PROG-03/04).
 *
 * Envelope:
 *   - 200 status:'igual' → ok({ status, saldo_calculado, saldo_informado,
 *     saldo_atualizado_em (ISO date), proximo_lembrete_saldo (ISO date) })
 *   - 400 SALDO_DIVERGENTE → success:false + errors=[{code,message,field}] +
 *     data populado com { saldo_calculado, saldo_informado, diferenca,
 *     sugestao_ajuste:{tipo,quantidade} }. **Quebra ligeira do padrão**
 *     (success:false geralmente zera data); registrado como Tech Debt (M-#4
 *     do plan-check 03-04) para consolidação em Phase 6.
 *   - 400 multi-error Zod para body inválido
 *   - 400 CONTA_INATIVA quando status=inativa
 *   - 404 NOT_FOUND para conta inexistente / outro tenant
 */
import type { FastifyInstance } from 'fastify';
import type { ApiError, ApiResponse } from '@gestormilhas/shared';
import {
  ok,
  fail,
  failMany,
  atualizarSaldoSchema,
} from '@gestormilhas/shared';
import { authPreHandler, withTenantContext } from '../middleware/auth.js';
import { zodIssuesToApiErrors } from '../lib/zod-issues.js';
import { ServiceError } from '../lib/service-error.js';
import { conferirSaldoManual } from '../services/atualizar-saldo.js';

function mapStatus(code: string): number {
  switch (code) {
    case 'NOT_FOUND':
      return 404;
    case 'CONTA_INATIVA':
      return 400;
    default:
      return 400;
  }
}

/** ISO date string yyyy-mm-dd (sem tempo) para campos `@db.Date`. */
function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export async function atualizarSaldoRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Params: { id: string } }>(
    '/contas/:id/atualizar-saldo',
    { preHandler: authPreHandler },
    async (req, reply) => {
      const parsed = atualizarSaldoSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send(failMany(zodIssuesToApiErrors(parsed.error), 'Validation failed'));
      }
      return withTenantContext(req, async () => {
        try {
          const result = await conferirSaldoManual({
            contaId: req.params.id,
            saldoInformado: parsed.data.saldo_informado,
            data: parsed.data.data,
            tenantId: req.user!.tenant_id,
            userId: req.user!.user_id,
          });

          if (result.status === 'igual') {
            return reply.send(
              ok({
                status: 'igual' as const,
                saldo_calculado: result.saldo_calculado,
                saldo_informado: result.saldo_informado,
                saldo_atualizado_em: toIsoDate(result.saldo_atualizado_em),
                proximo_lembrete_saldo: toIsoDate(result.proximo_lembrete_saldo),
              }),
            );
          }

          // Divergente — envelope manual: success:false + data populado.
          // M-#4 do plan-check (aceito como Tech Debt da Phase 6).
          const error: ApiError = {
            code: 'SALDO_DIVERGENTE',
            field: 'saldo_informado',
            message: `Saldo divergente: calculado=${result.saldo_calculado}, informado=${result.saldo_informado}, diferença=${result.diferenca}`,
          };
          const envelope: ApiResponse<typeof result> = {
            success: false,
            data: result,
            message: 'Saldo divergente',
            timestamp: new Date().toISOString(),
            errors: [error],
          };
          return reply.code(400).send(envelope);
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
