import { Client as PgClient } from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Page } from '../../src/actions/pagination.js';
import { seedCustomers, seedOrders, setUpTestDb, type TestDb } from '../helpers/testDb.js';
import { spawnGuard, type GuardClient } from '../helpers/spawnGuard.js';

interface OrderResult {
  id: number;
  customerId: string;
  status: string;
  totalCents: number;
  createdAt: string;
}

async function callListOrders(guard: GuardClient): Promise<OrderResult[]> {
  const result = await guard.client.callTool({ name: 'list_orders', arguments: {} });
  expect(result.isError).toBeFalsy();
  const [content] = result.content as Array<{ type: string; text: string }>;
  return (JSON.parse(content!.text) as Page<OrderResult>).rows;
}

describe('Row-level Scope via Postgres RLS over the MCP stdio boundary (Seam 1, real Postgres)', () => {
  let db: TestDb;

  beforeAll(async () => {
    db = await setUpTestDb();
    await seedCustomers(db.adminDatabaseUrl, [
      { id: 'cust-alice', repId: 'alice' },
      { id: 'cust-bob', repId: 'bob' },
    ]);
    await seedOrders(db.adminDatabaseUrl, [
      { customerId: 'cust-alice', status: 'shipped', totalCents: 1000 },
      { customerId: 'cust-bob', status: 'pending', totalCents: 2000 },
    ]);
  });

  it(
    "each rep sees only their own customer's orders, with no error or count revealing the other rep's hidden row",
    async () => {
      const aliceGuard = await spawnGuard({
        principalId: 'alice',
        principalRole: 'support',
        guardDatabaseUrl: db.guardDatabaseUrl,
        auditDatabaseUrl: db.auditDatabaseUrl,
      });
      try {
        const aliceOrders = await callListOrders(aliceGuard);
        expect(aliceOrders).toEqual([
          { id: expect.any(Number), customerId: 'cust-alice', status: 'shipped', totalCents: 1000, createdAt: expect.any(String) },
        ]);
      } finally {
        await aliceGuard.close();
      }

      const bobGuard = await spawnGuard({
        principalId: 'bob',
        principalRole: 'support',
        guardDatabaseUrl: db.guardDatabaseUrl,
        auditDatabaseUrl: db.auditDatabaseUrl,
      });
      try {
        const bobOrders = await callListOrders(bobGuard);
        expect(bobOrders).toEqual([
          { id: expect.any(Number), customerId: 'cust-bob', status: 'pending', totalCents: 2000, createdAt: expect.any(String) },
        ]);
      } finally {
        await bobGuard.close();
      }
    },
    20000,
  );

  it(
    'a Principal context with no matching rep_id sees no rows at all — a hidden row is indistinguishable from an absent one',
    async () => {
      const client = new PgClient({ connectionString: db.guardDatabaseUrl });
      await client.connect();
      try {
        // Sets the same per-session context the guard's own database access
        // layer sets on connect (src/db/pool.ts), but to a rep with no
        // customers, to assert the RLS policy itself denies by default
        // rather than relying on a raw client happening to have no context.
        await client.query('SELECT set_config($1, $2, false)', ['app.principal_id', 'nobody']);
        const result = await client.query('SELECT * FROM orders');
        expect(result.rows).toEqual([]);
      } finally {
        await client.end();
      }
    },
    15000,
  );
});
