
-- Matsui Phase: mock WhatsApp channel adapter.
-- Apply once against matsui_support after the existing schema.sql migrations.
-- This migration is additive and preserves existing conversations/messages.

BEGIN;

ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'web',
  ADD COLUMN IF NOT EXISTS contact_id UUID,
  ADD COLUMN IF NOT EXISTS last_inbound_at TIMESTAMPTZ;

DO $$
BEGIN
  ALTER TABLE conversations
    ADD CONSTRAINT chk_conversations_channel
    CHECK (channel IN ('web', 'whatsapp'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE conversations
    ADD CONSTRAINT fk_conversations_contact
    FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE SET NULL;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_conversations_customer_contact_updated
  ON conversations(customer_id, contact_id, updated_at DESC);

-- One persistent cross-channel thread per verified WhatsApp contact.
CREATE UNIQUE INDEX IF NOT EXISTS uq_conversations_customer_contact
  ON conversations(customer_id, contact_id)
  WHERE contact_id IS NOT NULL;

ALTER TABLE conversation_messages
  ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'web';

DO $$
BEGIN
  ALTER TABLE conversation_messages
    ADD CONSTRAINT chk_conversation_messages_channel
    CHECK (channel IN ('web', 'whatsapp'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS mock_whatsapp_events (
  message_id TEXT NOT NULL,
  sender_phone TEXT NOT NULL,
  status TEXT NOT NULL
    CHECK (status IN ('processing', 'processed', 'rejected', 'failed')),
  response JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ,
  PRIMARY KEY (sender_phone, message_id)
);

CREATE INDEX IF NOT EXISTS idx_mock_whatsapp_events_created
  ON mock_whatsapp_events(created_at DESC);

CREATE TABLE IF NOT EXISTS conversation_escalations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('web', 'whatsapp')),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'assigned', 'resolved', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_conversation_escalations_one_open
  ON conversation_escalations(conversation_id)
  WHERE status = 'open';

CREATE INDEX IF NOT EXISTS idx_conversation_escalations_customer_status
  ON conversation_escalations(customer_id, status, created_at DESC);

COMMIT;
