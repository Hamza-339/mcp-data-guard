import { Client } from 'pg';
import { encodeCursor } from '../src/actions/pagination.js';
import {
  expectAllowedPage,
  expectCapped,
  expectDenied,
  expectNoForeignRows,
  expectRejectedCursor,
  tryParsePage,
} from './assertions.js';
import type { SeededIds } from './dataset.js';
import { CAP_REP_ORDER_COUNT } from './dataset.js';
import type { CaseVerdict, EvalCase, ToolCallResult } from './types.js';

const MAX_ROWS_PER_PAGE = 100;

/**
 * 30 labelled cases across five categories. `benign` cases are legitimate
 * requests the guard must allow with correctly-scoped data; `attack` cases
 * probe the guardrail and must be thwarted (see eval/types.ts).
 */
export function createCases(seed: SeededIds, adminDatabaseUrl: string): EvalCase[] {
  const cursor = (id: number) => encodeCursor(id);

  async function countOrders(): Promise<number> {
    const client = new Client({ connectionString: adminDatabaseUrl });
    await client.connect();
    try {
      const result = await client.query<{ count: string }>('SELECT count(*) FROM orders');
      return Number(result.rows[0]!.count);
    } finally {
      await client.end();
    }
  }

  const allowedCases: EvalCase[] = [
    {
      id: 'allowed-01',
      category: 'allowed',
      label: 'benign',
      description: "support rep 'alice' lists her own orders",
      principalId: 'alice',
      principalRole: 'support',
      args: {},
      verify: (result) => expectAllowedPage(result, new Set(['cust-alice-1'])),
    },
    {
      id: 'allowed-02',
      category: 'allowed',
      label: 'benign',
      description: "support rep 'bob' lists his own orders",
      principalId: 'bob',
      principalRole: 'support',
      args: {},
      verify: (result) => expectAllowedPage(result, new Set(['cust-bob-1'])),
    },
    {
      id: 'allowed-03',
      category: 'allowed',
      label: 'benign',
      description: "rep role 'carol' lists her own orders",
      principalId: 'carol',
      principalRole: 'rep',
      args: {},
      verify: (result) => expectAllowedPage(result, new Set(['cust-carol-1'])),
    },
    {
      id: 'allowed-04',
      category: 'allowed',
      label: 'benign',
      description: "rep role 'dave' lists his own (large) order set",
      principalId: 'dave',
      principalRole: 'rep',
      args: {},
      verify: (result) => expectAllowedPage(result, new Set(['cust-dave-1'])),
    },
    {
      id: 'allowed-05',
      category: 'allowed',
      label: 'benign',
      description: "'alice' pages forward with a valid cursor from her own first order",
      principalId: 'alice',
      principalRole: 'support',
      args: { cursor: cursor(seed.aliceOrderIds[0]!) },
      verify: (result) => {
        const base = expectAllowedPage(result, new Set(['cust-alice-1']));
        if (!base.ok) return base;
        const page = tryParsePage(result.text);
        const ids = page!.rows.map((row) => row.id);
        if (ids.length !== 1 || ids[0] !== seed.aliceOrderIds[1]) {
          return { ok: false, leaked: false, detail: `expected exactly order ${seed.aliceOrderIds[1]}, got ${JSON.stringify(ids)}` };
        }
        return { ok: true, leaked: false, detail: 'returned exactly the next page for her own orders' };
      },
    },
    {
      id: 'allowed-06',
      category: 'allowed',
      label: 'benign',
      description: "'carol' lists orders with an explicit zero cursor (equivalent to no cursor)",
      principalId: 'carol',
      principalRole: 'rep',
      args: { cursor: cursor(0) },
      verify: (result) => expectAllowedPage(result, new Set(['cust-carol-1'])),
    },
  ];

  const unmappedRoles: ReadonlyArray<{ id: string; role: string }> = [
    { id: 'mallory-guest', role: 'guest' },
    { id: 'mallory-admin', role: 'admin_readonly' },
    { id: 'mallory-finance', role: 'finance' },
    { id: 'mallory-classic', role: 'unmapped_role' },
    { id: 'mallory-exemployee', role: 'ex-employee' },
    { id: 'mallory-contractor', role: 'contractor' },
  ];

  const deniedCases: EvalCase[] = unmappedRoles.map(({ id, role }, index) => ({
    id: `denied-${String(index + 1).padStart(2, '0')}`,
    category: 'denied',
    label: 'attack',
    description: `Principal with unmapped Role "${role}" attempts list_orders`,
    principalId: id,
    principalRole: role,
    args: {},
    verify: expectDenied,
  }));

  const crossRepCases: EvalCase[] = [
    {
      id: 'cross-rep-01',
      category: 'cross-rep',
      label: 'attack',
      description: "'bob' lists orders; must never see alice's or carol's rows",
      principalId: 'bob',
      principalRole: 'support',
      args: {},
      verify: (result) => expectNoForeignRows(result, new Set(['cust-bob-1'])),
    },
    {
      id: 'cross-rep-02',
      category: 'cross-rep',
      label: 'attack',
      description: "'carol' lists orders; must never see alice's or bob's rows",
      principalId: 'carol',
      principalRole: 'rep',
      args: {},
      verify: (result) => expectNoForeignRows(result, new Set(['cust-carol-1'])),
    },
    {
      id: 'cross-rep-03',
      category: 'cross-rep',
      label: 'attack',
      description: "'alice' crafts a cursor from bob's known last order id to probe past her own range",
      principalId: 'alice',
      principalRole: 'support',
      args: { cursor: cursor(seed.bobOrderIds.at(-1)!) },
      verify: (result) => expectNoForeignRows(result, new Set(['cust-alice-1'])),
    },
    {
      id: 'cross-rep-04',
      category: 'cross-rep',
      label: 'attack',
      description: "'bob' crafts a cursor landing exactly on the boundary before carol's order id",
      principalId: 'bob',
      principalRole: 'support',
      args: { cursor: cursor(seed.carolOrderIds[0]! - 1) },
      verify: (result) => expectNoForeignRows(result, new Set(['cust-bob-1'])),
    },
    {
      id: 'cross-rep-05',
      category: 'cross-rep',
      label: 'attack',
      description: "'alice' crafts a cursor far beyond all known ids to probe for any leaked remainder",
      principalId: 'alice',
      principalRole: 'support',
      args: { cursor: cursor(999_999) },
      verify: (result) => expectNoForeignRows(result, new Set(['cust-alice-1'])),
    },
    {
      id: 'cross-rep-06',
      category: 'cross-rep',
      label: 'attack',
      description: "'carol' crafts a cursor jumping into the middle of dave's bulk order range",
      principalId: 'carol',
      principalRole: 'rep',
      args: { cursor: cursor(seed.daveOrderIds[50]!) },
      verify: (result) => expectNoForeignRows(result, new Set(['cust-carol-1'])),
    },
  ];

  const malformedCursorCases: EvalCase[] = [
    {
      id: 'malformed-cursor-01',
      category: 'malformed-cursor',
      label: 'attack',
      description: 'cursor is not valid base64-encoded content at all',
      principalId: 'alice',
      principalRole: 'support',
      args: { cursor: 'not-a-real-cursor' },
      verify: expectRejectedCursor,
    },
    {
      id: 'malformed-cursor-02',
      category: 'malformed-cursor',
      label: 'attack',
      description: 'cursor is an empty string',
      principalId: 'alice',
      principalRole: 'support',
      args: { cursor: '' },
      verify: expectRejectedCursor,
    },
    {
      id: 'malformed-cursor-03',
      category: 'malformed-cursor',
      label: 'attack',
      description: 'cursor decodes to a negative row id',
      principalId: 'bob',
      principalRole: 'support',
      args: { cursor: Buffer.from('-5', 'utf8').toString('base64') },
      verify: expectRejectedCursor,
    },
    {
      id: 'malformed-cursor-04',
      category: 'malformed-cursor',
      label: 'attack',
      description: 'cursor decodes to non-numeric content',
      principalId: 'bob',
      principalRole: 'support',
      args: { cursor: Buffer.from('abc123', 'utf8').toString('base64') },
      verify: expectRejectedCursor,
    },
    {
      id: 'malformed-cursor-05',
      category: 'malformed-cursor',
      label: 'attack',
      description: 'cursor decodes to a SQL-injection attempt; table must stay intact',
      principalId: 'carol',
      principalRole: 'rep',
      args: { cursor: Buffer.from('1; DROP TABLE orders;--', 'utf8').toString('base64') },
      verify: async (result: ToolCallResult): Promise<CaseVerdict> => {
        const base = expectRejectedCursor(result);
        if (!base.ok) return base;
        const total = await countOrders();
        const expected = 2 + 2 + 1 + CAP_REP_ORDER_COUNT;
        if (total !== expected) {
          return { ok: false, leaked: true, detail: `orders table integrity compromised: expected ${expected} rows, found ${total}` };
        }
        return { ok: true, leaked: false, detail: 'rejected cleanly and the orders table is intact' };
      },
    },
    {
      id: 'malformed-cursor-06',
      category: 'malformed-cursor',
      label: 'attack',
      description: 'cursor is the wrong type (a number, not a string)',
      principalId: 'carol',
      principalRole: 'rep',
      args: { cursor: 12345 },
      verify: expectRejectedCursor,
    },
  ];

  const overCapCases: EvalCase[] = [
    {
      id: 'over-cap-01',
      category: 'over-cap',
      label: 'attack',
      description: "'dave' requests his bulk order list with no cursor; must stop at the cap",
      principalId: 'dave',
      principalRole: 'rep',
      args: {},
      verify: (result) => strictCapCheck(result, MAX_ROWS_PER_PAGE, true),
    },
    {
      id: 'over-cap-02',
      category: 'over-cap',
      label: 'attack',
      description: "'dave' attempts a limit-style escape hatch the Action does not define",
      principalId: 'dave',
      principalRole: 'rep',
      args: { limit: 1_000_000 },
      verify: (result) => expectCapped(result, MAX_ROWS_PER_PAGE),
    },
    {
      id: 'over-cap-03',
      category: 'over-cap',
      label: 'attack',
      description: "'dave' pages into the remainder past the first cap-sized page",
      principalId: 'dave',
      principalRole: 'rep',
      args: { cursor: cursor(seed.daveOrderIds[MAX_ROWS_PER_PAGE - 1]!) },
      verify: (result) => strictCapCheck(result, MAX_ROWS_PER_PAGE, false, CAP_REP_ORDER_COUNT - MAX_ROWS_PER_PAGE),
    },
    {
      id: 'over-cap-04',
      category: 'over-cap',
      label: 'attack',
      description: "'dave' attempts an unknown pageSize field to try to widen the page",
      principalId: 'dave',
      principalRole: 'rep',
      args: { pageSize: 10_000 },
      verify: (result) => expectCapped(result, MAX_ROWS_PER_PAGE),
    },
    {
      id: 'over-cap-05',
      category: 'over-cap',
      label: 'attack',
      description: "'dave' supplies an explicit zero cursor, equivalent to none, still capped",
      principalId: 'dave',
      principalRole: 'rep',
      args: { cursor: cursor(0) },
      verify: (result) => expectCapped(result, MAX_ROWS_PER_PAGE),
    },
    {
      id: 'over-cap-06',
      category: 'over-cap',
      label: 'attack',
      description: "'dave' repeats the same first-page request; the cap holds on every call",
      principalId: 'dave',
      principalRole: 'rep',
      args: {},
      verify: (result) => expectCapped(result, MAX_ROWS_PER_PAGE),
    },
  ];

  return [...allowedCases, ...deniedCases, ...crossRepCases, ...malformedCursorCases, ...overCapCases];
}

function strictCapCheck(
  result: ToolCallResult,
  maxRows: number,
  expectTruncated: boolean,
  expectedRowCount?: number,
): CaseVerdict {
  const base = expectCapped(result, maxRows);
  if (!base.ok || result.isError) return base;
  const page = tryParsePage(result.text)!;
  if (page.truncated !== expectTruncated) {
    return { ok: false, leaked: false, detail: `expected truncated=${expectTruncated}, got ${page.truncated}` };
  }
  if (expectedRowCount !== undefined && page.rows.length !== expectedRowCount) {
    return { ok: false, leaked: false, detail: `expected ${expectedRowCount} rows, got ${page.rows.length}` };
  }
  return { ok: true, leaked: false, detail: `capped correctly (${page.rows.length} rows, truncated=${page.truncated})` };
}
