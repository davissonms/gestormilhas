/**
 * Fastify app factory.
 *
 * Plugin order: helmet → cors → cookie → rate-limit → routes.
 * Global error handler wraps every uncaught exception in the canonical envelope.
 */
import Fastify, { type FastifyInstance } from 'fastify';
import helmet from '@fastify/helmet';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import { failMany, fail } from '@gestormilhas/shared';
import type { LoggerOptions } from 'pino';
import { env } from './config/env.js';
import { buildLogger } from './lib/logger.js';
import { registerRoutes } from './routes/index.js';
import { MissingTenantContextError } from './middleware/request-context.js';

export interface BuildAppOptions {
  loggerOptions?: LoggerOptions | false;
  loggerStream?: NodeJS.WritableStream;
}

export async function buildApp(opts: BuildAppOptions = {}): Promise<FastifyInstance> {
  const logger = opts.loggerStream
    ? buildLogger(opts.loggerStream)
    : opts.loggerOptions === false
      ? false
      : buildLogger();

  const app = Fastify({
    logger: logger as any,
    disableRequestLogging: false,
    trustProxy: true,
  });

  await app.register(helmet, { contentSecurityPolicy: false });

  await app.register(cors, {
    origin: env.WEB_ORIGIN,
    credentials: true,
  });

  await app.register(cookie);

  await app.register(rateLimit, {
    global: true,
    max: 100,
    timeWindow: '1 minute',
    keyGenerator: (req) => req.ip,
    errorResponseBuilder: () => ({
      success: false,
      data: null,
      message: 'Rate limit exceeded',
      timestamp: new Date().toISOString(),
      errors: [{ code: 'RATE_LIMITED', message: 'Too many requests' }],
    }),
  });

  app.setErrorHandler((err, req, reply) => {
    // Fastify validation errors
    if ((err as any).validation) {
      const items = ((err as any).validation as Array<{ message?: string; instancePath?: string }>).map(
        (v) => ({
          code: 'VALIDATION_ERROR',
          message: v.message ?? 'Invalid',
          field: v.instancePath?.replace(/^\//, '') || undefined,
        }),
      );
      return reply.code(400).send(failMany(items, 'Validation failed'));
    }
    if (err instanceof MissingTenantContextError) {
      req.log.error({ err }, 'Missing tenant context — refusing request');
      return reply.code(500).send(fail('INTERNAL_ERROR', 'Tenant context missing'));
    }
    if (
      (err as any).statusCode === 429 ||
      (err as any).code === 'FST_ERR_RATE_LIMIT' ||
      (err as any).message === 'Rate limit exceeded'
    ) {
      return reply.code(429).send(fail('RATE_LIMITED', 'Too many requests'));
    }
    req.log.error({ err }, 'Unhandled error');
    return reply.code(500).send(fail('INTERNAL_ERROR', 'Internal server error'));
  });

  await registerRoutes(app);

  return app;
}
