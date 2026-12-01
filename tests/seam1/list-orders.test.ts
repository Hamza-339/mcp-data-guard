import { Client as PgClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCustomers, seedOrders, setUpTestDb, type TestDb } from '../helpers/testDb.js';
import { spawnGuard, type GuardClient } from '../helpers/spawnGuard.js';

describe('list_orders over the MCP stdio boundary (Seam 1, real Postgres)', () => {
  let db: TestDb;
  let guard: GuardClient;

  beforeAll(async () => {
    db = await setUpTestDb();
    await seedCustomers(db.adminDatabaseUrl, [
      { id: 'cust-1', repId: 'alice' },
      { id: 'cust-2', repId: 'alice' },
    ]);
    await seedOrders(db.adminDatabaseUrl, [
      { customerId: 'cust-1', status: 'shipped', totalCents: 1999 },
      { customerId: 'cust-2', status: 'pending', totalCents: 500 },
    ]);
    guard = await spawnGuard({
      principalId: 'alice',
      principalRole: 'support',
      guardDatabaseUrl: db.guardDatabaseUrl,
      auditDatabaseUrl: db.auditDatabaseUrl,
    });
  });

  afterAll(async () => {
    await guard.close();
  });

  it('returns the seeded rows from a real Postgres database', async () => {
    const result = await guard.client.callTool({ name: 'list_orders', arguments: {} });

    expect(result.isError).toBeFalsy();
    const [content] = result.content as Array<{ type: string; text: string }>;
    const page = JSON.parse(content!.text);

    expect(page).toEqual({
      rows: [
        { id: 1, customerId: 'cust-1', status: 'shipped', totalCents: 1999, createdAt: expect.any(String) },
        { id: 2, customerId: 'cust-2', status: 'pending', totalCents: 500, createdAt: expect.any(String) },
      ],
      nextCursor: null,
      truncated: false,
    });
  });

  it('cannot INSERT, UPDATE, DELETE, or run DDL through the guard\'s own connection (least-privilege role)', async () => {
    const client = new PgClient({ connectionString: db.guardDatabaseUrl });
    await client.connect();
    try {
      await expect(
        client.query("INSERT INTO orders (customer_id, status, total_cents) VALUES ('x', 'y', 1)"),
      ).rejects.toThrow(/permission denied/);

      await expect(client.query("UPDATE orders SET status = 'cancelled' WHERE id = 1")).rejects.toThrow(
        /permission denied/,
      );

      await expect(client.query('DELETE FROM orders WHERE id = 1')).rejects.toThrow(/permission denied/);

      await expect(client.query('CREATE TABLE evil (id int)')).rejects.toThrow(/permission denied/);
    } finally {
      await client.end();
    }
  });
});
