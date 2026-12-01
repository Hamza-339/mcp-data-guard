-- Idempotent: safe to run repeatedly against a persistent Neon test branch,
-- and once per CI run against a fresh Postgres service container.
--
-- Gotcha: GRANTing INSERT on a table with a BIGSERIAL/SERIAL column does not
-- also grant the inserting role USAGE on that column's backing sequence —
-- Postgres raises "permission denied for sequence <table>_<col>_seq" on the
-- very first insert otherwise. Any new insert-capable role needs its own
-- `GRANT USAGE ON SEQUENCE ...` alongside the table grant (see
-- data_guard_auditor below for the pattern).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'data_guard_reader') THEN
    CREATE ROLE data_guard_reader LOGIN PASSWORD '__READER_PASSWORD__';
  ELSE
    ALTER ROLE data_guard_reader WITH LOGIN PASSWORD '__READER_PASSWORD__';
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'data_guard_auditor') THEN
    CREATE ROLE data_guard_auditor LOGIN PASSWORD '__AUDITOR_PASSWORD__';
  ELSE
    ALTER ROLE data_guard_auditor WITH LOGIN PASSWORD '__AUDITOR_PASSWORD__';
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  rep_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id BIGSERIAL PRIMARY KEY,
  customer_id TEXT NOT NULL,
  status TEXT NOT NULL,
  total_cents INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ADR-0002: least-privilege read-only role for the guard's own connection —
-- SELECT only on allow-listed tables, no writes, no DDL.
GRANT USAGE ON SCHEMA public TO data_guard_reader;
GRANT SELECT ON orders TO data_guard_reader;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON orders FROM data_guard_reader;
GRANT SELECT ON customers TO data_guard_reader;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON customers FROM data_guard_reader;

-- Row-level Scope (#6): visibility is derived from the existing rep_id
-- relationship on customers, never from config. `app.principal_id` is set
-- once per connection by the database access layer (ADR-0002); a row a
-- Principal may not see is filtered the same way a nonexistent row would
-- be — no error, no distinguishing count.
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS customers_visible_to_owning_rep ON customers;
CREATE POLICY customers_visible_to_owning_rep ON customers
  USING (rep_id = current_setting('app.principal_id', true));

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS orders_visible_to_owning_rep ON orders;
CREATE POLICY orders_visible_to_owning_rep ON orders
  USING (
    EXISTS (
      SELECT 1 FROM customers
      WHERE customers.id = orders.customer_id
        AND customers.rep_id = current_setting('app.principal_id', true)
    )
  );

-- Append-only Audit Entry store (#4): records call metadata and arguments,
-- never the returned rows, so the trail never becomes a second copy of the
-- guarded data.
CREATE TABLE IF NOT EXISTS audit_entries (
  id BIGSERIAL PRIMARY KEY,
  principal_id TEXT NOT NULL,
  principal_role TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  action_name TEXT NOT NULL,
  arguments JSONB NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('allowed', 'denied', 'error')),
  row_count INTEGER
);

-- ADR-0002: distinct insert-only role for the audit trail, so the role
-- serving Actions cannot modify or delete entries it is responsible for.
GRANT USAGE ON SCHEMA public TO data_guard_auditor;
GRANT INSERT ON audit_entries TO data_guard_auditor;
GRANT USAGE ON SEQUENCE audit_entries_id_seq TO data_guard_auditor;
REVOKE SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON audit_entries FROM data_guard_auditor;
REVOKE ALL ON audit_entries FROM data_guard_reader;
