import type { QueryExecutor } from '../db/pool.js';
import type { Principal } from '../principal.js';

/**
 * Spec #2 / #4: every attempted Action call is audited, not just successful
 * ones — `denied` and `error` are first-class outcomes, not just `allowed`.
 */
export type AuditOutcome = 'allowed' | 'denied' | 'error';

export interface AuditEntryInput {
  readonly principal: Principal;
  readonly actionName: string;
  readonly args: unknown;
  readonly outcome: AuditOutcome;
  /** Rows returned by the Action, never the rows themselves. Absent when there is no result to count (denials, errors). */
  readonly rowCount: number | null;
}

export interface AuditWriter {
  write(entry: AuditEntryInput): Promise<void>;
}

/**
 * Writes Audit Entries under `db` — expected to be the distinct insert-only
 * audit role's connection (ADR-0002), never the read-only Action role's.
 * Records call metadata and arguments only; the returned rows themselves
 * never pass through this writer.
 */
export function createAuditWriter(db: QueryExecutor): AuditWriter {
  return {
    async write(entry: AuditEntryInput): Promise<void> {
      await db.query(
        `INSERT INTO audit_entries (principal_id, principal_role, action_name, arguments, outcome, row_count)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          entry.principal.id,
          entry.principal.role,
          entry.actionName,
          JSON.stringify(entry.args),
          entry.outcome,
          entry.rowCount,
        ],
      );
    },
  };
}
