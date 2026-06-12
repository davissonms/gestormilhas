import type { FastifyInstance } from 'fastify';
import { healthRoutes } from './health.js';
import { authRoutes } from './auth.js';
import { clientesRoutes } from './clientes.js';
import { testOnlyRoutes } from './_test-only.js';
import { env } from '../config/env.js';

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  await app.register(
    async (api) => {
      await healthRoutes(api);
      await authRoutes(api);
      await clientesRoutes(api);
      if (env.NODE_ENV === 'test') {
        await testOnlyRoutes(api);
      }
    },
    { prefix: '/api/v1' },
  );
}
