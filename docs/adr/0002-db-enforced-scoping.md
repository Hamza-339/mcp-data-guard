# Scoping enforced in the database, not the application

Read-only access and per-Principal row visibility are enforced by Postgres itself — the guard connects with a **least-privilege role** (`SELECT` only on allow-listed tables, no writes/DDL) and relies on **Row-Level Security policies** keyed off a per-session Principal context set at connect time. A guard's value is in *not trusting* that every hand-written Action query is perfect; the database is the last line and must refuse writes and over-reads even when an Action is wrong.

## Considered Options

- **Application-centric**: each Action's query carries the principal predicate and read-only-ness rests on us only ever writing `SELECT`s. Rejected as the sole mechanism: one mistyped Action becomes a hole with nothing underneath to catch it.
- **Database-centric** (chosen): least-privilege role + RLS. Action queries still carry the predicate for readable intent, but the DB — not our discipline — guarantees the boundary.

## Consequences

Costs RLS policy authoring and reliably setting per-session Principal context on each connection. Per-user launch (ADR-0003) makes setting that context clean, since one process serves exactly one Principal. The audit log follows the same principle: it is written under a distinct insert-only role so the guarded role cannot rewrite its own trail, and it records call metadata only — never returned rows, which would make the log a second copy of the guarded data.
