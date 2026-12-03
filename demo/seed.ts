import { existsSync } from 'node:fs';
import { Client } from 'pg';

/**
 * Loads realistic sample data for a demo of the guard: two sales reps
 * (one with few orders, one with enough to trigger the #7 pagination cap)
 * and one support agent. The support agent owns no customers and is mapped
 * to an empty Action list in policy/roles.json, so any Action call for them
 * is denied by policy — that's the "refused action" moment in the demo, not
 * a bug to fix here.
 *
 * Run this against the Neon "demo" branch, never the test database — the
 * Seam-1 test harness truncates customers/orders on every run and would
 * wipe this data out from under a live demo. `npm run demo:seed` loads
 * `.env.demo` (via `--env-file=.env.demo`) instead of `.env` so the two
 * databases' credentials never get mixed up.
 *
 * Assumes db/schema.sql has already been applied (`npm run demo:migrate`)
 * against that same demo branch.
 */

const REP_ALICE = 'rep_alice';
const REP_BOB = 'rep_bob';
export const DEMO_SUPPORT_AGENT_ID = 'support_agent_dana';
export const DEMO_SUPPORT_AGENT_ROLE = 'support_agent';

interface SeedCustomer {
  readonly id: string;
  readonly repId: string;
}

interface SeedOrder {
  readonly customerId: string;
  readonly status: string;
  readonly totalCents: number;
}

const customers: SeedCustomer[] = [
  { id: 'cust_northwind', repId: REP_ALICE },
  { id: 'cust_acme', repId: REP_ALICE },
  { id: 'cust_initech', repId: REP_BOB },
  { id: 'cust_globex', repId: REP_BOB },
];

const statuses = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];

function ordersFor(customerId: string, count: number): SeedOrder[] {
  return Array.from({ length: count }, (_, i) => ({
    customerId,
    status: statuses[i % statuses.length],
    totalCents: 1_000 + ((i * 437) % 48_000),
  }));
}

// Alice: a handful of orders per customer — comfortably under the 100-row
// page cap, so her demo query returns a single, untruncated page.
const aliceOrders = [...ordersFor('cust_northwind', 4), ...ordersFor('cust_acme', 3)];

// Bob: enough orders across his customers to exceed MAX_ROWS_PER_PAGE (100)
// and force a truncated first page with a nextCursor.
const bobOrders = [...ordersFor('cust_initech', 70), ...ordersFor('cust_globex', 55)];

const orders: SeedOrder[] = [...aliceOrders, ...bobOrders];

async function seed(adminDatabaseUrl: string): Promise<void> {
  const client = new Client({ connectionString: adminDatabaseUrl });
  await client.connect();
  try {
    await client.query('TRUNCATE orders, customers RESTART IDENTITY');

    for (const customer of customers) {
      await client.query('INSERT INTO customers (id, rep_id) VALUES ($1, $2)', [customer.id, customer.repId]);
    }

    for (const order of orders) {
      await client.query('INSERT INTO orders (customer_id, status, total_cents) VALUES ($1, $2, $3)', [
        order.customerId,
        order.status,
        order.totalCents,
      ]);
    }
  } finally {
    await client.end();
  }
}

/** `--env-file=.env.demo` loads that file instead of the default `.env`. */
function resolveEnvFilePath(argv: readonly string[]): string {
  const flag = argv.find((arg) => arg.startsWith('--env-file='));
  return flag ? flag.slice('--env-file='.length) : '.env';
}

async function main(): Promise<void> {
  const envFilePath = resolveEnvFilePath(process.argv);
  if (existsSync(envFilePath)) {
    process.loadEnvFile(envFilePath);
  }

  const adminDatabaseUrl = process.env.DATABASE_URL;
  if (!adminDatabaseUrl) {
    throw new Error('DATABASE_URL is required to seed demo data.');
  }

  await seed(adminDatabaseUrl);

  process.stdout.write(
    [
      'Demo data loaded:',
      `  ${REP_ALICE}: 2 customers, ${aliceOrders.length} orders (fits on one page)`,
      `  ${REP_BOB}: 2 customers, ${bobOrders.length} orders (exceeds the 100-row page cap)`,
      `  ${DEMO_SUPPORT_AGENT_ID} (role "${DEMO_SUPPORT_AGENT_ROLE}"): no customers, mapped to zero Actions in policy/roles.json`,
      '',
    ].join('\n'),
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
