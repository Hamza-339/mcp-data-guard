import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAuditorDatabaseUrl } from '../db/auditor-role.js';
import { buildReaderDatabaseUrl } from '../db/reader-role.js';

/**
 * Writes/updates three Claude Desktop MCP server entries for the demo
 * (data-guard-alice, data-guard-bob, data-guard-support) from .env.demo's
 * credentials, without ever printing a password or connection string to
 * the terminal (user instruction — these end up in a config file on disk,
 * not in scrollback or logs).
 */

const REPO_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENTRY_POINT = path.join(REPO_ROOT, 'src', 'index.ts');

interface DemoPrincipal {
  readonly serverName: string;
  readonly principalId: string;
  readonly principalRole: string;
}

const DEMO_PRINCIPALS: readonly DemoPrincipal[] = [
  { serverName: 'data-guard-alice', principalId: 'rep_alice', principalRole: 'rep' },
  { serverName: 'data-guard-bob', principalId: 'rep_bob', principalRole: 'rep' },
  { serverName: 'data-guard-support', principalId: 'support_agent_dana', principalRole: 'support_agent' },
];

function buildServerIfNeeded(): void {
  const pkg = JSON.parse(readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')) as {
    scripts?: Record<string, string>;
  };
  if (pkg.scripts?.build) {
    process.stdout.write('Running npm run build...\n');
    execSync('npm run build', { cwd: REPO_ROOT, stdio: 'inherit' });
  } else {
    process.stdout.write('No build script defined; running the server directly via tsx.\n');
  }
}

/**
 * Claude Desktop's config file location is not the same on every install —
 * some builds use %LOCALAPPDATA%\Claude-Data\<per-install id>\ rather than
 * %APPDATA%\Claude\. `CLAUDE_CONFIG_PATH` in .env.demo overrides the
 * default below for installs that differ from this one.
 */
function resolveClaudeDesktopConfigPath(): string {
  const override = process.env.CLAUDE_CONFIG_PATH;
  if (override) {
    return override;
  }

  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) {
    throw new Error('LOCALAPPDATA is not set; this script expects to run on Windows.');
  }
  return path.join(localAppData, 'Claude-Data', 'claude_pzs8sxrjxfjjc', 'claude_desktop_config.json');
}

interface McpServerEntry {
  command: string;
  args: string[];
  env: Record<string, string>;
}

interface ClaudeDesktopConfig {
  mcpServers?: Record<string, McpServerEntry>;
  [key: string]: unknown;
}

function loadExistingConfig(configPath: string): ClaudeDesktopConfig {
  if (!existsSync(configPath)) {
    return { mcpServers: {} };
  }
  const raw = readFileSync(configPath, 'utf8');
  const parsed = raw.trim() === '' ? {} : (JSON.parse(raw) as ClaudeDesktopConfig);
  return { ...parsed, mcpServers: { ...parsed.mcpServers } };
}

function backUpConfig(configPath: string): void {
  if (!existsSync(configPath)) {
    return;
  }
  const timestamp = new Date().toISOString().replaceAll(':', '-');
  const backupPath = `${configPath}.bak-${timestamp}`;
  writeFileSync(backupPath, readFileSync(configPath));
  process.stdout.write(`Backed up existing config to ${backupPath}\n`);
}

function resolveEnvFilePath(): string {
  return path.join(REPO_ROOT, '.env.demo');
}

function loadDemoEnv(): { adminDatabaseUrl: string; readerPassword: string; auditorPassword: string } {
  const envFilePath = resolveEnvFilePath();
  if (!existsSync(envFilePath)) {
    throw new Error(`${envFilePath} is required; copy it from the demo instructions and fill in real values.`);
  }
  process.loadEnvFile(envFilePath);

  const adminDatabaseUrl = process.env.DATABASE_URL;
  if (!adminDatabaseUrl) {
    throw new Error('DATABASE_URL is required in .env.demo.');
  }
  const readerPassword = process.env.READER_DB_PASSWORD;
  if (!readerPassword) {
    throw new Error('READER_DB_PASSWORD is required in .env.demo.');
  }
  const auditorPassword = process.env.AUDITOR_DB_PASSWORD;
  if (!auditorPassword) {
    throw new Error('AUDITOR_DB_PASSWORD is required in .env.demo.');
  }

  return { adminDatabaseUrl, readerPassword, auditorPassword };
}

function main(): void {
  buildServerIfNeeded();

  const { adminDatabaseUrl, readerPassword, auditorPassword } = loadDemoEnv();
  const guardDatabaseUrl = buildReaderDatabaseUrl(adminDatabaseUrl, readerPassword);
  const auditDatabaseUrl = buildAuditorDatabaseUrl(adminDatabaseUrl, auditorPassword);

  const configPath = resolveClaudeDesktopConfigPath();
  mkdirSync(path.dirname(configPath), { recursive: true });
  backUpConfig(configPath);

  const config = loadExistingConfig(configPath);
  for (const principal of DEMO_PRINCIPALS) {
    config.mcpServers![principal.serverName] = {
      command: 'npx',
      args: ['tsx', ENTRY_POINT],
      env: {
        GUARD_DATABASE_URL: guardDatabaseUrl,
        AUDIT_DATABASE_URL: auditDatabaseUrl,
        PRINCIPAL_ID: principal.principalId,
        PRINCIPAL_ROLE: principal.principalRole,
      },
    };
  }

  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

  process.stdout.write(
    [
      `Wrote ${DEMO_PRINCIPALS.length} server entries to ${configPath}:`,
      ...DEMO_PRINCIPALS.map((p) => `  ${p.serverName} (${p.principalId}, role: ${p.principalRole})`),
      'Existing entries in that file, if any, were preserved.',
      'Restart Claude Desktop to pick up the change.',
      '',
    ].join('\n'),
  );
}

main();
