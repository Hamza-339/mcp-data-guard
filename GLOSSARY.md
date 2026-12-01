# MCP Data Guard

A standalone MCP server that gives an AI client safe, scoped, and audited access to a single business's own Postgres database (orders, products, customers). Single-tenant: one deployment serves one business and one database.

## Language

**Action**:
A single pre-defined operation the AI client may invoke, implemented as one MCP tool backed by a parameterized query written by us (e.g. "get order by id"). The AI never submits raw SQL; the set of Actions *is* the allow-list.
_Avoid_: Tool (when speaking about the domain; "tool" is the MCP transport term), Command, Query (reserve "query" for the SQL an Action runs internally)

**Principal**:
The specific person inside the business on whose behalf the AI client is acting. Established out-of-band when the guard process is launched for that person; the AI model never asserts or changes it.
_Avoid_: User (ambiguous — could mean the AI client), Account, Caller

**Audit Entry**:
An append-only record of a single attempted Action call — who, when, which Action, and the outcome — written to a store the Principal's database role cannot modify. Records call metadata and arguments, never the returned rows.
_Avoid_: Log line, Event, Trace

**Scope**:
The permissions attached to a Principal: which Actions they may invoke (Action-level) and which rows those Actions may return (row-level). A row-level Scope weaves the Principal's identity into every Action's query as a mandatory predicate.
_Avoid_: Permission (too generic on its own), Grant

**Role**:
A named bundle of Action permissions (e.g. `support`, `rep`) that a Principal is assigned at launch. The Role→Actions mapping lives in a version-controlled policy file; a Principal's row-visibility is derived separately from business relationships in the database.
_Avoid_: Group, Persona, Permission set
