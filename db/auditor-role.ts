import { buildRoleDatabaseUrl } from './role-url.js';

export const AUDITOR_ROLE_NAME = 'data_guard_auditor';

export function buildAuditorDatabaseUrl(adminDatabaseUrl: string, auditorPassword: string): string {
  return buildRoleDatabaseUrl(adminDatabaseUrl, AUDITOR_ROLE_NAME, auditorPassword);
}
