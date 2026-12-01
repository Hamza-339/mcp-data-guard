import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import noRawSql from './eslint-rules/no-raw-sql.js';
import noIdentityActionField from './eslint-rules/no-identity-action-field.js';

const guardPlugin = {
  rules: {
    'no-raw-sql': noRawSql,
    'no-identity-action-field': noIdentityActionField,
  },
};

export default tseslint.config(
  { ignores: ['dist', 'node_modules'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: { guard: guardPlugin },
    rules: {
      'guard/no-raw-sql': 'error',
      'guard/no-identity-action-field': 'error',
    },
  },
  {
    // ADR-0001: within the Action-reachable application surface, the
    // database access layer is the only place allowed to talk to `pg`
    // directly. Migration tooling (db/**) and tests legitimately need raw
    // `pg` access outside that surface and are exempt.
    files: ['src/**/*.ts', 'src/**/*.js'],
    ignores: ['src/db/**'],
    rules: {
      'no-restricted-imports': ['error', { paths: ['pg'] }],
    },
  },
);
