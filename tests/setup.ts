import { existsSync } from 'node:fs';

// Local dev / Neon test branch reads credentials from .env; CI sets the same
// variables directly via the workflow's `env:`, so this is a no-op there.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}
