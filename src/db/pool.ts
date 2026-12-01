import { Pool } from 'pg';

/**
 * The narrow shape Actions depend on, so they never need to import `pg`
 * directly (ADR-0001: the database access layer is the only raw-SQL surface).
 */
export interface QueryExecutor {
  query<Row>(text: string, params?: readonly unknown[]): Promise<{ rows: Row[] }>;
}

/**
 * ADR-0002: connects using the least-privilege read-only role
 * (GUARD_DATABASE_URL), never the administrative credentials used by
 * migrations.
 */
export function createPool(env: Partial<Record<'GUARD_DATABASE_URL', string>>): Pool {
  const connectionString = env.GUARD_DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      'GUARD_DATABASE_URL is missing from the launch environment; refusing to start without a read-only database connection.',
    );
  }

  return new Pool({ connectionString });
}
