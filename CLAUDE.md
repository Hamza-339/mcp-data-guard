## Agent skills

### Issue tracker

Issues tracked via GitHub Issues on Hamza-339/mcp-data-guard, using the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: one `GLOSSARY.md` + `docs/adr/` at repo root. See `docs/agents/domain.md`.

## Checks

Run `npm run check` (lint + typecheck + test) before committing — it's the same command CI runs on every pull request. The test suite's Seam-1 harness needs `DATABASE_URL` (a Postgres admin connection string: a Neon test branch locally, the CI Postgres service container in CI) and `READER_DB_PASSWORD` set; see `.env.example`.
