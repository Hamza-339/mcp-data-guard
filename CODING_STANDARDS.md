# Coding Standards

Read during **review**, against the diff. These are the security invariants of mcp-data-guard that no automated check can fully stand in for — judgement calls the reviewer applies to every diff. Each rule names where its full rationale lives (the single source of truth): enforce the rule here, read the ADR or spec when a diff looks like it is bending one.

## Review rules

**The database is the guarantee.** Row visibility and read-only access rest on the least-privilege role and RLS. A security boundary enforced by a predicate in a hand-written Action query — rather than by the role and RLS — is wrong even when it returns the right rows. Even so, a row-scoped Action query should still carry that predicate itself, for readable intent — dropping it because RLS already covers it leaves the query reading as unscoped even though it isn't. — `docs/adr/0002-db-enforced-scoping.md`

**Denials are non-confirming.** A denied Action, or one whose rows are filtered away, returns a response identical whether or not the record exists. A hidden row and an absent row look the same in every error, count, and message. — spec #2

**Fail closed.** On invalid policy, missing Principal context, or ambiguous Scope, the code refuses access. Every error path lands on denial, never on a grant. — `docs/adr/0003-out-of-band-identity.md`, spec #2

**Audit Entries record metadata, never rows.** An Audit Entry carries Principal, timestamp, Action, arguments, outcome, and row count. Returned row contents stay out of the audit store. — `docs/adr/0002-db-enforced-scoping.md`

## Mechanical invariants — enforced by checks, not this file

These two are deterministic and live in the linter/CI once the toolchain exists (ticket #3), not as review prose. Listed so the reviewer knows tooling already covers them:

- **No raw-SQL surface.** Every query is parameterized; SQL is never built by string concatenation nor accepted as an Action argument. — `docs/adr/0001-curated-actions-no-raw-sql.md`
- **Identity comes only from launch context.** No Action input schema carries a principal / user / identity field. — `docs/adr/0003-out-of-band-identity.md`
