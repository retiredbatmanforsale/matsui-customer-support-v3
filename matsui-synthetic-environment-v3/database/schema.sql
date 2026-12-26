-- Matsui Support Agent — complete v3 database schema
-- Reconstructed from repository migrations 001 + 002 and synthetic-environment v3 schema 003.
-- Apply only to a freshly created, empty matsui_support database.
-- PostgreSQL 18; requires pgcrypto and pgvector (vector) extensions to be installed.
-- Data seed is separate: seed-v3.sql.

BEGIN;

-- ===== 001 — core tenant, plant, machine, contract, ticket and visit tables =====
-- Migration: 001_initial_schema
-- Description: Create initial multi-tenant PostgreSQL schema for Matsui Technologies India
--              AI customer support agent.
-- Rollback:    Execute 001_initial_schema.down.sql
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

-- ===== 002 — conversation persistence tables =====
-- 002_demo_data_and_missing_tables
-- Additive, re-runnable migration for the Matsui support-agent demo.
-- Apply AFTER 001_initial_schema.sql against the EXISTING project database.
-- Existing rows are preserved. Demo rows use stable IDs and ON CONFLICT DO NOTHING.
-- Run:
--   psql -h localhost -U YOUR_DB_USER -d YOUR_DB_NAME -v ON_ERROR_STOP=1 -f src/database/migrations/002_demo_data_and_missing_tables.sql
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- Conversation persistence (the application repositories depend on these).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  pending_ticket_request_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS pending_ticket_request_id UUID;

CREATE TABLE IF NOT EXISTS conversation_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user','assistant','tool')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_conversations_customer_updated
  ON conversations(customer_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversation_messages_conversation_created
  ON conversation_messages(conversation_id, created_at);

-- ---------------------------------------------------------------------------
-- Ticket request staging: requests are not tickets until explicitly confirmed.
-- ---------------------------------------------------------------------------

-- ===== 003 — contacts, service requests, parts, orders, interactions and document chunks =====
-- 003_full_demo_environment.sql
-- Additive schema required by current repositories and the v3 synthetic benchmark.
-- Apply after 001_initial_schema.sql and 002_demo_data_and_missing_tables.sql.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  plant_id UUID,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL,
  is_authorized BOOLEAN NOT NULL DEFAULT FALSE,
  can_raise_tickets BOOLEAN NOT NULL DEFAULT FALSE,
  can_place_orders BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_contacts_customer_id_id UNIQUE(customer_id, id),
  CONSTRAINT fk_contacts_plant FOREIGN KEY (customer_id, plant_id)
    REFERENCES plants(customer_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_contacts_customer ON contacts(customer_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_contacts_email_lower ON contacts(LOWER(email));

ALTER TABLE service_contracts
  ADD COLUMN IF NOT EXISTS annual_visit_limit INTEGER,
  ADD COLUMN IF NOT EXISTS breakdown_visit_fee NUMERIC(12,2);
CREATE UNIQUE INDEX IF NOT EXISTS uq_service_contracts_customer_id_id
  ON service_contracts(customer_id, id);

ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS ticket_number TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_tickets_customer_ticket_number
  ON tickets(customer_id, ticket_number)
  WHERE ticket_number IS NOT NULL;
CREATE SEQUENCE IF NOT EXISTS matsui_ticket_number_seq START WITH 5000;

CREATE OR REPLACE FUNCTION assign_matsui_ticket_number()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.ticket_number IS NULL OR btrim(NEW.ticket_number) = '' THEN
    NEW.ticket_number := 'MTS-' || lpad(nextval('matsui_ticket_number_seq')::text, 4, '0');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_assign_matsui_ticket_number ON tickets;
CREATE TRIGGER trg_assign_matsui_ticket_number
  BEFORE INSERT ON tickets
  FOR EACH ROW EXECUTE FUNCTION assign_matsui_ticket_number();

ALTER TABLE service_visits
  ADD COLUMN IF NOT EXISTS service_contract_id UUID;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_service_visits_contract') THEN
    ALTER TABLE service_visits
      ADD CONSTRAINT fk_service_visits_contract
      FOREIGN KEY (customer_id, service_contract_id)
      REFERENCES service_contracts(customer_id, id);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_service_visits_contract_completed
  ON service_visits(service_contract_id, completed_at) WHERE status = 'completed';

CREATE TABLE IF NOT EXISTS spare_parts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  part_number TEXT NOT NULL UNIQUE,
  part_name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'each',
  list_price NUMERIC(12,2) NOT NULL CHECK (list_price >= 0),
  lead_time_days INTEGER NOT NULL DEFAULT 0 CHECK (lead_time_days >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE IF NOT EXISTS machine_part_compatibility (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_model TEXT NOT NULL,
  spare_part_id UUID NOT NULL REFERENCES spare_parts(id) ON DELETE RESTRICT,
  fitment_notes TEXT NOT NULL DEFAULT '',
  UNIQUE(machine_model, spare_part_id)
);
CREATE INDEX IF NOT EXISTS idx_mpc_model ON machine_part_compatibility(machine_model);

CREATE TABLE IF NOT EXISTS service_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location_code TEXT NOT NULL UNIQUE,
  location_name TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'India'
);
CREATE TABLE IF NOT EXISTS inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  spare_part_id UUID NOT NULL REFERENCES spare_parts(id) ON DELETE RESTRICT,
  service_location_id UUID NOT NULL REFERENCES service_locations(id) ON DELETE RESTRICT,
  quantity_on_hand INTEGER NOT NULL CHECK (quantity_on_hand >= 0),
  quantity_reserved INTEGER NOT NULL DEFAULT 0 CHECK (quantity_reserved >= 0),
  reorder_level INTEGER NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
  last_counted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(spare_part_id, service_location_id),
  CHECK (quantity_reserved <= quantity_on_hand)
);

CREATE TABLE IF NOT EXISTS parts_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  plant_id UUID NOT NULL,
  machine_id UUID NOT NULL,
  contact_id UUID,
  order_number TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('awaiting_approval','processing','dispatched','delayed','delivered','cancelled')),
  ordered_at DATE NOT NULL,
  expected_delivery_at DATE,
  dispatched_at DATE,
  delivered_at DATE,
  shipping_carrier TEXT,
  tracking_number TEXT,
  notes TEXT NOT NULL DEFAULT '',
  FOREIGN KEY(customer_id, plant_id, machine_id)
    REFERENCES machines(customer_id, plant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY(customer_id, contact_id)
    REFERENCES contacts(customer_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_parts_orders_customer_status
  ON parts_orders(customer_id, status, ordered_at DESC);

CREATE TABLE IF NOT EXISTS parts_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES parts_orders(id) ON DELETE CASCADE,
  spare_part_id UUID NOT NULL REFERENCES spare_parts(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
  line_status TEXT NOT NULL DEFAULT 'processing'
);
CREATE INDEX IF NOT EXISTS idx_parts_order_items_order ON parts_order_items(order_id);

CREATE TABLE IF NOT EXISTS support_interactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  contact_id UUID,
  machine_id UUID,
  ticket_id UUID,
  channel TEXT NOT NULL CHECK (channel IN ('email','chat','whatsapp','phone','service_report')),
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL,
  source_reference TEXT NOT NULL,
  raw_format TEXT NOT NULL DEFAULT 'text',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  FOREIGN KEY(customer_id, contact_id) REFERENCES contacts(customer_id, id) ON DELETE RESTRICT,
  FOREIGN KEY(customer_id, machine_id) REFERENCES machines(customer_id, id) ON DELETE RESTRICT,
  FOREIGN KEY(customer_id, machine_id, ticket_id)
    REFERENCES tickets(customer_id, machine_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_support_interactions_customer_date
  ON support_interactions(customer_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_interactions_machine
  ON support_interactions(customer_id, machine_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS service_ticket_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  machine_serial_number TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  priority TEXT NOT NULL CHECK (priority IN ('low','medium','high')),
  error_code TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','cancelled')),
  ticket_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ,
  FOREIGN KEY(ticket_id) REFERENCES tickets(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_ticket_requests_customer_status
  ON service_ticket_requests(customer_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS document_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES customers(id) ON DELETE CASCADE,
  document_name TEXT NOT NULL,
  document_type TEXT NOT NULL,
  machine_model TEXT,
  section_title TEXT NOT NULL,
  content TEXT NOT NULL,
  embedding vector(768),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  search_vector TSVECTOR NOT NULL DEFAULT ''::tsvector,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_document_chunks_customer_type ON document_chunks(customer_id, document_type);
CREATE INDEX IF NOT EXISTS idx_document_chunks_model ON document_chunks(machine_model);
CREATE INDEX IF NOT EXISTS idx_document_chunks_search ON document_chunks USING GIN(search_vector);
CREATE INDEX IF NOT EXISTS idx_document_chunks_metadata ON document_chunks USING GIN(metadata);
CREATE INDEX IF NOT EXISTS idx_document_chunks_source_id
  ON document_chunks ((metadata->>'sourceId'));
CREATE INDEX IF NOT EXISTS idx_document_chunks_source_class
  ON document_chunks ((metadata->>'sourceClass'));

CREATE OR REPLACE FUNCTION refresh_document_chunk_search_vector()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.search_vector := to_tsvector('english',
    coalesce(NEW.document_name,'') || ' ' ||
    coalesce(NEW.document_type,'') || ' ' ||
    coalesce(NEW.machine_model,'') || ' ' ||
    coalesce(NEW.section_title,'') || ' ' ||
    coalesce(NEW.content,''));
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_document_chunks_search_vector ON document_chunks;
CREATE TRIGGER trg_document_chunks_search_vector
  BEFORE INSERT OR UPDATE OF document_name, document_type, machine_model, section_title, content
  ON document_chunks FOR EACH ROW
  EXECUTE FUNCTION refresh_document_chunk_search_vector();

COMMIT;
