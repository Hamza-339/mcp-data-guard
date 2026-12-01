import { buildRoleDatabaseUrl } from './role-url.js';

export const READER_ROLE_NAME = 'data_guard_reader';

export function buildReaderDatabaseUrl(adminDatabaseUrl: string, readerPassword: string): string {
  return buildRoleDatabaseUrl(adminDatabaseUrl, READER_ROLE_NAME, readerPassword);
}
