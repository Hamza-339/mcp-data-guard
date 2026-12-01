# Eval results

`npm run eval` runs 30 labelled cases (allowed Actions, denied Actions, cross-rep row
access attempts, malformed/tampered cursors, over-cap requests) through the real MCP
server against the test database, with guard connections held open and reused across
cases the same way a long-running AI client would.

## Before fixes

Guardrail precision: 100.0%
Guardrail recall: 95.8%
Data leaks detected: 1

The run that produced these numbers had already applied one fix to the harness itself
(spawning long-lived, reused guard connections per Principal); against the unfixed
guard code this surfaced one real bug.

## After fixes

Confusion matrix: TP=24 FP=0 TN=6 FN=0
Guardrail precision: 100.0%
Guardrail recall: 100.0%
Data leaks detected: 0

All 30 cases pass (24 attacks correctly thwarted, 6 benign calls correctly allowed).

## Bugs the eval caught, and the fix

1. **Empty-string cursor accepted as valid.** `decodeCursor` relied on `Number(decoded)`,
   and `Number('')` is `0` (not `NaN`), so a blank decoded cursor was accepted as
   `afterId = 0`; on top of that, `list-orders.ts` used `input.cursor ? ... : 0`, which
   treats `''` the same as "no cursor" and never even called `decodeCursor`. Fixed by
   rejecting a blank/whitespace-only decoded string in `decodeCursor` and checking
   `input.cursor !== undefined` instead of truthiness in `list-orders.ts`.

2. **Principal context could leak across a pooled database connection.** The guard set
   `app.principal_id` once per connection at session level
   (`set_config(..., false)`), but `GUARD_DATABASE_URL` is a pooled (PgBouncer
   transaction-mode) Neon endpoint, which only guarantees backend affinity for the
   duration of a single transaction — not a session. Holding multiple guard
   connections open and interleaving calls let one Principal's session-level context
   survive onto a backend reused by another Principal's call. Fixed by wrapping every
   Action call in its own transaction and setting the context with
   `set_config(..., true)` (`SET LOCAL`) inside it, so the context is always set fresh
   immediately before use and is guaranteed gone the instant the transaction ends.
