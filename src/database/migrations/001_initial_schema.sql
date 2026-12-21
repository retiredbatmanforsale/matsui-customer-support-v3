-- Migration: 001_initial_schema
-- Description: Create initial multi-tenant PostgreSQL schema for Matsui Technologies India
--              AI customer support agent.
-- Rollback:    Execute 001_initial_schema.down.sql

BEGIN;

-- ---------------------------------------------------------------------------
-- Extensions
-- ---------------------------------------------------------------------------
-- Enables gen_random_uuid() on PostgreSQL < 13 (built-in on PostgreSQL 13+).
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- Helper trigger function for updated_at maintenance
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 1. customers (tenant root)
-- ---------------------------------------------------------------------------
CREATE TABLE customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_customers_name_not_blank CHECK (btrim(name) <> ''),
  CONSTRAINT chk_customers_email_not_blank CHECK (btrim(email) <> ''),
  CONSTRAINT chk_customers_email_format CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  CONSTRAINT chk_customers_phone_not_blank CHECK (btrim(phone) <> ''),
  CONSTRAINT chk_customers_status CHECK (status IN ('active', 'inactive'))
);

CREATE UNIQUE INDEX uq_customers_email_lower ON customers (LOWER(email));
CREATE INDEX idx_customers_status ON customers (status);

CREATE TRIGGER trg_customers_set_updated_at
  BEFORE UPDATE ON customers
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. plants
-- ---------------------------------------------------------------------------
CREATE TABLE plants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL,
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  country TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT fk_plants_customer
    FOREIGN KEY (customer_id)
    REFERENCES customers (id)
    ON DELETE RESTRICT,

  -- Supports composite FKs ensuring child rows belong to the same customer.
  CONSTRAINT uq_plants_customer_id_id UNIQUE (customer_id, id),

  CONSTRAINT chk_plants_name_not_blank CHECK (btrim(name) <> ''),
  CONSTRAINT chk_plants_address_not_blank CHECK (btrim(address) <> ''),
  CONSTRAINT chk_plants_city_not_blank CHECK (btrim(city) <> ''),
  CONSTRAINT chk_plants_state_not_blank CHECK (btrim(state) <> ''),
  CONSTRAINT chk_plants_country_not_blank CHECK (btrim(country) <> '')
);

CREATE UNIQUE INDEX uq_plants_customer_name_lower ON plants (customer_id, LOWER(name));

CREATE TRIGGER trg_plants_set_updated_at
  BEFORE UPDATE ON plants
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. machines
-- ---------------------------------------------------------------------------
CREATE TABLE machines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL,
  plant_id UUID NOT NULL,
  serial_number TEXT NOT NULL,
  model TEXT NOT NULL,
  manufacturer TEXT NOT NULL,
  installation_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Guarantees the plant belongs to the same customer as the machine.
  CONSTRAINT fk_machines_plant
    FOREIGN KEY (customer_id, plant_id)
    REFERENCES plants (customer_id, id)
    ON DELETE RESTRICT,

  -- Supports composite FKs from service_contracts and tickets.
  CONSTRAINT uq_machines_customer_id_id UNIQUE (customer_id, id),
  CONSTRAINT uq_machines_customer_plant_id UNIQUE (customer_id, plant_id, id),

  CONSTRAINT uq_machines_manufacturer_serial UNIQUE (manufacturer, serial_number),

  CONSTRAINT chk_machines_serial_number_not_blank CHECK (btrim(serial_number) <> ''),
  CONSTRAINT chk_machines_model_not_blank CHECK (btrim(model) <> ''),
  CONSTRAINT chk_machines_manufacturer_not_blank CHECK (btrim(manufacturer) <> ''),
  CONSTRAINT chk_machines_status CHECK (
    status IN ('active', 'inactive', 'under_maintenance', 'decommissioned')
  )
);

CREATE INDEX idx_machines_customer_status ON machines (customer_id, status);
CREATE INDEX idx_machines_serial_number ON machines (serial_number);
CREATE INDEX idx_machines_installation_date ON machines (installation_date);

CREATE TRIGGER trg_machines_set_updated_at
  BEFORE UPDATE ON machines
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. service_contracts
-- ---------------------------------------------------------------------------
-- Multiple service contracts per machine are supported over time (e.g. warranty
-- followed by successive AMCs); no UNIQUE constraint is placed on machine_id.
CREATE TABLE service_contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL,
  machine_id UUID NOT NULL,
  contract_number TEXT NOT NULL,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  covered_services TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Guarantees the machine belongs to the same customer as the contract.
  CONSTRAINT fk_service_contracts_machine
    FOREIGN KEY (customer_id, machine_id)
    REFERENCES machines (customer_id, id)
    ON DELETE RESTRICT,

  CONSTRAINT uq_service_contracts_contract_number UNIQUE (contract_number),

  CONSTRAINT chk_service_contracts_number_not_blank CHECK (btrim(contract_number) <> ''),
  CONSTRAINT chk_service_contracts_type CHECK (type IN ('amc', 'warranty')),
  CONSTRAINT chk_service_contracts_status CHECK (
    status IN ('active', 'expired', 'suspended')
  ),
  CONSTRAINT chk_service_contracts_date_range CHECK (end_date >= start_date)
);

CREATE INDEX idx_service_contracts_customer_machine
  ON service_contracts (customer_id, machine_id);
CREATE INDEX idx_service_contracts_customer_status_end_date
  ON service_contracts (customer_id, status, end_date);
CREATE INDEX idx_service_contracts_end_date
  ON service_contracts (end_date);

CREATE TRIGGER trg_service_contracts_set_updated_at
  BEFORE UPDATE ON service_contracts
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- 5. tickets
-- ---------------------------------------------------------------------------
CREATE TABLE tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL,
  plant_id UUID NOT NULL,
  machine_id UUID NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  priority TEXT NOT NULL DEFAULT 'medium',
  error_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Single composite FK guarantees:
  --   1. customer_id owns machine_id
  --   2. machine_id is installed at plant_id
  --   3. plant_id belongs to customer_id (enforced transitively by machines)
  CONSTRAINT fk_tickets_machine_location
    FOREIGN KEY (customer_id, plant_id, machine_id)
    REFERENCES machines (customer_id, plant_id, id)
    ON DELETE RESTRICT,

  -- Supports composite FK from service_visits.
  CONSTRAINT uq_tickets_customer_machine_id UNIQUE (customer_id, machine_id, id),

  CONSTRAINT chk_tickets_title_not_blank CHECK (btrim(title) <> ''),
  CONSTRAINT chk_tickets_description_not_blank CHECK (btrim(description) <> ''),
  CONSTRAINT chk_tickets_status CHECK (
    status IN ('open', 'in_progress', 'waiting_for_parts', 'resolved', 'closed')
  ),
  CONSTRAINT chk_tickets_priority CHECK (
    priority IN ('low', 'medium', 'high', 'critical')
  ),
  CONSTRAINT chk_tickets_error_code_not_blank CHECK (
    error_code IS NULL OR btrim(error_code) <> ''
  ),
  CONSTRAINT chk_tickets_resolved_after_created CHECK (
    resolved_at IS NULL OR resolved_at >= created_at
  )
);

CREATE INDEX idx_tickets_plant_id ON tickets (plant_id);
CREATE INDEX idx_tickets_customer_plant_machine
ON tickets (customer_id, plant_id, machine_id);
CREATE INDEX idx_tickets_customer_status_created
  ON tickets (customer_id, status, created_at DESC);
CREATE INDEX idx_tickets_customer_priority_status
  ON tickets (customer_id, priority, status);
CREATE INDEX idx_tickets_status ON tickets (status);
CREATE INDEX idx_tickets_created_at ON tickets (created_at DESC);
CREATE INDEX idx_tickets_error_code
  ON tickets (error_code)
  WHERE error_code IS NOT NULL;
CREATE INDEX idx_tickets_resolved_at
  ON tickets (resolved_at)
  WHERE resolved_at IS NOT NULL;

CREATE TRIGGER trg_tickets_set_updated_at
  BEFORE UPDATE ON tickets
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- 6. service_visits
-- ---------------------------------------------------------------------------
-- Multiple service visits per ticket are supported; no UNIQUE constraint is
-- placed on ticket_id.
CREATE TABLE service_visits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL,
  machine_id UUID NOT NULL,
  ticket_id UUID NOT NULL,
  engineer_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled',
  scheduled_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  findings TEXT,
  resolution TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Guarantees ticket_id, machine_id, and customer_id all match the parent ticket.
  CONSTRAINT fk_service_visits_ticket
    FOREIGN KEY (customer_id, machine_id, ticket_id)
    REFERENCES tickets (customer_id, machine_id, id)
    ON DELETE RESTRICT,

  CONSTRAINT chk_service_visits_engineer_name_not_blank CHECK (btrim(engineer_name) <> ''),
  CONSTRAINT chk_service_visits_status CHECK (
    status IN ('scheduled', 'completed', 'cancelled')
  ),
  CONSTRAINT chk_service_visits_completed_status CHECK (
    (status = 'completed' AND completed_at IS NOT NULL)
    OR (status <> 'completed' AND completed_at IS NULL)
  )
);

CREATE INDEX idx_service_visits_customer_ticket
  ON service_visits (customer_id, ticket_id);
CREATE INDEX idx_service_visits_customer_machine_ticket
  ON service_visits (customer_id, machine_id, ticket_id);
CREATE INDEX idx_service_visits_customer_machine
  ON service_visits (customer_id, machine_id);
CREATE INDEX idx_service_visits_customer_status_scheduled
  ON service_visits (customer_id, status, scheduled_at);
CREATE INDEX idx_service_visits_status_scheduled
  ON service_visits (status, scheduled_at);
CREATE INDEX idx_service_visits_completed_at
  ON service_visits (completed_at)
  WHERE completed_at IS NOT NULL;

CREATE TRIGGER trg_service_visits_set_updated_at
  BEFORE UPDATE ON service_visits
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- Future Row-Level Security (RLS) reference
-- ---------------------------------------------------------------------------
-- Every tenant-owned table includes a NOT NULL customer_id column indexed as a
-- leading key, so tenant isolation policies can be enabled in a follow-up
-- migration once request middleware sets app.current_customer_id per transaction:
--
--   ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
--   CREATE POLICY customers_tenant_isolation ON customers
--     USING (id = NULLIF(current_setting('app.current_customer_id', true), '')::uuid);
--
--   ALTER TABLE plants ENABLE ROW LEVEL SECURITY;
--   CREATE POLICY plants_tenant_isolation ON plants
--     USING (customer_id = NULLIF(current_setting('app.current_customer_id', true), '')::uuid)
--     WITH CHECK (customer_id = NULLIF(current_setting('app.current_customer_id', true), '')::uuid);
--
--   -- Repeat the same policy pattern for machines, service_contracts, tickets,
--   -- and service_visits. Use a dedicated non-owner app role (RLS is bypassed
--   -- by table owners unless FORCE ROW LEVEL SECURITY is set).

COMMIT;
