import { describe, expect, it } from 'vitest';
import { actionRegistry } from '../../src/actions/registry.js';
import { DEFAULT_POLICY_PATH, loadPolicyFromFile, parsePolicy } from '../../src/policy/loader.js';

describe('parsePolicy', () => {
  it('throws when the policy file is not valid JSON (fail closed)', () => {
    expect(() => parsePolicy('not json', new Set(['list_orders']))).toThrow();
  });

  it('throws when a Role maps to an Action absent from the registry (fail closed)', () => {
    const raw = JSON.stringify({ support: ['list_orders', 'delete_everything'] });

    expect(() => parsePolicy(raw, new Set(['list_orders']))).toThrow(/delete_everything/);
  });

  it('allows a Role to invoke an Action it is mapped to', () => {
    const raw = JSON.stringify({ support: ['list_orders'] });
    const policy = parsePolicy(raw, new Set(['list_orders']));

    expect(policy.isActionAllowed('support', 'list_orders')).toBe(true);
  });

  it('denies a Role for an Action it is not mapped to', () => {
    const raw = JSON.stringify({ support: ['list_orders'] });
    const policy = parsePolicy(raw, new Set(['list_orders', 'delete_order']));

    expect(policy.isActionAllowed('support', 'delete_order')).toBe(false);
  });

  it('denies a Role entirely absent from the policy (fail closed by default)', () => {
    const raw = JSON.stringify({ support: ['list_orders'] });
    const policy = parsePolicy(raw, new Set(['list_orders']));

    expect(policy.isActionAllowed('unknown_role', 'list_orders')).toBe(false);
  });

  it('throws when the policy file is not a Role -> Action[] mapping (e.g. an array)', () => {
    expect(() => parsePolicy(JSON.stringify(['list_orders']), new Set(['list_orders']))).toThrow();
  });

  it('throws when a Role maps to something other than an array of strings', () => {
    const raw = JSON.stringify({ support: 'list_orders' });

    expect(() => parsePolicy(raw, new Set(['list_orders']))).toThrow();
  });

  it('loads the repo\'s own policy/roles.json against the real Action registry without throwing', () => {
    const knownActionNames = new Set(actionRegistry.map((action) => action.name));

    expect(() => loadPolicyFromFile(DEFAULT_POLICY_PATH, knownActionNames)).not.toThrow();
  });
});
