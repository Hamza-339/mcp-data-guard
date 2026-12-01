import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';
import rule from './no-identity-action-field.js';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const ruleTester = new RuleTester();

ruleTester.run('no-identity-action-field', rule, {
  valid: [
    'z.object({ id: z.string() });',
    'z.object({ limit: z.number(), cursor: z.string().optional() });',
    // Domain fields that happen to share letters but not the forbidden terms.
    'z.object({ customerId: z.string(), status: z.string() });',
    // Not a z.object() shape at all.
    'z.object;',
    // Only the `z.object` namespace call is recognized as a schema builder.
    'something.object({ principal: z.string() });',
  ],
  invalid: [
    {
      code: 'z.object({ principal: z.string() });',
      errors: [{ messageId: 'noIdentityField' }],
    },
    {
      code: 'z.object({ user: z.string() });',
      errors: [{ messageId: 'noIdentityField' }],
    },
    {
      code: 'z.object({ userId: z.string() });',
      errors: [{ messageId: 'noIdentityField' }],
    },
    {
      code: 'z.object({ identity: z.string(), limit: z.number() });',
      errors: [{ messageId: 'noIdentityField' }],
    },
    // Compound names must be caught too, not just the bare word.
    {
      code: 'z.object({ principalId: z.string() });',
      errors: [{ messageId: 'noIdentityField' }],
    },
    {
      code: 'z.object({ actorId: z.string() });',
      errors: [{ messageId: 'noIdentityField' }],
    },
    {
      code: 'z.object({ currentUser: z.string() });',
      errors: [{ messageId: 'noIdentityField' }],
    },
  ],
});
