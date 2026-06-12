'use strict';

const { RuleTester } = require('eslint');
const rule = require('../lib/no-prisma-raw-without-tenant-filter');

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
  },
});

tester.run('no-prisma-raw-without-tenant-filter', rule, {
  valid: [
    {
      code: 'prisma.$queryRaw`SELECT x FROM y WHERE tenant_id = ${tid}`;',
    },
    {
      code: 'prismaBase.$executeRaw`UPDATE z SET a=1 WHERE id=${id} AND tenant_id=${t}`;',
    },
    {
      code: "prisma.$queryRawUnsafe('SELECT * FROM clientes WHERE tenant_id = $1', t);",
    },
    {
      // allowlisted file
      filename: '/abs/path/to/apps/api/src/lib/encryption.ts',
      code: "prisma.$queryRaw`SELECT * FROM phase1_pii_smoke`;",
      options: [{ allowFiles: ['apps/api/src/lib/encryption.ts'] }],
    },
    {
      // non-raw method — ignored
      code: 'prisma.user.findMany({ where: { id: 1 } });',
    },
  ],
  invalid: [
    {
      code: 'prisma.$queryRaw`SELECT * FROM clientes`;',
      errors: [{ messageId: 'missingTenant' }],
    },
    {
      code: "prismaBase.$queryRawUnsafe('DELETE FROM passageiros');",
      errors: [{ messageId: 'missingTenant' }],
    },
    {
      code: 'prisma.$executeRaw`UPDATE clientes SET nome=${n} WHERE id=${id}`;',
      errors: [{ messageId: 'missingTenant' }],
    },
  ],
});

// node --test reporter recognizes this as a passing test (no thrown errors).
require('node:test').test('no-prisma-raw-without-tenant-filter', () => {});
