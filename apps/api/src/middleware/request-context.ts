/**
 * AsyncLocalStorage-backed request context (D-10).
 *
 * Every authenticated request runs inside `runWithContext({...})`; any code
 * deeper in the call stack can read the tenant_id / user_id / role without
 * threading them through function signatures. The Prisma `$extends` tenant
 * filter (middleware/tenant.ts) is the primary consumer.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContext {
  tenantId: string;
  userId: string;
  role: 'admin' | 'operador';
  ip?: string;
  userAgent?: string;
}

const als = new AsyncLocalStorage<RequestContext>();

export class MissingTenantContextError extends Error {
  constructor(where: string) {
    super(`MissingTenantContextError: no request context at ${where}`);
    this.name = 'MissingTenantContextError';
  }
}

export function runWithContext<T>(ctx: RequestContext, fn: () => Promise<T> | T): Promise<T> | T {
  return als.run(ctx, fn);
}

export function getContext(): RequestContext | undefined {
  return als.getStore();
}

export function getCurrentTenantId(): string {
  const ctx = als.getStore();
  if (!ctx?.tenantId) throw new MissingTenantContextError('getCurrentTenantId');
  return ctx.tenantId;
}

export function getCurrentUserId(): string {
  const ctx = als.getStore();
  if (!ctx?.userId) throw new MissingTenantContextError('getCurrentUserId');
  return ctx.userId;
}

export function getCurrentRole(): 'admin' | 'operador' {
  const ctx = als.getStore();
  if (!ctx?.role) throw new MissingTenantContextError('getCurrentRole');
  return ctx.role;
}
