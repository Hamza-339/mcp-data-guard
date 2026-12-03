import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from 'pg';
import { AUDITOR_ROLE_NAME } from './auditor-role.js';
import { READER_ROLE_NAME } from './reader-role.js';

const SCHEMA_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), 'schema.sql');

/**
 * Applies db/schema.sql — idempotent, safe to run against a persistent Neon
 * test branch or a fresh CI Postgres container alike.
 */
export async function runMigration(
  adminDatabaseUrl: string,
  readerPassword: string,
  auditorPassword: string,
): Promise<void> {
  const template = readFileSync(SCHEMA_PATH, 'utf8');
  const script = template
    .replaceAll('__READER_PASSWORD__', readerPassword)
    .replaceAll('__AUDITOR_PASSWORD__', auditorPassword);

  const client = new Client({ connectionString: adminDatabaseUrl });
  await client.connect();
  try {
    await client.query(script);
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
    throw new Error('DATABASE_URL is required to run migrations.');
  }

  const readerPassword = process.env.READER_DB_PASSWORD;
  if (!readerPassword) {
    throw new Error('READER_DB_PASSWORD is required to run migrations.');
  }

  const auditorPassword = process.env.AUDITOR_DB_PASSWORD;
  if (!auditorPassword) {
    throw new Error('AUDITOR_DB_PASSWORD is required to run migrations.');
  }

  await runMigration(adminDatabaseUrl, readerPassword, auditorPassword);
  process.stdout.write(
    `Migration applied. Reader role "${READER_ROLE_NAME}" and auditor role "${AUDITOR_ROLE_NAME}" are ready.\n`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
