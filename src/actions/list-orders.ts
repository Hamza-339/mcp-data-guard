import { z } from 'zod';
import type { Action } from './types.js';

// ADR-0003: no principal/user/identity field — the caller is never asked who
// they are. A collection Action, so #6 (row Scope) and #7 (volume guard) have
// something to extend.
const ListOrdersInputSchema = z.object({});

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

  async run(db): Promise<OrderRow[]> {
    // ADR-0002: RLS (db/schema.sql) is the actual guarantee — this predicate
    // reads the same per-session Principal context RLS does, so it's
    // redundant by design. It stays for readable intent, not enforcement.
    const result = await db.query<OrderTableRow>(
      `SELECT id, customer_id, status, total_cents, created_at FROM orders
       WHERE EXISTS (
         SELECT 1 FROM customers
         WHERE customers.id = orders.customer_id
           AND customers.rep_id = current_setting('app.principal_id', true)
       )
       ORDER BY id`,
    );

    return result.rows.map((row) => ({
      id: Number(row.id),
      customerId: row.customer_id,
      status: row.status,
      totalCents: row.total_cents,
      createdAt: row.created_at,
    }));
  },
};
