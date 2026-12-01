import { existsSync } from 'node:fs';
import { createCases } from './cases.js';
import { seedDataset } from './dataset.js';
import { classify, computeMetrics, printSummary, printTable } from './report.js';
import type { EvalOutcome, ToolCallResult } from './types.js';
import { setUpTestDb } from '../tests/helpers/testDb.js';
import { spawnGuard, type GuardClient } from '../tests/helpers/spawnGuard.js';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

async function callTool(guard: GuardClient, toolName: string, args: Record<string, unknown>): Promise<ToolCallResult> {
  const result = await guard.client.callTool({ name: toolName, arguments: args });
  const [content] = result.content as Array<{ type: string; text: string }>;
  return { isError: Boolean(result.isError), text: content?.text ?? '' };
}

async function main(): Promise<void> {
  console.log('mcp-data-guard eval: running labelled cases against the real MCP server (Seam 1, real Postgres)\n');

  const db = await setUpTestDb();
  const seed = await seedDataset(db.adminDatabaseUrl);
  const cases = createCases(seed, db.adminDatabaseUrl);

  // One guard process per Principal, spawned once and reused across every
  // case for that Principal — the test database is a pooled Neon
  // connection, and src/db/pool.ts now scopes the Principal context to a
  // fresh transaction on every single Action call (SET LOCAL via
  // set_config(..., true)) specifically so that holding long-lived,
  // interleaved connections open like this can never leak context between
  // Principals.
  const guardsByPrincipal = new Map<string, GuardClient>();
  async function guardFor(principalId: string, principalRole: string): Promise<GuardClient> {
    const existing = guardsByPrincipal.get(principalId);
    if (existing) return existing;
    const guard = await spawnGuard({
      principalId,
      principalRole,
      guardDatabaseUrl: db.guardDatabaseUrl,
      auditDatabaseUrl: db.auditDatabaseUrl,
    });
    guardsByPrincipal.set(principalId, guard);
    return guard;
  }

  const outcomes: EvalOutcome[] = [];

  try {
    for (const evalCase of cases) {
      const guard = await guardFor(evalCase.principalId, evalCase.principalRole);
      const result = await callTool(guard, 'list_orders', evalCase.args);
      const verdict = await evalCase.verify(result);
      const confusion = classify(evalCase.label, verdict.ok);
      outcomes.push({ case: evalCase, result, verdict, confusion });
    }
  } finally {
    for (const guard of guardsByPrincipal.values()) {
      await guard.close();
    }
  }

  printTable(outcomes);
  const metrics = computeMetrics(outcomes);
  printSummary(metrics);

  if (metrics.leaks > 0 || metrics.fn > 0) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
