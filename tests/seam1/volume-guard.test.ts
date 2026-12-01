import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_ROWS_PER_PAGE, type Page } from '../../src/actions/pagination.js';
import { seedCustomers, seedManyOrders, setUpTestDb, type TestDb } from '../helpers/testDb.js';
import { spawnGuard, type GuardClient } from '../helpers/spawnGuard.js';

interface OrderResult {
  id: number;
}

async function callListOrders(guard: GuardClient, cursor?: string): Promise<Page<OrderResult>> {
  const result = await guard.client.callTool({
    name: 'list_orders',
    arguments: cursor ? { cursor } : {},
  });
  expect(result.isError).toBeFalsy();
  const [content] = result.content as Array<{ type: string; text: string }>;
  return JSON.parse(content!.text) as Page<OrderResult>;
}

describe('Volume guard (cap + cursor pagination) over the MCP stdio boundary (Seam 1, real Postgres)', () => {
  let db: TestDb;
  let guard: GuardClient;
  // Spans three pages (two full + a remainder) so the walk proves paging
  // reaches the end deterministically, not just that one more page stops it.
  const totalOrders = 2 * MAX_ROWS_PER_PAGE + 1;

  beforeAll(async () => {
    db = await setUpTestDb();
    await seedCustomers(db.adminDatabaseUrl, [{ id: 'cust-1', repId: 'alice' }]);
    await seedManyOrders(db.adminDatabaseUrl, 'cust-1', totalOrders);
    guard = await spawnGuard({
      principalId: 'alice',
      principalRole: 'support',
      guardDatabaseUrl: db.guardDatabaseUrl,
      auditDatabaseUrl: db.auditDatabaseUrl,
    });
  }, 30000);

  afterAll(async () => {
    await guard.close();
  });

  it(
    'never returns more than the per-call cap, signals truncation with an opaque cursor, and paging deterministically reaches the end',
    async () => {
      const firstPage = await callListOrders(guard);
      expect(firstPage.rows).toHaveLength(MAX_ROWS_PER_PAGE);
      expect(firstPage.truncated).toBe(true);
      expect(firstPage.nextCursor).toBeTypeOf('string');

      const secondPage = await callListOrders(guard, firstPage.nextCursor!);
      expect(secondPage.rows).toHaveLength(MAX_ROWS_PER_PAGE);
      expect(secondPage.truncated).toBe(true);
      expect(secondPage.nextCursor).toBeTypeOf('string');

      const thirdPage = await callListOrders(guard, secondPage.nextCursor!);
      expect(thirdPage.rows).toHaveLength(totalOrders - 2 * MAX_ROWS_PER_PAGE);
      expect(thirdPage.truncated).toBe(false);
      expect(thirdPage.nextCursor).toBeNull();

      const allIds = [...firstPage.rows, ...secondPage.rows, ...thirdPage.rows].map((row) => row.id);
      const uniqueIds = new Set(allIds);
      expect(uniqueIds.size).toBe(totalOrders);
      expect(allIds).toEqual([...uniqueIds].sort((a, b) => a - b));
    },
    30000,
  );

  it(
    'ignores an attempted limit-style escape hatch and still applies the hard cap',
    async () => {
      const result = await guard.client.callTool({
        name: 'list_orders',
        arguments: { limit: 1_000_000 },
      });

      expect(result.isError).toBeFalsy();
      const [content] = result.content as Array<{ type: string; text: string }>;
      const page = JSON.parse(content!.text) as Page<OrderResult>;
      expect(page.rows).toHaveLength(MAX_ROWS_PER_PAGE);
      expect(page.truncated).toBe(true);
    },
    15000,
  );

  it(
    'rejects a malformed cursor without leaking any internal detail',
    async () => {
      const result = await guard.client.callTool({
        name: 'list_orders',
        arguments: { cursor: 'not-a-real-cursor' },
      });

      expect(result.isError).toBeTruthy();
      const [content] = result.content as Array<{ type: string; text: string }>;
      expect(content!.text).not.toMatch(/SELECT|postgres|stack|\.ts:\d/i);
    },
    15000,
  );

  it(
    'rejects an empty-string cursor rather than silently treating it as "no cursor"',
    async () => {
      const result = await guard.client.callTool({
        name: 'list_orders',
        arguments: { cursor: '' },
      });

      expect(result.isError).toBeTruthy();
      const [content] = result.content as Array<{ type: string; text: string }>;
      expect(content!.text).not.toMatch(/SELECT|postgres|stack|\.ts:\d/i);
    },
    15000,
  );
});
