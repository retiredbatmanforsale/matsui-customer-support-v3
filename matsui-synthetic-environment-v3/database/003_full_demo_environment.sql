-- 003_full_demo_environment.sql
-- Additive schema required by current repositories and the v3 synthetic benchmark.
-- Apply after 001_initial_schema.sql and 002_demo_data_and_missing_tables.sql.
BEGIN;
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
