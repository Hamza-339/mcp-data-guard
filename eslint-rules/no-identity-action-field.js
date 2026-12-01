/**
 * ADR-0003: identity comes only from launch context, never from a request
 * argument. Flags any `z.object({...})` whose top-level shape declares a
 * principal / user / identity field, which would let the model assert who
 * it's acting as.
 */

// Substring match (not exact), so compound names like `principalId`,
// `actorId`, or `currentUser` are caught too, not just the bare word.
const FORBIDDEN_SUBSTRINGS = ['principal', 'user', 'identity', 'actor'];

function isForbiddenKey(key) {
  const lowerKey = key.toLowerCase();
  return FORBIDDEN_SUBSTRINGS.some((term) => lowerKey.includes(term));
}

function isZodObjectCall(node) {
  return (
    node.callee.type === 'MemberExpression' &&
    !node.callee.computed &&
    node.callee.object.type === 'Identifier' &&
    node.callee.object.name === 'z' &&
    node.callee.property.type === 'Identifier' &&
    node.callee.property.name === 'object'
  );
}

function keyName(property) {
  if (property.type !== 'Property') return null;
  if (property.key.type === 'Identifier') return property.key.name;
  if (property.key.type === 'Literal' && typeof property.key.value === 'string') {
    return property.key.value;
  }
  return null;
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow a principal/user/identity field on any Action input schema (ADR-0003).',
    },
    schema: [],
    messages: {
      noIdentityField:
        'Action input schemas may not carry a "{{key}}" field — identity comes only from launch context, never from the model.',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (!isZodObjectCall(node)) return;
        const [shape] = node.arguments;
        if (!shape || shape.type !== 'ObjectExpression') return;

        for (const property of shape.properties) {
          const key = keyName(property);
          if (key && isForbiddenKey(key)) {
            context.report({ node: property, messageId: 'noIdentityField', data: { key } });
          }
        }
      },
    };
  },
};
