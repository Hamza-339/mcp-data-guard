import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { actionRegistry } from './actions/registry.js';
import type { QueryExecutor } from './db/pool.js';

export interface GuardServerDeps {
  readonly db: QueryExecutor;
}

/**
 * Registers the curated Action set as MCP tools over the given database
 * connection. No tool takes a principal/user argument (ADR-0003) — the
 * caller's identity is established once, by the process launch in
 * src/index.ts, never through this server.
 */
export function createGuardServer({ db }: GuardServerDeps): McpServer {
  const server = new McpServer({ name: 'mcp-data-guard', version: '0.1.0' });

  for (const action of actionRegistry) {
    server.registerTool(
      action.name,
      { inputSchema: action.inputSchema },
      async (input: unknown) => {
        const result = await action.run(db, input);
        return {
          content: [{ type: 'text' as const, text: JSON.stringify(result) }],
        };
      },
    );
  }

  return server;
}
