import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export interface SpawnGuardOptions {
  readonly principalId: string;
  readonly principalRole: string;
  readonly guardDatabaseUrl: string;
  readonly auditDatabaseUrl: string;
}

export interface GuardClient {
  readonly client: Client;
  close(): Promise<void>;
}

/**
 * Spawns the real guard entrypoint (src/index.ts) as a child process over
 * stdio — exactly how an AI client launches it per ADR-0003 — and connects
 * an MCP client to it.
 */
export async function spawnGuard(options: SpawnGuardOptions): Promise<GuardClient> {
  const inheritedEnv = Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['--import', 'tsx/esm', 'src/index.ts'],
    cwd: PROJECT_ROOT,
    env: {
      // The child process is node.exe directly (not resolved via PATH), but
      // it still needs the rest of the inherited environment (PATH,
      // SystemRoot, ...) to start at all on Windows.
      ...inheritedEnv,
      PRINCIPAL_ID: options.principalId,
      PRINCIPAL_ROLE: options.principalRole,
      GUARD_DATABASE_URL: options.guardDatabaseUrl,
      AUDIT_DATABASE_URL: options.auditDatabaseUrl,
    },
  });

  const client = new Client({ name: 'seam1-test-client', version: '0.0.0' });
  await client.connect(transport);

  return {
    client,
    async close() {
      await client.close();
    },
  };
}
