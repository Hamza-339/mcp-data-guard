import { Pool } from 'pg';

/**
 * The narrow shape Actions depend on, so they never need to import `pg`
 * directly (ADR-0001: the database access layer is the only raw-SQL surface).
 */
export interface QueryExecutor {
  query<Row>(text: string, params?: readonly unknown[]): Promise<{ rows: Row[] }>;
}

function requireConnectionString(env: Partial<Record<string, string>>, key: string, purpose: string): string {
  const connectionString = env[key];
  if (!connectionString) {
    throw new Error(`${key} is missing from the launch environment; refusing to start without ${purpose}.`);
  }
  return connectionString;
}

/**
 * ADR-0002: connects using the least-privilege read-only role
 * (GUARD_DATABASE_URL), never the administrative credentials used by
 * migrations.
 */
export function createPool(env: Partial<Record<'GUARD_DATABASE_URL', string>>): Pool {
  return new Pool({
    connectionString: requireConnectionString(env, 'GUARD_DATABASE_URL', 'a read-only database connection'),
  });
}

/**
 * ADR-0002 / #4: connects using the distinct insert-only audit role
 * (AUDIT_DATABASE_URL), so the Audit Entry trail is written under a role the
 * guarded read-only connection cannot itself write through.
 */
export function createAuditPool(env: Partial<Record<'AUDIT_DATABASE_URL', string>>): Pool {
  return new Pool({
    connectionString: requireConnectionString(env, 'AUDIT_DATABASE_URL', 'an insert-only audit database connection'),
  });
}
