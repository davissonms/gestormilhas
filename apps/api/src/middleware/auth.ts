/**
 * Auth preHandler (D-08, D-10).
 *
 * 1. Read `Authorization: Bearer <token>` — missing → 401 AUTH_UNAUTHORIZED.
 * 2. Verify the access token (HS256). Expired → 401 AUTH_TOKEN_EXPIRED.
 *    Invalid → 401 AUTH_TOKEN_INVALID.
 * 3. Decorate `req.user` and wrap the request lifecycle in `runWithContext`
 *    so deeper Prisma queries pick up `tenantId` from AsyncLocalStorage.
 */
import type { FastifyReply, FastifyRequest, preHandlerAsyncHookHandler } from 'fastify';
import { fail } from '@gestormilhas/shared';
import { verifyAccessToken } from '../lib/jwt.js';
import { runWithContext } from './request-context.js';

declare module 'fastify' {
  interface FastifyRequest {
    user?: {
      user_id: string;
      tenant_id: string;
      role: 'admin' | 'operador';
    };
  }
}

export const authPreHandler: preHandlerAsyncHookHandler = async (
  req: FastifyRequest,
  reply: FastifyReply,
) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return reply.code(401).send(fail('AUTH_UNAUTHORIZED', 'Missing bearer token'));
  }
  const token = header.slice('Bearer '.length).trim();
  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch (err: any) {
    if (err?.name === 'TokenExpiredError') {
      return reply.code(401).send(fail('AUTH_TOKEN_EXPIRED', 'Access token expired'));
    }
    return reply.code(401).send(fail('AUTH_TOKEN_INVALID', 'Access token invalid'));
  }
  req.user = {
    user_id: payload.user_id,
    tenant_id: payload.tenant_id,
    role: payload.role,
  };
};

/**
 * Wraps the rest of a route handler in an AsyncLocalStorage scope carrying
 * the tenant context. Called by routes that need tenant-scoped Prisma access.
 */
export function withTenantContext<T>(
  req: FastifyRequest,
  fn: () => Promise<T>,
): Promise<T> {
  if (!req.user) throw new Error('withTenantContext called without auth');
  return Promise.resolve(
    runWithContext(
      {
        tenantId: req.user.tenant_id,
        userId: req.user.user_id,
        role: req.user.role,
        ip: req.ip,
        userAgent: String(req.headers['user-agent'] ?? ''),
      },
      fn,
    ),
  );
}
