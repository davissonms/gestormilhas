import type { FastifyInstance } from 'fastify';
import { healthRoutes } from './health.js';
import { authRoutes } from './auth.js';
import { clientesRoutes } from './clientes.js';
import { passageirosRoutes } from './passageiros.js';
import { onboardingRoutes } from './onboarding.js';
import { publicOnboardingRoutes } from './public-onboarding.js';
import { contasRoutes } from './contas.js';
import { movimentacoesRoutes } from './movimentacoes.js';
import { atualizarSaldoRoutes } from './atualizar-saldo.js';
import { lembretesRoutes } from './lembretes.js';

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  await app.register(
    async (api) => {
      await healthRoutes(api);
      await authRoutes(api);
      await clientesRoutes(api);
      await passageirosRoutes(api);
      await onboardingRoutes(api);
      await publicOnboardingRoutes(api);
      await contasRoutes(api);
      await movimentacoesRoutes(api);
      await atualizarSaldoRoutes(api);
      await lembretesRoutes(api);
    },
    { prefix: '/api/v1' },
  );
}
