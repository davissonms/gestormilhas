/**
 * Flat ESLint config (ESLint 9).
 *
 * Phase 1 left a `.eslintrc.cjs` legacy config in place; under ESLint 9 the
 * default lookup is flat-config only, so `pnpm -r lint` failed silently if
 * anyone actually ran it (Rule 3 deviation 02-01: pre-existing breakage fixed
 * because Phase 2 needs the custom `@gestormilhas` rule to gate CI).
 *
 * Scopes:
 *   - apps/api/src + test → tenant-isolation rule + base TS recommended
 *   - apps/web/src        → TS recommended (React rules can be added later)
 *   - packages/shared/src + tests → TS recommended
 *   - packages/ui/src     → TS recommended
 *   - eslint-plugin-gestormilhas/* → CommonJS plugin source; ignored for now
 */
import tseslint from '@typescript-eslint/eslint-plugin';
import tsparser from '@typescript-eslint/parser';
import js from '@eslint/js';
import gestor from '@gestormilhas/eslint-plugin';

const TS_GLOBS = [
  'apps/api/src/**/*.ts',
  'apps/api/test/**/*.ts',
  'apps/web/src/**/*.{ts,tsx}',
  'packages/shared/src/**/*.ts',
  'packages/ui/src/**/*.{ts,tsx}',
];

export default [
  {
    ignores: [
      '**/dist/**',
      '**/build/**',
      '**/node_modules/**',
      '**/.turbo/**',
      '**/.next/**',
      '**/coverage/**',
      'packages/ui/huashu-source/**',
      'packages/eslint-plugin-gestormilhas/**',
      '**/*.cjs',
    ],
  },
  js.configs.recommended,
  {
    files: TS_GLOBS,
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
      },
      globals: {
        process: 'readonly',
        console: 'readonly',
        Buffer: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        module: 'readonly',
        require: 'readonly',
        global: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        setImmediate: 'readonly',
        URL: 'readonly',
        URLSearchParams: 'readonly',
        fetch: 'readonly',
      },
    },
    plugins: {
      '@typescript-eslint': tseslint,
    },
    rules: {
      ...tseslint.configs.recommended.rules,
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-undef': 'off',
    },
  },
  {
    files: ['apps/api/src/**/*.ts'],
    plugins: {
      '@gestormilhas': gestor,
    },
    rules: {
      '@gestormilhas/no-prisma-raw-without-tenant-filter': [
        'error',
        {
          allowFiles: [
            'apps/api/src/lib/encryption.ts',
            'apps/api/src/lib/audit.ts',
            'apps/api/src/routes/health.ts',
            // Phase 3 D-08: services/contas.ts uses $queryRaw to JOIN
            // v_saldo_conta (view sem tenant_id) with conta_programa cp
            // filtering cp.tenant_id = ${ctx.tenantId}::uuid. JOIN tenant-safe.
            'apps/api/src/services/contas.ts',
          ],
        },
      ],
    },
  },
];
