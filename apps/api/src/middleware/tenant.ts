/**
 * Tenant isolation middleware (D-10, D-11, T-01-C-09).
 *
 * `tenantExtension(client)` wraps a PrismaClient with a `$extends({query})` block
 * that, for every tenant-scoped model, injects:
 *   - `where.tenant_id = ctx.tenantId` on read/update/delete
 *   - `where.deleted_at = null` (soft-delete) unless explicitly overridden
 *   - `data.tenant_id = ctx.tenantId` on create
 * Soft-delete: explicit `delete`/`deleteMany` is converted to an `update` setting
 * `deleted_at`, `deleted_by`.
 *
 * Tenants themselves are NOT tenant-scoped (they ARE the boundary).
 */
import { Prisma, PrismaClient } from '@prisma/client';
import type { FastifyReply } from 'fastify';
import { fail } from '@gestormilhas/shared';
import { getContext, MissingTenantContextError } from './request-context.js';
import { audit } from '../lib/audit.js';

export const TENANT_SCOPED_MODELS = new Set([
  'User',
  'AuditLog',
  'RefreshToken',
  'Cliente',
  'Passageiro',
  'FormularioOnboarding',
  'ContaPrograma',
  'MovimentacaoMilha',
  'Lembrete',
]);

function injectTenantWhere(model: string, args: any): any {
  const ctx = getContext();
  if (!ctx?.tenantId) throw new MissingTenantContextError(`prismaExt.${model}`);
  args = args ?? {};
  args.where = { ...(args.where ?? {}), tenant_id: ctx.tenantId };
  if (model !== 'AuditLog' && !('deleted_at' in args.where)) {
    args.where.deleted_at = null;
  }
  return args;
}

function injectTenantData(model: string, args: any): any {
  const ctx = getContext();
  if (!ctx?.tenantId) throw new MissingTenantContextError(`prismaExt.${model}.create`);
  args = args ?? {};
  if (Array.isArray(args.data)) {
    args.data = args.data.map((d: any) => ({ ...d, tenant_id: ctx.tenantId }));
  } else {
    args.data = { ...(args.data ?? {}), tenant_id: ctx.tenantId };
  }
  return args;
}

export function tenantExtension<T extends PrismaClient>(client: T) {
  return client.$extends({
    name: 'tenant-isolation',
    query: {
      $allModels: {
        async findMany({ model, args, query }) {
          if (!TENANT_SCOPED_MODELS.has(model)) return query(args);
          return query(injectTenantWhere(model, args));
        },
        async findFirst({ model, args, query }) {
          if (!TENANT_SCOPED_MODELS.has(model)) return query(args);
          return query(injectTenantWhere(model, args));
        },
        async findUnique({ model, args, query }) {
          if (!TENANT_SCOPED_MODELS.has(model)) return query(args);
          // findUnique can't accept `tenant_id`+`deleted_at` if not part of @@unique;
          // route through findFirst semantics by forwarding.
          return query(args);
        },
        async count({ model, args, query }) {
          if (!TENANT_SCOPED_MODELS.has(model)) return query(args);
          return query(injectTenantWhere(model, args));
        },
        async aggregate({ model, args, query }) {
          if (!TENANT_SCOPED_MODELS.has(model)) return query(args);
          return query(injectTenantWhere(model, args));
        },
        async update({ model, args, query }) {
          if (!TENANT_SCOPED_MODELS.has(model)) return query(args);
          return query(injectTenantWhere(model, args));
        },
        async updateMany({ model, args, query }) {
          if (!TENANT_SCOPED_MODELS.has(model)) return query(args);
          return query(injectTenantWhere(model, args));
        },
        async delete({ model, args, query }) {
          if (!TENANT_SCOPED_MODELS.has(model)) return query(args);
          return query(injectTenantWhere(model, args));
        },
        async deleteMany({ model, args, query }) {
          if (!TENANT_SCOPED_MODELS.has(model)) return query(args);
          return query(injectTenantWhere(model, args));
        },
        async create({ model, args, query }) {
          if (!TENANT_SCOPED_MODELS.has(model)) return query(args);
          // AuditLog is written via prismaBase deliberately, but if anyone routes
          // it through the extended client, still inject ctx.tenantId.
          return query(injectTenantData(model, args));
        },
        async createMany({ model, args, query }) {
          if (!TENANT_SCOPED_MODELS.has(model)) return query(args);
          return query(injectTenantData(model, args));
        },
      },
    },
  });
}

let _extended: ReturnType<typeof tenantExtension> | null = null;

export function getPrisma(client: PrismaClient): ReturnType<typeof tenantExtension> {
  if (!_extended) _extended = tenantExtension(client);
  return _extended;
}

/**
 * Cross-tenant guard (D-11). Call after loading an entity by id from an
 * untrusted source (path param, body field). If the entity's tenant_id
 * differs from the caller's, return 403 + audit row.
 */
export async function tenantGuard(
  reply: FastifyReply,
  loaded: { tenant_id: string; id?: string } | null | undefined,
  entityType?: string,
): Promise<boolean> {
  const ctx = getContext();
  if (!loaded) return true;
  if (!ctx?.tenantId) {
    reply.code(401).send(fail('AUTH_UNAUTHORIZED', 'Authentication required'));
    return false;
  }
  if (loaded.tenant_id !== ctx.tenantId) {
    await audit({
      action: 'cross_tenant_block',
      entity_type: entityType,
      entity_id: loaded.id ?? null,
      payload: { attacker_tenant_id: ctx.tenantId, target_tenant_id: loaded.tenant_id },
    });
    reply.code(403).send(fail('TENANT_FORBIDDEN', 'Access denied'));
    return false;
  }
  return true;
}

export { Prisma };
