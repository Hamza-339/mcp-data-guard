import { z } from 'zod';
import { decodeCursor, encodeCursor, MAX_ROWS_PER_PAGE, type Page } from './pagination.js';
import type { Action } from './types.js';

// ADR-0003: no principal/user/identity field — the caller is never asked who
// they are. `cursor` is the only input; there is no limit-style parameter,
// so the cap in pagination.ts can never be raised by a caller (#7).
const ListOrdersInputSchema = z.object({
  cursor: z.string().optional(),
});

interface OrderRow {
  id: number;
  customerId: string;
  status: string;
  totalCents: number;
  createdAt: string;
}

interface OrderTableRow {
  // pg returns bigint/BIGSERIAL columns as strings to avoid silent precision
  // loss above Number.MAX_SAFE_INTEGER.
  id: string;
  customer_id: string;
  status: string;
  total_cents: number;
  created_at: string;
}

export const listOrdersAction: Action<z.infer<typeof ListOrdersInputSchema>> = {
  name: 'list_orders',
  inputSchema: ListOrdersInputSchema,

  async run(db, input): Promise<Page<OrderRow>> {
    // `input.cursor ? ... : 0` would treat an empty-string cursor the same
    // as "not provided" (both falsy), bypassing decodeCursor's validation
    // entirely — check for absence explicitly instead.
    const afterId = input.cursor !== undefined ? decodeCursor(input.cursor) : 0;

    // ADR-0002: RLS (db/schema.sql) is the actual guarantee — this predicate
    // reads the same per-session Principal context RLS does, so it's
    // redundant by design. It stays for readable intent, not enforcement.
    // Fetches one row past the cap (#7) to detect truncation without a
    // second query.
    const result = await db.query<OrderTableRow>(
      `SELECT id, customer_id, status, total_cents, created_at FROM orders
       WHERE id > $2
         AND EXISTS (
           SELECT 1 FROM customers
           WHERE customers.id = orders.customer_id
             AND customers.rep_id = current_setting('app.principal_id', true)
         )
       ORDER BY id
       LIMIT $1`,
      [MAX_ROWS_PER_PAGE + 1, afterId],
    );

    const truncated = result.rows.length > MAX_ROWS_PER_PAGE;
    const pageRows = truncated ? result.rows.slice(0, MAX_ROWS_PER_PAGE) : result.rows;

    return {
      rows: pageRows.map((row) => ({
        id: Number(row.id),
        customerId: row.customer_id,
        status: row.status,
        totalCents: row.total_cents,
        createdAt: row.created_at,
      })),
      nextCursor: truncated ? encodeCursor(Number(pageRows.at(-1)!.id)) : null,
      truncated,
    };
  },
};
