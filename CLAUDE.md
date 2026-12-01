## Agent skills

### Issue tracker

Issues tracked via GitHub Issues on Hamza-339/mcp-data-guard, using the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: one `GLOSSARY.md` + `docs/adr/` at repo root. See `docs/agents/domain.md`.

## Checks

Run `npm run check` (lint + typecheck + test) before committing — it's the same command CI runs on every pull request. The test suite's Seam-1 harness needs `DATABASE_URL` (a Postgres admin connection string: a Neon test branch locally, the CI Postgres service container in CI) and `READER_DB_PASSWORD` set; see `.env.example`.

## Project layout

- `src/actions/` — the curated Action registry (`registry.ts`) and each Action's implementation (e.g. `list-orders.ts`); `pagination.ts` holds the shared volume-guard cap/cursor.
- `src/db/pool.ts` — the guard's own DB connection: a single `Client` (not a `Pool`) that sets the per-session Principal context RLS policies read, plus the separate insert-only audit connection.
- `src/policy/loader.ts` + `policy/roles.json` — Role -> Action authorization (fail-closed).
- `src/audit/writer.ts` — the Audit Entry writer.
- `db/schema.sql` — the single idempotent migration: roles, RLS policies, the audit table. Applied by `db/migrate.ts`.
- `tests/helpers/` — the Seam-1 harness (`testDb.ts` migrates/seeds a real Postgres database, `spawnGuard.ts` launches the real stdio process).
