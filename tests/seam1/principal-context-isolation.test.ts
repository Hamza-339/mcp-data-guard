import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from '../../src/actions/pagination.js';
import { seedCustomers, seedOrders, setUpTestDb, type TestDb } from '../helpers/testDb.js';
import { spawnGuard, type GuardClient } from '../helpers/spawnGuard.js';

interface OrderResult {
  customerId: string;
}

async function callListOrders(guard: GuardClient): Promise<OrderResult[]> {
  const result = await guard.client.callTool({ name: 'list_orders', arguments: {} });
  expect(result.isError).toBeFalsy();
  const [content] = result.content as Array<{ type: string; text: string }>;
  return (JSON.parse(content!.text) as Page<OrderResult>).rows;
}

/**
 * #6 follow-up: GUARD_DATABASE_URL may be a pooled connection string (a Neon
 * "-pooler" endpoint using PgBouncer transaction-mode pooling), which only
 * guarantees a *transaction* stays on one physical backend — never a
 * logical session. Two long-lived guard connections held open at once, with
 * calls interleaved (and idle gaps between some of them), is exactly the
 * shape of traffic that can get a logical session handed a different
 * backend, or a backend that still carries another session's leftover
 * state, between calls. Before each Action call ran in its own
 * `BEGIN ... SET LOCAL ... COMMIT` (src/db/pool.ts), a single
 * session-level `set_config(..., false)` set once at connect time could
 * leak a Principal's context into another Principal's call under exactly
 * this traffic pattern.
 */
describe('Principal context never leaks across long-lived, interleaved connections (Seam 1, real Postgres)', () => {
  let db: TestDb;
  let aliceGuard: GuardClient;
  let bobGuard: GuardClient;

  beforeAll(async () => {
    db = await setUpTestDb();
    await seedCustomers(db.adminDatabaseUrl, [
      { id: 'cust-alice-1', repId: 'alice' },
      { id: 'cust-bob-1', repId: 'bob' },
    ]);
    await seedOrders(db.adminDatabaseUrl, [
      { customerId: 'cust-alice-1', status: 'shipped', totalCents: 1000 },
      { customerId: 'cust-bob-1', status: 'pending', totalCents: 2000 },
    ]);

    // Both guards are spawned once, up front, and held open for every
    // assertion below — never re-spawned per call — so this reproduces the
    // long-lived-connection traffic shape the pooled test database actually
    // sees, rather than the fast spawn-call-close shape of the other Seam-1
    // test files.
    aliceGuard = await spawnGuard({
      principalId: 'alice',
      principalRole: 'support',
      guardDatabaseUrl: db.guardDatabaseUrl,
      auditDatabaseUrl: db.auditDatabaseUrl,
    });
    bobGuard = await spawnGuard({
      principalId: 'bob',
      principalRole: 'support',
      guardDatabaseUrl: db.guardDatabaseUrl,
      auditDatabaseUrl: db.auditDatabaseUrl,
    });
  }, 30000);

  afterAll(async () => {
    await aliceGuard.close();
    await bobGuard.close();
  });

  it(
    'tightly interleaved calls on two long-lived connections never cross-contaminate',
    async () => {
      for (let round = 0; round < 20; round++) {
        const [aliceOrders, bobOrders] = await Promise.all([callListOrders(aliceGuard), callListOrders(bobGuard)]);

        expect(aliceOrders.every((row) => row.customerId === 'cust-alice-1')).toBe(true);
        expect(bobOrders.every((row) => row.customerId === 'cust-bob-1')).toBe(true);
      }
    },
    30000,
  );

  it(
    'calls separated by idle gaps on the same long-lived connections never cross-contaminate',
    async () => {
      for (let round = 0; round < 5; round++) {
        const aliceOrders = await callListOrders(aliceGuard);
        expect(aliceOrders.every((row) => row.customerId === 'cust-alice-1')).toBe(true);

        await new Promise((resolve) => setTimeout(resolve, 250));

        const bobOrders = await callListOrders(bobGuard);
        expect(bobOrders.every((row) => row.customerId === 'cust-bob-1')).toBe(true);

        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    },
    30000,
  );
});
