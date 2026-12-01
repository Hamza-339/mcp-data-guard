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
 * ADR-0002 / #6: every Action call runs inside its own transaction, with the
 * Principal context set via `withPrincipalTransaction` for that transaction
 * alone — never once at connect time. `GUARD_DATABASE_URL` may be a pooled
 * connection string (e.g. a Neon "-pooler" endpoint using PgBouncer
 * transaction-mode pooling), which guarantees a transaction stays on one
 * physical backend for its duration but makes no such guarantee between
 * transactions. A session-level `set_config(..., false)` set once at connect
 * time could therefore be silently dropped, or — worse — a stale context
 * left behind by a different Principal's session could still be active on
 * whatever backend this logical connection is handed next. Scoping the
 * context with `set_config(..., true)` (`SET LOCAL`) inside a fresh
 * `BEGIN ... COMMIT` for every call means the context is always set anew,
 * immediately before use, and is guaranteed to be gone the instant the
 * transaction ends — it can never leak into, or be leaked from, another
 * Principal's call.
 */
export interface GuardConnection {
  withPrincipalTransaction<T>(run: (tx: QueryExecutor) => Promise<T>): Promise<T>;
}

/**
 * Connects using the least-privilege read-only role (GUARD_DATABASE_URL),
 * never the administrative credentials used by migrations.
 */
export async function createGuardConnection(
  env: Partial<Record<'GUARD_DATABASE_URL', string>>,
  principal: Principal,
): Promise<GuardConnection> {
  const client = new Client({
    connectionString: requireConnectionString(env, 'GUARD_DATABASE_URL', 'a read-only database connection'),
  });
  await client.connect();

  const tx: QueryExecutor = {
    query<Row>(text: string, params?: readonly unknown[]): Promise<{ rows: Row[] }> {
      return client.query(text, params as unknown[] | undefined) as unknown as Promise<{ rows: Row[] }>;
    },
  };

  return {
    async withPrincipalTransaction<T>(run: (tx: QueryExecutor) => Promise<T>): Promise<T> {
      await client.query('BEGIN');
      try {
        await client.query('SELECT set_config($1, $2, true)', ['app.principal_id', principal.id]);
        const result = await run(tx);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    },
  };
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
