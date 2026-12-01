import { Client, Pool } from 'pg';
import type { Principal } from '../principal.js';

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
 * ADR-0002 / #6: a single `Client`, not a `Pool` — one guard process serves
 * exactly one Principal (ADR-0003), so the per-session Principal context the
 * RLS policies read via `current_setting('app.principal_id', true)` is set
 * once, right after connecting, with no race against a pool handing a second
 * physical connection to a query before that connection got the context.
 * Connects using the least-privilege read-only role (GUARD_DATABASE_URL),
 * never the administrative credentials used by migrations.
 */
export async function createGuardConnection(
  env: Partial<Record<'GUARD_DATABASE_URL', string>>,
  principal: Principal,
): Promise<QueryExecutor> {
  const client = new Client({
    connectionString: requireConnectionString(env, 'GUARD_DATABASE_URL', 'a read-only database connection'),
  });
  await client.connect();
  await client.query('SELECT set_config($1, $2, false)', ['app.principal_id', principal.id]);
  return client;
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
