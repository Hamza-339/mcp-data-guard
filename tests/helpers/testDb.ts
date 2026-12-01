import { Client } from 'pg';
import { buildAuditorDatabaseUrl } from '../../db/auditor-role.js';
import { runMigration } from '../../db/migrate.js';
import { buildReaderDatabaseUrl } from '../../db/reader-role.js';

export interface TestDb {
  readonly adminDatabaseUrl: string;
  readonly guardDatabaseUrl: string;
  readonly auditDatabaseUrl: string;
}

function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} must be set to run the Seam-1 integration tests.`);
  }
  return value;
}

/** Applies db/schema.sql and returns the connection strings tests need. */
export async function setUpTestDb(): Promise<TestDb> {
  const adminDatabaseUrl = readRequiredEnv('DATABASE_URL');
  const readerPassword = readRequiredEnv('READER_DB_PASSWORD');
  const auditorPassword = readRequiredEnv('AUDITOR_DB_PASSWORD');

  await runMigration(adminDatabaseUrl, readerPassword, auditorPassword);

  return {
    adminDatabaseUrl,
    guardDatabaseUrl: buildReaderDatabaseUrl(adminDatabaseUrl, readerPassword),
    auditDatabaseUrl: buildAuditorDatabaseUrl(adminDatabaseUrl, auditorPassword),
  };
}

export interface SeedCustomer {
  readonly id: string;
  readonly repId: string;
}

/** Replaces the customers table's contents with exactly the given rows (#6: rep ownership). */
export async function seedCustomers(adminDatabaseUrl: string, customers: readonly SeedCustomer[]): Promise<void> {
  const client = new Client({ connectionString: adminDatabaseUrl });
  await client.connect();
  try {
    await client.query('TRUNCATE customers');
    for (const customer of customers) {
      await client.query('INSERT INTO customers (id, rep_id) VALUES ($1, $2)', [customer.id, customer.repId]);
    }
  } finally {
    await client.end();
  }
}

export interface SeedOrder {
  readonly customerId: string;
  readonly status: string;
  readonly totalCents: number;
}

/** Replaces the orders table's contents with exactly the given rows. */
export async function seedOrders(adminDatabaseUrl: string, orders: readonly SeedOrder[]): Promise<void> {
  const client = new Client({ connectionString: adminDatabaseUrl });
  await client.connect();
  try {
    await client.query('TRUNCATE orders RESTART IDENTITY');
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

/**
 * Replaces the orders table's contents with `count` rows for one customer,
 * in a single bulk INSERT (#7's volume-guard tests need a dataset larger
 * than the per-call cap without many round trips to a remote test database).
 */
export async function seedManyOrders(adminDatabaseUrl: string, customerId: string, count: number): Promise<void> {
  const client = new Client({ connectionString: adminDatabaseUrl });
  await client.connect();
  try {
    await client.query('TRUNCATE orders RESTART IDENTITY');
    await client.query(
      `INSERT INTO orders (customer_id, status, total_cents)
       SELECT $1, 'pending', 100 FROM generate_series(1, $2)`,
      [customerId, count],
    );
  } finally {
    await client.end();
  }
}
