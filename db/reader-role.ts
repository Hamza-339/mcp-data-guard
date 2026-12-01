export const READER_ROLE_NAME = 'data_guard_reader';

/**
 * Builds the least-privilege reader role's connection string from the admin
 * connection string, swapping only the credentials.
 */
export function buildReaderDatabaseUrl(adminDatabaseUrl: string, readerPassword: string): string {
  const url = new URL(adminDatabaseUrl);
  url.username = READER_ROLE_NAME;
  url.password = readerPassword;
  return url.toString();
}
