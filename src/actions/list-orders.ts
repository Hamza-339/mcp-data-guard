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
    const result = await db.query<OrderTableRow>(
      'SELECT id, customer_id, status, total_cents, created_at FROM orders ORDER BY id',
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
