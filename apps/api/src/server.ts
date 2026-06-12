/**
 * API entrypoint — boot Fastify and listen on env.API_PORT.
 */
import { buildApp } from './app.js';
import { env } from './config/env.js';

async function main(): Promise<void> {
  const app = await buildApp();
  try {
    await app.listen({ port: env.API_PORT, host: '0.0.0.0' });
    app.log.info({ port: env.API_PORT }, 'API up');
  } catch (err) {
    app.log.error({ err }, 'Failed to start');
    process.exit(1);
  }
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
