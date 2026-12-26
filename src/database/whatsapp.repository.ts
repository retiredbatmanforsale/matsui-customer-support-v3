
import { pool } from "./db.js";
import type { VerifiedChannelContact } from "../channels/channel.types.js";

export type MockWhatsAppEventStatus =
  | "processing"
  | "processed"
  | "rejected"
  | "failed";

export interface StoredMockWhatsAppEvent {
  status: MockWhatsAppEventStatus;
  response: Record<string, unknown> | null;
}

export async function findAuthorizedWhatsAppContact(
  normalizedPhone: string
): Promise<VerifiedChannelContact | null> {
  const result = await pool.query(
    `SELECT
       c.customer_id,
       c.id AS contact_id,
       c.full_name AS contact_name,
       c.phone,
       c.can_raise_tickets
     FROM contacts c
     JOIN customers cu ON cu.id = c.customer_id
     WHERE regexp_replace(COALESCE(c.phone, ''), '[^0-9]', '', 'g') = $1
       AND c.is_authorized = TRUE
       AND cu.status = 'active'
     ORDER BY c.created_at ASC
     LIMIT 2`,
    [normalizedPhone]
  );

  // Fail closed if the same number maps to more than one authorized contact.
  if (result.rows.length !== 1) return null;

  const row = result.rows[0];
  return {
    customerId: String(row.customer_id),
    contactId: String(row.contact_id),
    contactName: String(row.contact_name),
    phone: String(row.phone ?? ""),
    canRaiseTickets: Boolean(row.can_raise_tickets),
  };
}

export async function claimMockWhatsAppEvent(
  messageId: string,
  senderPhone: string
): Promise<
  | { claimed: true }
  | { claimed: false; existing: StoredMockWhatsAppEvent }
> {
  const inserted = await pool.query(
    `INSERT INTO mock_whatsapp_events
       (message_id, sender_phone, status)
     VALUES ($1, $2, 'processing')
     ON CONFLICT (sender_phone, message_id) DO NOTHING
     RETURNING message_id`,
    [messageId, senderPhone]
  );

  if (inserted.rows.length > 0) return { claimed: true };

  // Every known message ID is treated as already claimed, including failed
  // events. This prevents a webhook retry from replaying agent tools after a
  // partial failure. An operator can explicitly remove a failed event to retry it.
  const existing = await pool.query(
    `SELECT status, response
     FROM mock_whatsapp_events
     WHERE message_id = $1 AND sender_phone = $2`,
    [messageId, senderPhone]
  );

  if (existing.rows.length === 0) {
    throw new Error("Unable to claim or inspect WhatsApp message event.");
  }

  return {
    claimed: false,
    existing: {
      status: existing.rows[0].status as MockWhatsAppEventStatus,
      response: existing.rows[0].response ?? null,
    },
  };
}

export async function finishMockWhatsAppEvent(
  messageId: string,
  senderPhone: string,
  status: Exclude<MockWhatsAppEventStatus, "processing">,
  response: Record<string, unknown>
): Promise<void> {
  await pool.query(
    `UPDATE mock_whatsapp_events
     SET status = $2,
         response = $3::jsonb,
         updated_at = NOW(),
         processed_at = NOW()
     WHERE message_id = $1 AND sender_phone = $4`,
    [messageId, status, JSON.stringify(response), senderPhone]
  );
}
