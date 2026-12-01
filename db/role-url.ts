/**
 * Builds a database role's connection string from the admin connection
 * string, swapping only the credentials.
 */
export function buildRoleDatabaseUrl(adminDatabaseUrl: string, roleName: string, password: string): string {
  const url = new URL(adminDatabaseUrl);
  url.username = roleName;
  url.password = password;
  return url.toString();
}
