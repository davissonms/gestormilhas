/**
 * Audit helper (D-20). Append-only writes to `audit_logs` via prismaBase
 * (bypasses the tenant `$extends` — audit is infra).
 *
 * NEVER throws — audit failures must not break the request. Errors are logged
 * via the app logger.
 */
import { prismaBase } from './prisma.js';
import { logger } from './logger.js';
import { getContext } from '../middleware/request-context.js';

export interface AuditArgs {
  action: string;
  tenant_id?: string;
  user_id?: string | null;
  entity_type?: string;
  entity_id?: string | null;
  ip?: string | null;
  user_agent?: string | null;
  payload?: Record<string, unknown>;
}

export async function audit(args: AuditArgs): Promise<void> {
  try {
    const ctx = getContext();
    const tenant_id = args.tenant_id ?? ctx?.tenantId;
    if (!tenant_id) {
      logger.warn({ action: args.action }, 'audit: no tenant_id available — skipping row');
      return;
    }
    await prismaBase.auditLog.create({
      data: {
        tenant_id,
        user_id: args.user_id ?? ctx?.userId ?? null,
        action: args.action,
        entity_type: args.entity_type ?? null,
        entity_id: args.entity_id ?? null,
        ip: args.ip ?? ctx?.ip ?? null,
        user_agent: args.user_agent ?? ctx?.userAgent ?? null,
        payload: (args.payload ?? {}) as object,
      },
    });
  } catch (err) {
    logger.error({ err, action: args.action }, 'audit: failed to write row');
  }
}
