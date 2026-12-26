-- Phase 10: structured human support handoffs.
-- Additive migration. Apply after 004_whatsapp_mock_adapter.sql.

BEGIN;

-- Composite references below guarantee that a handoff cannot point at another
-- tenant's conversation, contact, plant or machine.
CREATE UNIQUE INDEX IF NOT EXISTS uq_conversations_customer_id_id
  ON conversations(customer_id, id);

CREATE TABLE IF NOT EXISTS support_handoffs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  contact_id UUID,
  conversation_id UUID NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('web', 'whatsapp')),
  plant_id UUID,
  machine_id UUID,
  machine_serial_number TEXT,
  machine_model TEXT,
  issue_summary TEXT NOT NULL CHECK (btrim(issue_summary) <> ''),
  symptoms JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(symptoms) = 'array'),
  error_code TEXT,
  troubleshooting_steps JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(troubleshooting_steps) = 'array'),
  historical_incidents JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(historical_incidents) = 'array'),
  technical_evidence_refs JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(technical_evidence_refs) = 'array'),
  historical_evidence_refs JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(historical_evidence_refs) = 'array'),
  escalation_reason TEXT NOT NULL CHECK (btrim(escalation_reason) <> ''),
  priority TEXT NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  status TEXT NOT NULL DEFAULT 'awaiting_customer_confirmation'
    CHECK (status IN (
      'awaiting_customer_confirmation', 'open', 'assigned',
      'in_progress', 'waiting_for_customer', 'resolved', 'cancelled'
    )),
  customer_confirmed_at TIMESTAMPTZ,
  confirmed_by_contact_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_support_handoffs_conversation
    FOREIGN KEY (customer_id, conversation_id)
    REFERENCES conversations(customer_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_support_handoffs_contact
    FOREIGN KEY (customer_id, contact_id)
    REFERENCES contacts(customer_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_support_handoffs_machine_location
    FOREIGN KEY (customer_id, plant_id, machine_id)
    REFERENCES machines(customer_id, plant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_support_handoffs_confirmed_contact
    FOREIGN KEY (customer_id, confirmed_by_contact_id)
    REFERENCES contacts(customer_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_support_handoff_confirmation
    CHECK (
      (status = 'awaiting_customer_confirmation' AND customer_confirmed_at IS NULL)
      OR status <> 'awaiting_customer_confirmation'
    )
);

CREATE INDEX IF NOT EXISTS idx_support_handoffs_customer_status_created
  ON support_handoffs(customer_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_handoffs_conversation_created
  ON support_handoffs(conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_handoffs_machine_created
  ON support_handoffs(customer_id, machine_id, created_at DESC)
  WHERE machine_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_support_handoffs_one_pending_per_conversation
  ON support_handoffs(conversation_id)
  WHERE status = 'awaiting_customer_confirmation';

ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS pending_support_handoff_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_conversations_pending_support_handoff'
  ) THEN
    ALTER TABLE conversations
      ADD CONSTRAINT fk_conversations_pending_support_handoff
      FOREIGN KEY (pending_support_handoff_id)
      REFERENCES support_handoffs(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_conversations_pending_support_handoff
  ON conversations(pending_support_handoff_id)
  WHERE pending_support_handoff_id IS NOT NULL;

COMMIT;
