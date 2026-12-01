/**
 * ADR-0001: every query is parameterized; SQL is never built by string
 * concatenation or template interpolation. Flags `.query(...)` / `.execute(...)`
 * calls whose first argument is a template literal with interpolated
 * expressions, or a `+` string concatenation.
 */

const QUERY_METHOD_NAMES = new Set(['query', 'execute']);

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow building SQL via string concatenation or template interpolation (ADR-0001).',
    },
    schema: [],
    messages: {
      noTemplateInterpolation:
        'SQL must be parameterized ($1, $2, ...), not built via template-literal interpolation.',
      noConcatenation:
        'SQL must be parameterized ($1, $2, ...), not built via string concatenation.',
    },
  },
  create(context) {
    function isQueryCall(node) {
      return (
        node.callee.type === 'MemberExpression' &&
        !node.callee.computed &&
        node.callee.property.type === 'Identifier' &&
        QUERY_METHOD_NAMES.has(node.callee.property.name)
      );
    }

    function containsConcatenation(node) {
      return node.type === 'BinaryExpression' && node.operator === '+';
    }

    return {
      CallExpression(node) {
        if (!isQueryCall(node)) return;
        const [firstArg] = node.arguments;
        if (!firstArg) return;

        if (firstArg.type === 'TemplateLiteral' && firstArg.expressions.length > 0) {
          context.report({ node: firstArg, messageId: 'noTemplateInterpolation' });
          return;
        }

        if (containsConcatenation(firstArg)) {
          context.report({ node: firstArg, messageId: 'noConcatenation' });
        }
      },
    };
  },
};
