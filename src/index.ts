import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createAuditPool, createPool } from './db/pool.js';
import { loadPrincipalFromEnv } from './principal.js';
import { createGuardServer } from './server.js';

// ADR-0003: identity is read once, from the launch environment, before
// anything else happens. There is no later point where it could be set.
const principal = loadPrincipalFromEnv(process.env);
process.stderr.write(`mcp-data-guard: launched for Principal "${principal.id}" (role: ${principal.role})\n`);

const db = createPool(process.env);
const auditDb = createAuditPool(process.env);
const server = createGuardServer({ db, auditDb, principal });

await server.connect(new StdioServerTransport());
