import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    testTimeout: 30000,
    hookTimeout: 30000,
    pool: 'forks',
    poolOptions: {
      forks: {
        singleFork: true,
      },
    },
    globalSetup: './test/setup.ts',
    setupFiles: ['./test/env-bootstrap.ts'],
    include: ['test/**/*.test.ts'],
  },
});
