-- Idempotent: safe to run repeatedly against a persistent Neon test branch,
-- and once per CI run against a fresh Postgres service container.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'data_guard_reader') THEN
    CREATE ROLE data_guard_reader LOGIN PASSWORD '__READER_PASSWORD__';
  ELSE
    ALTER ROLE data_guard_reader WITH LOGIN PASSWORD '__READER_PASSWORD__';
  END IF;
END
$$;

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
