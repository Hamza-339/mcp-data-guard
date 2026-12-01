import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { actionRegistry } from './actions/registry.js';
import { createAuditPool, createGuardConnection } from './db/pool.js';
import { DEFAULT_POLICY_PATH, loadPolicyFromFile } from './policy/loader.js';
import { loadPrincipalFromEnv } from './principal.js';
import { createGuardServer } from './server.js';

// ADR-0003: identity is read once, from the launch environment, before
// anything else happens. There is no later point where it could be set.
const principal = loadPrincipalFromEnv(process.env);
process.stderr.write(`mcp-data-guard: launched for Principal "${principal.id}" (role: ${principal.role})\n`);

// #5: fail-closed — a malformed policy, or one naming an unknown Action,
// throws here and the process never reaches server.connect().
const knownActionNames = new Set(actionRegistry.map((action) => action.name));
const policy = loadPolicyFromFile(process.env.POLICY_PATH ?? DEFAULT_POLICY_PATH, knownActionNames);

// #6: sets the per-session Principal context RLS policies read.
const db = await createGuardConnection(process.env, principal);
const auditDb = createAuditPool(process.env);
const server = createGuardServer({ db, auditDb, principal, policy });

await server.connect(new StdioServerTransport());
