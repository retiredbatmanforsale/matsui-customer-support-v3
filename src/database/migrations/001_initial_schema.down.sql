-- Rollback: 001_initial_schema
-- Description: Reverses 001_initial_schema.sql by dropping tables in reverse
--              foreign-key dependency order and removing the helper trigger
--              function.
-- Note:        The pgcrypto extension is intentionally retained in case other
--              schemas or database objects depend on it.
-- Warning:     Dropping these tables permanently removes all stored records.
--              CASCADE is intentionally omitted to avoid silently dropping
--              unexpected dependent objects.

BEGIN;

DROP TABLE IF EXISTS service_visits;
DROP TABLE IF EXISTS tickets;
DROP TABLE IF EXISTS service_contracts;
DROP TABLE IF EXISTS machines;
DROP TABLE IF EXISTS plants;
DROP TABLE IF EXISTS customers;

DROP FUNCTION IF EXISTS set_updated_at();

COMMIT;
