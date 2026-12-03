# MCP Data Guard

Let an AI read your company database without giving it the keys.

## The problem

Businesses want an AI assistant that can answer questions against their real
data — order status, customer history, product counts. The easy way to wire
that up is to hand the AI a database connection string, or let it write its
own SQL. Both mean the AI can now run `DELETE FROM orders`, read every
customer's data regardless of who is asking, or export the entire table in
one query. An AI model can also be manipulated by text it reads (a malicious
email, a crafted support ticket) into doing something its operator never
asked for — "prompt injection." You cannot negotiate with that risk after
the fact; you have to make it structurally impossible before the first
query runs.

MCP Data Guard sits between the AI client and the database so that no
matter what the AI asks for — even if it's been tricked into asking for the
wrong thing — the worst it can do is run one of a small number of
pre-approved, read-only, per-person-scoped operations.

## What it does

- Lets the AI call only a short list of pre-written, read-only operations — never raw SQL
- Limits every person's AI session to the rows that person is allowed to see, enforced by the database itself
- Limits what each person's AI session is allowed to do at all, by role
- Caps how many rows come back in one call, so a single request can't walk the entire table
- Writes a tamper-resistant record of every attempted call — who, when, what, and whether it was allowed
- Never lets the AI claim to be someone it isn't — identity is set by whoever launches it, not by anything the AI says

## How it works

The AI client talks to the guard over stdio (standard input/output on the
same machine) — there is no network port to attack. The guard is the only
thing that ever talks to Postgres, and it does so as a locked-down
database role with Row-Level Security turned on.

```mermaid
flowchart LR
    A[AI Client] -- stdio --> B[MCP Data Guard]
    B -- audited Action call --> C[(Postgres\nRLS enforced)]
    B -- append-only --> D[(Audit Log)]
```

A person launches the guard themselves, and their identity goes in at
launch, not in anything the AI sends later. Every call the AI makes maps to
one curated Action, runs under that person's row-level scope, and gets
logged before and after it runs — allowed or denied.

## Security guarantees

- **The AI can only invoke a small, curated list of operations we wrote — never arbitrary SQL.** [ADR-0001](docs/adr/0001-curated-actions-no-raw-sql.md)
- **Which rows an operation can return, and whether it can write at all, is enforced by Postgres itself — not by trusting our code to get every query right.** [ADR-0002](docs/adr/0002-db-enforced-scoping.md)
- **A person's identity is fixed when their session starts and the AI can never change it, no matter what it's told to say.** [ADR-0003](docs/adr/0003-out-of-band-identity.md)

## Eval results

We maintain a labelled eval suite (`eval/RESULTS.md`) of 30 cases — allowed
calls, denied calls, attempts to read another person's rows, tampered
pagination cursors, and over-cap requests — run against the real server and
a real database, the same way a long-running AI client would use it.

**Before fixes:** precision 100.0%, recall 95.8%, 1 data leak detected.

**After fixes:** precision 100.0%, recall 100.0%, 0 data leaks. All 30
cases pass (24 attacks correctly thwarted, 6 benign calls correctly
allowed).

The one real leak the eval caught: the guard's database connection was
*pooled* (Neon's transaction-mode PgBouncer), which only guarantees a
backend stays dedicated to one client for the duration of a single
transaction — not for the life of a session. The guard had been setting a
person's identity once per connection at session level. With several
people's sessions held open and interleaved — exactly how a real AI client
behaves — one person's identity could survive on a pooled backend and leak
onto another person's call. The fix: set that identity fresh, inside its
own transaction, immediately before every single operation, so it is
always scoped to one call and gone the instant that call ends. Full
write-up in `eval/RESULTS.md`.

## Demo video



https://github.com/user-attachments/assets/f362d46f-7be3-426b-b779-7e102a54ee81





## Quick start

### 1. Get a database

Create a free [Neon](https://neon.tech) Postgres project. You'll need the
admin connection string it gives you.

### 2. Configure environment

Copy `.env.example` to `.env` and fill in your own values — see that file
for what each variable is for and which connection it belongs to. Never
commit `.env` or paste real connection strings anywhere.

```bash
cp .env.example .env
```

Then run the migration, which creates the least-privilege reader role, the
insert-only audit role, and the RLS policies:

```bash
npm run migrate
```

### 3. Point an AI client at it

Example Claude Desktop configuration (replace every placeholder before
use — do not commit real values):

```json
{
  "mcpServers": {
    "data-guard": {
      "command": "npx",
      "args": ["tsx", "/absolute/path/to/mcp-data-guard/src/index.ts"],
      "env": {
        "GUARD_DATABASE_URL": "postgresql://data_guard_reader:<password>@<host>/<db>?sslmode=require",
        "AUDIT_DATABASE_URL": "postgresql://data_guard_auditor:<password>@<host>/<db>?sslmode=require",
        "PRINCIPAL_ID": "<this-person's-id>",
        "PRINCIPAL_ROLE": "support"
      }
    }
  }
}
```

Each person who should be able to use the AI client gets their own entry
with their own `PRINCIPAL_ID` — identity is set here, out of band, never by
the AI.

## Running tests and the eval

```bash
npm run check   # lint + typecheck + test (what CI runs on every PR)
npm run eval     # the 30-case labelled eval suite against a real server
```

The test suite's integration harness needs `DATABASE_URL` (an admin
connection string — a Neon test branch locally, the CI Postgres service
container in CI) and `READER_DB_PASSWORD` set. See `.env.example`.

## Tech stack

- TypeScript (Node.js 24+)
- [`@modelcontextprotocol/sdk`](https://github.com/modelcontextprotocol) — the MCP server
- PostgreSQL, with Row-Level Security — tested against [Neon](https://neon.tech)
- `pg` — the Postgres driver
- `zod` — Action input validation
- `vitest` — tests and the real-database integration harness
- `tsx` — running TypeScript directly for scripts, migrations, and the eval

## For developers

See `docs/adr/` for the architecture decision records referenced above,
`GLOSSARY.md` for project vocabulary (Action, Principal, Scope, Role, Audit
Entry), and `CLAUDE.md` for repo layout and the agent-facing project
instructions.
