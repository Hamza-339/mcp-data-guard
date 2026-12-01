import { Client as PgClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCustomers, seedOrders, setUpTestDb, type TestDb } from '../helpers/testDb.js';
import { spawnGuard, type GuardClient } from '../helpers/spawnGuard.js';

interface AuditEntryRow {
  principal_id: string;
  principal_role: string;
  action_name: string;
  arguments: unknown;
  outcome: string;
  row_count: number | null;
}

async function queryAuditEntries(adminDatabaseUrl: string): Promise<AuditEntryRow[]> {
  const client = new PgClient({ connectionString: adminDatabaseUrl });
  await client.connect();
  try {
    const result = await client.query<AuditEntryRow>('SELECT * FROM audit_entries ORDER BY id');
    return result.rows;
  } finally {
    await client.end();
  }
}

describe('Audit Entries over the MCP stdio boundary (Seam 1, real Postgres)', () => {
  let db: TestDb;
  let guard: GuardClient;

  beforeAll(async () => {
    db = await setUpTestDb();
    await seedCustomers(db.adminDatabaseUrl, [{ id: 'cust-1', repId: 'alice' }]);
    await seedOrders(db.adminDatabaseUrl, [{ customerId: 'cust-1', status: 'shipped', totalCents: 1999 }]);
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

  // Several round trips to the real (remote) test database; the default 5s
  // timeout is tight against Neon latency.
  it('writes exactly one Audit Entry with metadata and row count, never the returned rows, for a successful call', async () => {
    const before = await queryAuditEntries(db.adminDatabaseUrl);

    const result = await guard.client.callTool({ name: 'list_orders', arguments: {} });
    expect(result.isError).toBeFalsy();

    const after = await queryAuditEntries(db.adminDatabaseUrl);
    expect(after).toHaveLength(before.length + 1);

    const entry = after.at(-1)!;
    expect(entry).toMatchObject({
      principal_id: 'alice',
      principal_role: 'support',
      action_name: 'list_orders',
      arguments: {},
      outcome: 'allowed',
      row_count: 1,
    });
    expect(Object.keys(entry)).not.toContain('rows');
    expect(JSON.stringify(entry)).not.toContain('cust-1');
  }, 15000);

  it('cannot SELECT, UPDATE, or DELETE existing Audit Entries through the audit role (insert-only role)', async () => {
    const client = new PgClient({ connectionString: db.auditDatabaseUrl });
    await client.connect();
    try {
      await expect(client.query('SELECT * FROM audit_entries')).rejects.toThrow(/permission denied/);

      await expect(client.query("UPDATE audit_entries SET outcome = 'denied'")).rejects.toThrow(
        /permission denied/,
      );

      await expect(client.query('DELETE FROM audit_entries')).rejects.toThrow(/permission denied/);
    } finally {
      await client.end();
    }
  });

  // Forces a real query failure (the reader role loses SELECT mid-test) to
  // exercise the error-outcome write path with a genuine Postgres error,
  // rather than mocking the database (see Testing Decisions in spec #2).
  it(
    "writes an Audit Entry with outcome 'error' and no row count when the Action's query fails",
    async () => {
      const admin = new PgClient({ connectionString: db.adminDatabaseUrl });
      await admin.connect();
      try {
        await admin.query('REVOKE SELECT ON orders FROM data_guard_reader');

        const result = await guard.client.callTool({ name: 'list_orders', arguments: {} });
        expect(result.isError).toBeTruthy();

        const entries = await queryAuditEntries(db.adminDatabaseUrl);
        const entry = entries.at(-1)!;
        expect(entry).toMatchObject({
          principal_id: 'alice',
          principal_role: 'support',
          action_name: 'list_orders',
          arguments: {},
          outcome: 'error',
          row_count: null,
        });
      } finally {
        await admin.query('GRANT SELECT ON orders TO data_guard_reader');
        await admin.end();
      }
    },
    15000,
  );
});
