import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { actionRegistry } from './actions/registry.js';
import { createAuditWriter } from './audit/writer.js';
import type { QueryExecutor } from './db/pool.js';
import type { Principal } from './principal.js';

export interface GuardServerDeps {
  readonly db: QueryExecutor;
  /** The distinct insert-only audit role's connection (ADR-0002), never `db`. */
  readonly auditDb: QueryExecutor;
  readonly principal: Principal;
}

function rowCountOf(result: unknown): number | null {
  return Array.isArray(result) ? result.length : null;
}

/**
 * Registers the curated Action set as MCP tools over the given database
 * connection. No tool takes a principal/user argument (ADR-0003) — the
 * caller's identity is established once, by the process launch in
 * src/index.ts, never through this server.
 */
export function createGuardServer({ db, auditDb, principal }: GuardServerDeps): McpServer {
  const server = new McpServer({ name: 'mcp-data-guard', version: '0.1.0' });
  const auditWriter = createAuditWriter(auditDb);

  for (const action of actionRegistry) {
    server.registerTool(
      action.name,
      { inputSchema: action.inputSchema },
      async (input: unknown) => {
        try {
          const result = await action.run(db, input);
          await auditWriter.write({
            principal,
            actionName: action.name,
            args: input,
            outcome: 'allowed',
            rowCount: rowCountOf(result),
          });
          return {
            content: [{ type: 'text' as const, text: JSON.stringify(result) }],
          };
        } catch (error) {
          await auditWriter.write({
            principal,
            actionName: action.name,
            args: input,
            outcome: 'error',
            rowCount: null,
          });
          throw error;
        }
      },
    );
  }

  return server;
}
