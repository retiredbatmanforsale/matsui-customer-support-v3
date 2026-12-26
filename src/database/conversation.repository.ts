
import { pool } from "./db.js";
import type { ChannelName } from "../channels/channel.types.js";

export async function createConversation(
  customerId: string,
  channel: ChannelName = "web",
  contactId: string | null = null
) {
  const result = await pool.query(
    `INSERT INTO conversations (customer_id, channel, contact_id)
     VALUES ($1, $2, $3)
     RETURNING id`,
    [customerId, channel, contactId]
  );

  return result.rows[0].id as string;
}

export async function getOrCreateWhatsAppConversation(
  customerId: string,
  contactId: string,
  inboundAt: Date
) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    // Serialize thread lookup/creation for this customer-contact pair.
    await client.query(
      `SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))`,
      [customerId, contactId]
    );

    const existing = await client.query(
      `SELECT id
       FROM conversations
       WHERE customer_id = $1
         AND (contact_id = $2 OR contact_id IS NULL)
       ORDER BY (contact_id = $2) DESC NULLS LAST, updated_at DESC
       LIMIT 1
       FOR UPDATE`,
      [customerId, contactId]
    );

    let conversationId: string;

    if (existing.rows.length > 0) {
      conversationId = String(existing.rows[0].id);
      await client.query(
        `UPDATE conversations
         SET contact_id = COALESCE(contact_id, $2),
             channel = 'whatsapp',
             last_inbound_at = $3,
             updated_at = NOW()
         WHERE id = $1 AND customer_id = $4`,
        [conversationId, contactId, inboundAt, customerId]
      );
    } else {
      const created = await client.query(
        `INSERT INTO conversations
           (customer_id, contact_id, channel, last_inbound_at)
         VALUES ($1, $2, 'whatsapp', $3)
         RETURNING id`,
        [customerId, contactId, inboundAt]
      );
      conversationId = String(created.rows[0].id);
    }

    await client.query("COMMIT");
    return conversationId;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getConversation(
  conversationId: string,
  customerId: string
) {
  const result = await pool.query(
    `SELECT
       id,
       customer_id,
       pending_ticket_request_id,
       pending_support_handoff_id,
       contact_id,
       channel,
       last_inbound_at,
       (
         SELECT e.id
         FROM conversation_escalations e
         WHERE e.conversation_id = conversations.id
           AND e.status IN ('open', 'assigned')
         ORDER BY e.created_at DESC
         LIMIT 1
       ) AS escalation_id,
       (
         SELECT e.status
         FROM conversation_escalations e
         WHERE e.conversation_id = conversations.id
           AND e.status IN ('open', 'assigned')
         ORDER BY e.created_at DESC
         LIMIT 1
       ) AS escalation_status
     FROM conversations
     WHERE id = $1 AND customer_id = $2`,
    [conversationId, customerId]
  );

  return result.rows[0] ?? null;
}

export async function getConversationHistory(
  conversationId: string,
  customerId: string
) {
  const result = await pool.query(
    `SELECT role, content, channel
     FROM (
       SELECT cm.role, cm.content, cm.channel, cm.created_at
       FROM conversation_messages cm
       JOIN conversations c ON c.id = cm.conversation_id
       WHERE cm.conversation_id = $1
         AND c.customer_id = $2
       ORDER BY cm.created_at DESC
       LIMIT 20
     ) recent
     ORDER BY created_at ASC`,
    [conversationId, customerId]
  );

  return result.rows as {
    role: "user" | "assistant";
    content: string;
    channel: ChannelName;
  }[];
}

export async function saveConversationMessage(
  conversationId: string,
  customerId: string,
  role: "user" | "assistant",
  content: string,
  channel: ChannelName = "web"
) {
  await pool.query(
    `INSERT INTO conversation_messages (conversation_id, role, content, channel)
     SELECT c.id, $3, $4, $5
     FROM conversations c
     WHERE c.id = $1 AND c.customer_id = $2`,
    [conversationId, customerId, role, content, channel]
  );

  await pool.query(
    `UPDATE conversations
     SET channel = $3,
         updated_at = NOW()
     WHERE id = $1 AND customer_id = $2`,
    [conversationId, customerId, channel]
  );
}

export async function setPendingTicketRequest(
  conversationId: string,
  customerId: string,
  requestId: string
) {
  await pool.query(
    `UPDATE conversations
     SET pending_ticket_request_id = $3,
         updated_at = NOW()
     WHERE id = $1 AND customer_id = $2`,
    [conversationId, customerId, requestId]
  );
}

export async function clearPendingTicketRequest(
  conversationId: string,
  customerId: string
) {
  await pool.query(
    `UPDATE conversations
     SET pending_ticket_request_id = NULL,
         updated_at = NOW()
     WHERE id = $1 AND customer_id = $2`,
    [conversationId, customerId]
  );
}

export async function getCustomerConversations(customerId: string) {
  const result = await pool.query(
    `SELECT
       c.id,
       c.created_at,
       c.updated_at,
       c.pending_ticket_request_id,
       c.contact_id,
       c.channel,
       (
         SELECT cm.content
         FROM conversation_messages cm
         WHERE cm.conversation_id = c.id
         ORDER BY cm.created_at DESC
         LIMIT 1
       ) AS last_message,
       (
         SELECT e.status
         FROM conversation_escalations e
         WHERE e.conversation_id = c.id
           AND e.status IN ('open', 'assigned')
         ORDER BY e.created_at DESC
         LIMIT 1
       ) AS escalation_status
     FROM conversations c
     WHERE c.customer_id = $1
     ORDER BY c.updated_at DESC
     LIMIT 50`,
    [customerId]
  );

  return result.rows;
}
