'use strict';

/**
 * Rule: no-prisma-raw-without-tenant-filter
 *
 * Disallows Prisma raw query / execute calls ($queryRaw, $queryRawUnsafe,
 * $executeRaw, $executeRawUnsafe) that do not reference `tenant_id` in their
 * source text. Defense-in-depth for the tenant-isolation $extends middleware:
 * raw queries bypass the extension and must filter explicitly.
 *
 * Options:
 *   { allowFiles: string[] } — list of path suffixes; if `context.getFilename()`
 *   ends with any of them, the rule is bypassed in that file. Use for files
 *   that legitimately query non-tenant-scoped data (e.g. truncate helpers,
 *   migrations, audit ingest, encryption smoke).
 *
 * Detection is substring-based (`/tenant_id/`) — a comment containing
 * `tenant_id` would silently bypass. Accepted MVP trade-off; the real
 * isolation guarantee is the `tenantExtension` $extends middleware, and this
 * lint rule is a secondary check to surface new $queryRaw additions in PR.
 */

const RAW_METHODS = new Set([
  '$queryRaw',
  '$queryRawUnsafe',
  '$executeRaw',
  '$executeRawUnsafe',
]);

function getMethodName(node) {
  // node is either CallExpression or TaggedTemplateExpression
  const target =
    node.type === 'TaggedTemplateExpression' ? node.tag : node.callee;
  if (!target || target.type !== 'MemberExpression') return null;
  if (target.property.type !== 'Identifier') return null;
  return target.property.name;
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow Prisma $queryRaw / $executeRaw without an explicit tenant_id filter',
    },
    schema: [
      {
        type: 'object',
        properties: {
          allowFiles: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      missingTenant:
        'Prisma raw query "{{method}}" must include a tenant_id filter (or whitelist file via allowFiles).',
    },
  },
  create(context) {
    const filename =
      typeof context.getFilename === 'function'
        ? context.getFilename()
        : context.filename || '<input>';
    const opts = (context.options && context.options[0]) || {};
    const allowFiles = Array.isArray(opts.allowFiles) ? opts.allowFiles : [];
    if (allowFiles.some((p) => filename.endsWith(p))) return {};

    const sourceCode =
      typeof context.getSourceCode === 'function'
        ? context.getSourceCode()
        : context.sourceCode;

    function check(node) {
      const method = getMethodName(node);
      if (!method || !RAW_METHODS.has(method)) return;
      const text = sourceCode.getText(node);
      if (!/tenant_id/i.test(text)) {
        context.report({
          node,
          messageId: 'missingTenant',
          data: { method },
        });
      }
    }

    return {
      TaggedTemplateExpression: check,
      CallExpression: check,
    };
  },
};
