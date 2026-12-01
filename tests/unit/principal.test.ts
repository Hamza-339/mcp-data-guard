import { describe, expect, it } from 'vitest';
import { loadPrincipalFromEnv } from '../../src/principal.js';

describe('loadPrincipalFromEnv', () => {
  it('returns a Principal built from PRINCIPAL_ID and PRINCIPAL_ROLE', () => {
    const principal = loadPrincipalFromEnv({
      PRINCIPAL_ID: 'alice',
      PRINCIPAL_ROLE: 'support',
    });

    expect(principal).toEqual({ id: 'alice', role: 'support' });
  });

  it('returns a frozen object that cannot be mutated afterwards', () => {
    const principal = loadPrincipalFromEnv({
      PRINCIPAL_ID: 'alice',
      PRINCIPAL_ROLE: 'support',
    });

    expect(Object.isFrozen(principal)).toBe(true);
  });

  it('throws when PRINCIPAL_ID is missing', () => {
    expect(() => loadPrincipalFromEnv({ PRINCIPAL_ROLE: 'support' })).toThrow(/PRINCIPAL_ID/);
  });

  it('throws when PRINCIPAL_ROLE is missing', () => {
    expect(() => loadPrincipalFromEnv({ PRINCIPAL_ID: 'alice' })).toThrow(/PRINCIPAL_ROLE/);
  });

  it('throws when PRINCIPAL_ID is empty', () => {
    expect(() =>
      loadPrincipalFromEnv({ PRINCIPAL_ID: '', PRINCIPAL_ROLE: 'support' }),
    ).toThrow(/PRINCIPAL_ID/);
  });

  it('throws when PRINCIPAL_ROLE is empty', () => {
    expect(() =>
      loadPrincipalFromEnv({ PRINCIPAL_ID: 'alice', PRINCIPAL_ROLE: '' }),
    ).toThrow(/PRINCIPAL_ROLE/);
  });
});
