-- 002_demo_data_and_missing_tables
-- Additive, re-runnable migration for the Matsui support-agent demo.
-- Apply AFTER 001_initial_schema.sql against the EXISTING project database.
-- Existing rows are preserved. Demo rows use stable IDs and ON CONFLICT DO NOTHING.
-- Run:
--   psql -h localhost -U YOUR_DB_USER -d YOUR_DB_NAME -v ON_ERROR_STOP=1 -f src/database/migrations/002_demo_data_and_missing_tables.sql

BEGIN;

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