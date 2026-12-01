# Curated Actions, not raw SQL

The AI client interacts with the database only through **Actions** — pre-written, parameterized queries we author and expose as MCP tools — never by submitting SQL. We chose this because making "guard" a structural property (destructive or over-broad queries simply cannot be expressed) is far safer than trying to perfectly sandbox adversarial SQL (CTEs, functions, subqueries, exfiltration via crafted predicates) submitted by a model that may be prompt-injected.

## Considered Options

- **Guarded raw SQL**: the AI writes SQL and the server parses/polices it. Rejected: safely sandboxing SQL is a hard, open-ended adversarial problem, and getting it 99% right still leaves holes.
- **Curated Actions** (chosen): the allow-list *is* the set of Actions; there is no SQL surface to attack.

## Consequences

The AI can only do what we have pre-built — ad-hoc questions are not possible. If ad-hoc flexibility is needed later, it enters as a single, tightly-boxed Action, not as a general SQL door.
