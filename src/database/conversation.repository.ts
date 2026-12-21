
import { pool } from "./db.js";

export async function createConversation(customerId: string) {
  const result = await pool.query(
    `INSERT INTO conversations (customer_id)
     VALUES ($1)
     RETURNING id`,
    [customerId]
  );

  return result.rows[0].id as string;
}

export async function getConversation(
  conversationId: string,
  customerId: string
) {
  const result = await pool.query(
    `SELECT id, customer_id, pending_ticket_request_id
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
    `SELECT role, content
     FROM (
       SELECT cm.role, cm.content, cm.created_at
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
  }[];
}

export async function saveConversationMessage(
  conversationId: string,
  customerId: string,
  role: "user" | "assistant",
  content: string
) {
  await pool.query(
    `INSERT INTO conversation_messages (conversation_id, role, content)
     SELECT c.id, $3, $4
     FROM conversations c
     WHERE c.id = $1 AND c.customer_id = $2`,
    [conversationId, customerId, role, content]
  );

  await pool.query(
    `UPDATE conversations
     SET updated_at = NOW()
     WHERE id = $1 AND customer_id = $2`,
    [conversationId, customerId]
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
       (
         SELECT cm.content
         FROM conversation_messages cm
         WHERE cm.conversation_id = c.id
         ORDER BY cm.created_at DESC
         LIMIT 1
       ) AS last_message
     FROM conversations c
     WHERE c.customer_id = $1
     ORDER BY c.updated_at DESC
     LIMIT 50`,
    [customerId]
  );

  return result.rows;
}
