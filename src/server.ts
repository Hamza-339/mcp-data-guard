import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { actionRegistry } from './actions/registry.js';
import { createAuditWriter, type AuditOutcome } from './audit/writer.js';
import type { GuardConnection, QueryExecutor } from './db/pool.js';
import type { Policy } from './policy/loader.js';
import type { Principal } from './principal.js';

/** Spec #5: a denial never confirms or denies whether a matching record exists. */
const DENIAL_MESSAGE = 'Not permitted for your scope.';

export interface GuardServerDeps {
  readonly db: GuardConnection;
  /** The distinct insert-only audit role's connection (ADR-0002), never `db`. */
  readonly auditDb: QueryExecutor;
  readonly principal: Principal;
  /** Role -> Action authorization, loaded once at launch (#5). Fail-closed by construction. */
  readonly policy: Policy;
}

function rowCountOf(result: unknown): number | null {
  if (Array.isArray(result)) {
    return result.length;
  }
  if (result && typeof result === 'object' && Array.isArray((result as { rows?: unknown }).rows)) {
    return (result as { rows: unknown[] }).rows.length;
  }
  return null;
}

/**
 * Registers the curated Action set as MCP tools over the given database
 * connection. No tool takes a principal/user argument (ADR-0003) — the
 * caller's identity is established once, by the process launch in
 * src/index.ts, never through this server.
 */
export function createGuardServer({ db, auditDb, principal, policy }: GuardServerDeps): McpServer {
  const server = new McpServer({ name: 'mcp-data-guard', version: '0.1.0' });
  const auditWriter = createAuditWriter(auditDb);

  for (const action of actionRegistry) {
    server.registerTool(
      action.name,
      { inputSchema: action.inputSchema },
      async (input: unknown) => {
        const writeAuditEntry = (outcome: AuditOutcome, rowCount: number | null) =>
          auditWriter.write({ principal, actionName: action.name, args: input, outcome, rowCount });

        if (!policy.isActionAllowed(principal.role, action.name)) {
          await writeAuditEntry('denied', null);
          return {
            isError: true,
            content: [{ type: 'text' as const, text: DENIAL_MESSAGE }],
          };
        }

        try {
          const result = await db.withPrincipalTransaction((tx) => action.run(tx, input));
          await writeAuditEntry('allowed', rowCountOf(result));
          return {
            content: [{ type: 'text' as const, text: JSON.stringify(result) }],
          };
        } catch (error) {
          await writeAuditEntry('error', null);
          throw error;
        }
      },
    );
  }

  return server;
}
