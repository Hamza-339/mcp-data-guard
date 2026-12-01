import { Client as PgClient } from 'pg';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { seedCustomers, seedOrders, setUpTestDb, type TestDb } from '../helpers/testDb.js';
import { spawnGuard, type GuardClient } from '../helpers/spawnGuard.js';

interface AuditEntryRow {
  principal_id: string;
  principal_role: string;
  action_name: string;
  outcome: string;
  row_count: number | null;
}

async function lastAuditEntry(adminDatabaseUrl: string): Promise<AuditEntryRow> {
  const client = new PgClient({ connectionString: adminDatabaseUrl });
  await client.connect();
  try {
    const result = await client.query<AuditEntryRow>('SELECT * FROM audit_entries ORDER BY id DESC LIMIT 1');
    return result.rows[0]!;
  } finally {
    await client.end();
  }
}

describe('Action-level authorization over the MCP stdio boundary (Seam 1, real Postgres)', () => {
  let db: TestDb;
  let guard: GuardClient;

  beforeAll(async () => {
    db = await setUpTestDb();
    await seedCustomers(db.adminDatabaseUrl, [{ id: 'cust-1', repId: 'alice' }]);
    await seedOrders(db.adminDatabaseUrl, [{ customerId: 'cust-1', status: 'shipped', totalCents: 1999 }]);
  });

  afterEach(async () => {
    await guard.close();
  });

  it(
    'allows a Principal whose Role is mapped to the Action in policy/roles.json',
    async () => {
      guard = await spawnGuard({
        principalId: 'alice',
        principalRole: 'support',
        guardDatabaseUrl: db.guardDatabaseUrl,
        auditDatabaseUrl: db.auditDatabaseUrl,
      });

      const result = await guard.client.callTool({ name: 'list_orders', arguments: {} });

      expect(result.isError).toBeFalsy();
    },
    15000,
  );

  it(
    'denies a Principal whose Role is not mapped to the Action, without confirming or denying any record exists, and audits outcome "denied"',
    async () => {
      guard = await spawnGuard({
        principalId: 'mallory',
        principalRole: 'unmapped_role',
        guardDatabaseUrl: db.guardDatabaseUrl,
        auditDatabaseUrl: db.auditDatabaseUrl,
      });

      const result = await guard.client.callTool({ name: 'list_orders', arguments: {} });

      expect(result.isError).toBeTruthy();
      const [content] = result.content as Array<{ type: string; text: string }>;
      expect(content!.text).toBe('Not permitted for your scope.');
      expect(content!.text).not.toMatch(/cust-1|row|order/i);

      const entry = await lastAuditEntry(db.adminDatabaseUrl);
      expect(entry).toMatchObject({
        principal_id: 'mallory',
        principal_role: 'unmapped_role',
        action_name: 'list_orders',
        outcome: 'denied',
        row_count: null,
      });
    },
    15000,
  );
});
