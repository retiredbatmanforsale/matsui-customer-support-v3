import { pool } from "./db.js";
import type { PoolClient } from "pg";
import type {
  SupportEvidenceRefInput,
  SupportHandoffDraftInput,
} from "../agent/support-handoff.service.js";
import type { ChannelName } from "../channels/channel.types.js";

interface CreateSupportHandoffInput {
  customerId: string;
  conversationId: string;
  contactId?: string | null;
  channel: ChannelName;
  draft: SupportHandoffDraftInput;
}

async function resolveEvidenceRefs(
  client: PoolClient,
  customerId: string,
  refs: SupportEvidenceRefInput[]
) {
  const verified = [];
  for (const ref of refs) {
    const result = await client.query(
      `SELECT DISTINCT
         document_name,
         document_type,
         section_title,
         metadata->>'sourceId' AS source_id,
         metadata->'evidenceIds' AS evidence_ids
       FROM document_chunks
       WHERE (customer_id = $1 OR customer_id IS NULL)
         AND document_name = $2
         AND section_title = $3
       LIMIT 1`,
      [customerId, ref.documentName, ref.sectionTitle]
    );
    if (result.rows[0]) verified.push(result.rows[0]);
  }
  return verified;
}

export async function createSupportHandoffDraft(input: CreateSupportHandoffInput) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const conversationResult = await client.query(
      `SELECT id, contact_id, pending_ticket_request_id, pending_support_handoff_id
       FROM conversations
       WHERE id = $1 AND customer_id = $2
       FOR UPDATE`,
      [input.conversationId, input.customerId]
    );
    if (!conversationResult.rows[0]) {
      throw new Error("Conversation not found for this customer.");
    }
    const conversation = conversationResult.rows[0];

    if (conversation.pending_ticket_request_id) {
      throw new Error("A service-ticket request is already awaiting confirmation. Resolve it before preparing a support handoff.");
    }

    if (conversation.pending_support_handoff_id) {
      const pending = await client.query(
        `SELECT * FROM support_handoffs
         WHERE id = $1 AND customer_id = $2
           AND status = 'awaiting_customer_confirmation'`,
        [conversation.pending_support_handoff_id, input.customerId]
      );
      if (pending.rows[0]) {
        await client.query("COMMIT");
        return { handoff: pending.rows[0], alreadyPending: true };
      }
    }

    const contactId = input.contactId ?? conversation.contact_id ?? null;
    if (input.channel === "whatsapp" && !contactId) {
      throw new Error("A verified WhatsApp contact is required for a WhatsApp handoff.");
    }
    if (contactId) {
      const contact = await client.query(
        `SELECT id FROM contacts
         WHERE customer_id = $1 AND id = $2 AND is_authorized = TRUE`,
        [input.customerId, contactId]
      );
      if (!contact.rows[0]) {
        throw new Error("The handoff contact is not an authorized contact for this customer.");
      }
    }

    let machine: Record<string, unknown> | null = null;
    if (input.draft.machineSerialNumber) {
      const machineResult = await client.query(
        `SELECT m.id, m.plant_id, m.serial_number, m.model,
                p.name AS plant_name
         FROM machines m
         JOIN plants p
           ON p.id = m.plant_id AND p.customer_id = m.customer_id
         WHERE m.customer_id = $1 AND m.serial_number = $2
         LIMIT 1`,
        [input.customerId, input.draft.machineSerialNumber]
      );
      machine = machineResult.rows[0] ?? null;
      if (!machine) {
        throw new Error("The machine serial number was not found under this customer. No handoff was created.");
      }
    }

    const machineId = machine?.id ? String(machine.id) : null;
    const plantId = machine?.plant_id ? String(machine.plant_id) : null;

    const [tickets, visits, interactions, technicalEvidence, historicalEvidence] =
      await Promise.all([
        client.query(
          `SELECT id, title, description, status, priority, error_code, created_at
           FROM tickets
           WHERE customer_id = $1 AND ($2::uuid IS NULL OR machine_id = $2)
           ORDER BY created_at DESC LIMIT 5`,
          [input.customerId, machineId]
        ),
        client.query(
          `SELECT id, ticket_id, engineer_name, status, scheduled_at,
                  completed_at, findings, resolution
           FROM service_visits
           WHERE customer_id = $1 AND ($2::uuid IS NULL OR machine_id = $2)
           ORDER BY COALESCE(completed_at, scheduled_at) DESC LIMIT 5`,
          [input.customerId, machineId]
        ),
        client.query(
          `SELECT id, channel, subject, body, occurred_at, source_reference
           FROM support_interactions
           WHERE customer_id = $1 AND ($2::uuid IS NULL OR machine_id = $2)
           ORDER BY occurred_at DESC LIMIT 5`,
          [input.customerId, machineId]
        ),
        resolveEvidenceRefs(client, input.customerId, input.draft.technicalEvidenceRefs ?? []),
        resolveEvidenceRefs(client, input.customerId, input.draft.historicalEvidenceRefs ?? []),
      ]);

    const historicalIncidents = [
      ...tickets.rows.map((row) => ({ type: "ticket", ...row })),
      ...visits.rows.map((row) => ({ type: "service_visit", ...row })),
      ...interactions.rows.map((row) => ({ type: "support_interaction", ...row })),
    ].sort((a, b) => {
      const aDate = new Date(String(a.created_at ?? a.scheduled_at ?? a.occurred_at)).getTime();
      const bDate = new Date(String(b.created_at ?? b.scheduled_at ?? b.occurred_at)).getTime();
      return bDate - aDate;
    }).slice(0, 12);

    const inserted = await client.query(
      `INSERT INTO support_handoffs (
         customer_id, contact_id, conversation_id, channel,
         plant_id, machine_id, machine_serial_number, machine_model,
         issue_summary, symptoms, error_code, troubleshooting_steps,
         historical_incidents, technical_evidence_refs, historical_evidence_refs,
         escalation_reason, priority, status
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8,
         $9, $10::jsonb, $11, $12::jsonb,
         $13::jsonb, $14::jsonb, $15::jsonb,
         $16, $17, 'awaiting_customer_confirmation'
       )
       RETURNING *`,
      [
        input.customerId,
        contactId,
        input.conversationId,
        input.channel,
        plantId,
        machineId,
        machine?.serial_number ?? null,
        machine?.model ?? null,
        input.draft.issueSummary,
        JSON.stringify(input.draft.symptoms ?? []),
        input.draft.errorCode ?? null,
        JSON.stringify(input.draft.troubleshootingSteps ?? []),
        JSON.stringify(historicalIncidents),
        JSON.stringify(technicalEvidence),
        JSON.stringify(historicalEvidence),
        input.draft.escalationReason,
        input.draft.priority ?? "medium",
      ]
    );

    const handoff = inserted.rows[0];
    await client.query(
      `UPDATE conversations
       SET pending_support_handoff_id = $3, updated_at = NOW()
       WHERE id = $1 AND customer_id = $2`,
      [input.conversationId, input.customerId, handoff.id]
    );

    await client.query("COMMIT");
    return {
      handoff: {
        ...handoff,
        machine: machine
          ? {
              id: machine.id,
              serialNumber: machine.serial_number,
              model: machine.model,
              plantId: machine.plant_id,
              plantName: machine.plant_name,
            }
          : null,
      },
      alreadyPending: false,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function confirmSupportHandoff(
  customerId: string,
  conversationId: string,
  handoffId: string,
  confirmedByContactId?: string | null
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `SELECT * FROM support_handoffs
       WHERE id = $1 AND customer_id = $2 AND conversation_id = $3
       FOR UPDATE`,
      [handoffId, customerId, conversationId]
    );
    const handoff = result.rows[0];
    if (!handoff) throw new Error("Support handoff not found.");
    if (handoff.status === "open" || handoff.status === "assigned" || handoff.status === "in_progress") {
      await client.query("COMMIT");
      return { handoff, alreadyConfirmed: true };
    }
    if (handoff.status !== "awaiting_customer_confirmation") {
      throw new Error("This handoff is no longer awaiting confirmation.");
    }
    if (confirmedByContactId && String(handoff.contact_id ?? "") !== confirmedByContactId) {
      throw new Error("Only the contact associated with this handoff can confirm it.");
    }

    const updated = await client.query(
      `UPDATE support_handoffs
       SET status = 'open',
           customer_confirmed_at = NOW(),
           confirmed_by_contact_id = COALESCE($4, contact_id),
           updated_at = NOW()
       WHERE id = $1 AND customer_id = $2 AND conversation_id = $3
       RETURNING *`,
      [handoffId, customerId, conversationId, confirmedByContactId ?? null]
    );
    await client.query(
      `UPDATE conversations
       SET pending_support_handoff_id = NULL, updated_at = NOW()
       WHERE id = $1 AND customer_id = $2 AND pending_support_handoff_id = $3`,
      [conversationId, customerId, handoffId]
    );
    await client.query(
      `INSERT INTO conversation_escalations
         (customer_id, conversation_id, contact_id, channel, reason, status)
       VALUES ($1, $2, $3, $4, $5, 'open')
       ON CONFLICT (conversation_id) WHERE status = 'open'
       DO UPDATE SET reason = EXCLUDED.reason,
                     channel = EXCLUDED.channel,
                     updated_at = NOW()`,
      [customerId, conversationId, handoff.contact_id, handoff.channel, handoff.escalation_reason]
    );

    await client.query("COMMIT");
    return { handoff: updated.rows[0], alreadyConfirmed: false };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function cancelSupportHandoff(
  customerId: string,
  conversationId: string,
  handoffId: string
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const updated = await client.query(
      `UPDATE support_handoffs
       SET status = 'cancelled', updated_at = NOW()
       WHERE id = $1 AND customer_id = $2 AND conversation_id = $3
         AND status = 'awaiting_customer_confirmation'
       RETURNING *`,
      [handoffId, customerId, conversationId]
    );
    if (!updated.rows[0]) throw new Error("Pending support handoff not found.");
    await client.query(
      `UPDATE conversations
       SET pending_support_handoff_id = NULL, updated_at = NOW()
       WHERE id = $1 AND customer_id = $2 AND pending_support_handoff_id = $3`,
      [conversationId, customerId, handoffId]
    );
    await client.query("COMMIT");
    return updated.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getCustomerSupportHandoffs(customerId: string) {
  const result = await pool.query(
    `SELECT id, contact_id, conversation_id, channel, plant_id, machine_id,
            machine_serial_number, machine_model, issue_summary, symptoms,
            error_code, troubleshooting_steps, historical_incidents,
            technical_evidence_refs, historical_evidence_refs,
            escalation_reason, priority, status, customer_confirmed_at,
            created_at, updated_at
     FROM support_handoffs
     WHERE customer_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [customerId]
  );
  return result.rows;
}

export async function getSupportHandoff(customerId: string, handoffId: string) {
  const result = await pool.query(
    `SELECT * FROM support_handoffs
     WHERE customer_id = $1 AND id = $2
     LIMIT 1`,
    [customerId, handoffId]
  );
  return result.rows[0] ?? null;
}
