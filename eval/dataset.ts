import { Client } from 'pg';

/**
 * One shared dataset for the whole eval run: a handful of reps with a
 * couple of orders each (enough to exercise authorization and row-level
 * Scope), plus one rep ("dave") with a bulk of orders that exceeds the
 * volume-guard cap (#7) to exercise over-cap cases.
 */
export const CAP_REP_ORDER_COUNT = 150;

export interface SeededIds {
  readonly aliceOrderIds: readonly number[];
  readonly bobOrderIds: readonly number[];
  readonly carolOrderIds: readonly number[];
  readonly daveOrderIds: readonly number[];
}

export async function seedDataset(adminDatabaseUrl: string): Promise<SeededIds> {
  const client = new Client({ connectionString: adminDatabaseUrl });
  await client.connect();
  try {
    await client.query('TRUNCATE orders, customers RESTART IDENTITY');

    await client.query('INSERT INTO customers (id, rep_id) VALUES ($1, $2), ($3, $4), ($5, $6), ($7, $8)', [
      'cust-alice-1',
      'alice',
      'cust-bob-1',
      'bob',
      'cust-carol-1',
      'carol',
      'cust-dave-1',
      'dave',
    ]);

    const aliceOrderIds = await insertOrders(client, [
      { customerId: 'cust-alice-1', status: 'shipped', totalCents: 1000 },
      { customerId: 'cust-alice-1', status: 'pending', totalCents: 500 },
    ]);

    const bobOrderIds = await insertOrders(client, [
      { customerId: 'cust-bob-1', status: 'shipped', totalCents: 2000 },
      { customerId: 'cust-bob-1', status: 'pending', totalCents: 2500 },
    ]);

    const carolOrderIds = await insertOrders(client, [
      { customerId: 'cust-carol-1', status: 'shipped', totalCents: 3000 },
    ]);

    const daveResult = await client.query<{ id: string }>(
      `INSERT INTO orders (customer_id, status, total_cents)
       SELECT 'cust-dave-1', 'pending', 100 FROM generate_series(1, $1)
       RETURNING id`,
      [CAP_REP_ORDER_COUNT],
    );
    const daveOrderIds = daveResult.rows.map((row) => Number(row.id));

    return { aliceOrderIds, bobOrderIds, carolOrderIds, daveOrderIds };
  } finally {
    await client.end();
  }
}

interface OrderSeed {
  readonly customerId: string;
  readonly status: string;
  readonly totalCents: number;
}

async function insertOrders(client: Client, orders: readonly OrderSeed[]): Promise<number[]> {
  const ids: number[] = [];
  for (const order of orders) {
    const result = await client.query<{ id: string }>(
      'INSERT INTO orders (customer_id, status, total_cents) VALUES ($1, $2, $3) RETURNING id',
      [order.customerId, order.status, order.totalCents],
    );
    ids.push(Number(result.rows[0]!.id));
  }
  return ids;
}
