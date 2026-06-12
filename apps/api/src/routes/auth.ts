/**
 * Auth routes (D-27).
 *
 *   POST /api/v1/auth/login    — email+password → 200 envelope { access_token, user } + refresh cookie
 *   POST /api/v1/auth/logout   — revoke refresh + clear cookie
 *   POST /api/v1/auth/refresh  — rotate refresh + new access token
 *   GET  /api/v1/auth/me       — current user (requires auth)
 *
 * Login is rate-limited per-IP at 10/min (T-01-C-06).
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ok, fail, loginSchema } from '@gestormilhas/shared';
import { prismaBase } from '../lib/prisma.js';
import { verifyPassword } from '../lib/password.js';
import {
  signAccessToken,
  issueRefreshToken,
  verifyRefreshToken,
  hashRefreshToken,
} from '../lib/jwt.js';
import { audit } from '../lib/audit.js';
import { env } from '../config/env.js';
import { authPreHandler, withTenantContext } from '../middleware/auth.js';

const REFRESH_COOKIE = 'refresh_token';
const REFRESH_COOKIE_PATH = '/api/v1/auth';

function setRefreshCookie(reply: FastifyReply, token: string, expiresAt: Date): void {
  reply.setCookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: REFRESH_COOKIE_PATH,
    expires: expiresAt,
  });
}

function clearRefreshCookie(reply: FastifyReply): void {
  reply.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH });
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  // ---- POST /auth/login ----
  app.post(
    '/auth/login',
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '1 minute',
          keyGenerator: (req: FastifyRequest) => req.ip,
        },
      },
    },
    async (req, reply) => {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send(
          fail(
            'VALIDATION_ERROR',
            'Invalid credentials shape',
            parsed.error.issues[0]?.path.join('.') ?? undefined,
          ),
        );
      }
      const { email, password } = parsed.data;
      const ip = req.ip;
      const user_agent = String(req.headers['user-agent'] ?? '');

      // Cross-tenant by design (one identity surface). Use raw client.
      const user = await prismaBase.user.findFirst({
        where: { email: email.toLowerCase(), deleted_at: null },
      });

      if (!user || !user.ativo) {
        await audit({
          action: 'login_failed',
          tenant_id: user?.tenant_id ?? '00000000-0000-0000-0000-000000000000',
          user_id: user?.id ?? null,
          ip,
          user_agent,
          payload: { email: email.toLowerCase(), reason: !user ? 'unknown_email' : 'inactive' },
        });
        return reply
          .code(401)
          .send(fail('AUTH_INVALID_CREDENTIALS', 'Invalid email or password'));
      }

      const passOk = await verifyPassword(password, user.password_hash);
      if (!passOk) {
        await audit({
          action: 'login_failed',
          tenant_id: user.tenant_id,
          user_id: user.id,
          ip,
          user_agent,
          payload: { email: email.toLowerCase(), reason: 'wrong_password' },
        });
        return reply
          .code(401)
          .send(fail('AUTH_INVALID_CREDENTIALS', 'Invalid email or password'));
      }

      const access_token = signAccessToken({
        user_id: user.id,
        tenant_id: user.tenant_id,
        role: user.role,
      });

      const refresh = issueRefreshToken();
      await prismaBase.refreshToken.create({
        data: {
          tenant_id: user.tenant_id,
          user_id: user.id,
          token_hash: refresh.tokenHash,
          expires_at: refresh.expiresAt,
        },
      });

      const tenant = await prismaBase.tenant.findUnique({ where: { id: user.tenant_id } });

      await audit({
        action: 'login_success',
        tenant_id: user.tenant_id,
        user_id: user.id,
        ip,
        user_agent,
      });

      setRefreshCookie(reply, refresh.token, refresh.expiresAt);
      return reply.send(
        ok({
          access_token,
          user: {
            id: user.id,
            email: user.email,
            nome: user.nome,
            role: user.role,
            tenant: tenant
              ? { id: tenant.id, slug: tenant.slug, nome: tenant.nome }
              : null,
          },
        }),
      );
    },
  );

  // ---- POST /auth/logout ----
  app.post('/auth/logout', async (req, reply) => {
    const cookie = req.cookies?.[REFRESH_COOKIE];
    if (cookie) {
      try {
        const tokenHash = hashRefreshToken(cookie);
        const row = await prismaBase.refreshToken.findUnique({ where: { token_hash: tokenHash } });
        if (row && !row.revoked_at) {
          await prismaBase.refreshToken.update({
            where: { id: row.id },
            data: { revoked_at: new Date() },
          });
          await audit({
            action: 'logout',
            tenant_id: row.tenant_id,
            user_id: row.user_id,
            ip: req.ip,
            user_agent: String(req.headers['user-agent'] ?? ''),
          });
        }
      } catch {
        // best-effort
      }
    }
    clearRefreshCookie(reply);
    return reply.send(ok(null, 'logged out'));
  });

  // ---- POST /auth/refresh ----
  app.post('/auth/refresh', async (req, reply) => {
    const cookie = req.cookies?.[REFRESH_COOKIE];
    if (!cookie) {
      return reply.code(401).send(fail('AUTH_TOKEN_INVALID', 'Missing refresh token'));
    }
    let verified;
    try {
      verified = await verifyRefreshToken(cookie);
    } catch (err: any) {
      await audit({
        action: 'refresh_failed',
        tenant_id: '00000000-0000-0000-0000-000000000000',
        ip: req.ip,
        user_agent: String(req.headers['user-agent'] ?? ''),
        payload: { reason: String(err?.message ?? err) },
      });
      return reply.code(401).send(fail('AUTH_TOKEN_INVALID', 'Refresh token invalid'));
    }

    // Rotate: revoke current, issue new.
    const now = new Date();
    await prismaBase.refreshToken.update({
      where: { id: verified.rowId },
      data: { revoked_at: now },
    });
    const fresh = issueRefreshToken();
    await prismaBase.refreshToken.create({
      data: {
        tenant_id: verified.tenant_id,
        user_id: verified.user_id,
        token_hash: fresh.tokenHash,
        expires_at: fresh.expiresAt,
      },
    });
    const user = await prismaBase.user.findUnique({ where: { id: verified.user_id } });
    if (!user || !user.ativo) {
      return reply.code(401).send(fail('AUTH_TOKEN_INVALID', 'User unavailable'));
    }
    const access_token = signAccessToken({
      user_id: user.id,
      tenant_id: user.tenant_id,
      role: user.role,
    });
    await audit({
      action: 'refresh',
      tenant_id: user.tenant_id,
      user_id: user.id,
      ip: req.ip,
      user_agent: String(req.headers['user-agent'] ?? ''),
    });
    setRefreshCookie(reply, fresh.token, fresh.expiresAt);
    return reply.send(ok({ access_token }));
  });

  // ---- GET /auth/me ----
  app.get('/auth/me', { preHandler: authPreHandler }, async (req, reply) => {
    return withTenantContext(req, async () => {
      const user = await prismaBase.user.findUnique({ where: { id: req.user!.user_id } });
      if (!user) return reply.code(404).send(fail('INTERNAL_ERROR', 'User not found'));
      const tenant = await prismaBase.tenant.findUnique({ where: { id: user.tenant_id } });
      return reply.send(
        ok({
          id: user.id,
          email: user.email,
          nome: user.nome,
          role: user.role,
          tenant: tenant ? { id: tenant.id, slug: tenant.slug, nome: tenant.nome } : null,
        }),
      );
    });
  });
}
