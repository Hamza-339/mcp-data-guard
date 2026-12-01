import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';
import rule from './no-raw-sql.js';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const ruleTester = new RuleTester();

ruleTester.run('no-raw-sql', rule, {
  valid: [
    "pool.query('SELECT id FROM orders WHERE id = $1', [id]);",
    "pool.query('SELECT id FROM orders');",
    'client.execute(sql, params);',
    // Not a query/execute call at all.
    "logger.info(`order ${id} fetched`);",
  ],
  invalid: [
    {
      code: 'pool.query(`SELECT * FROM orders WHERE id = ${id}`);',
      errors: [{ messageId: 'noTemplateInterpolation' }],
    },
    {
      code: "pool.query('SELECT * FROM orders WHERE id = ' + id);",
      errors: [{ messageId: 'noConcatenation' }],
    },
    {
      code: 'client.execute(`DELETE FROM orders WHERE id = ${id}`);',
      errors: [{ messageId: 'noTemplateInterpolation' }],
    },
  ],
});
