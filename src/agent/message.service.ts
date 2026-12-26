
import { askAgent } from "./agent.js";
import {
  cancelServiceTicketRequest,
  confirmServiceTicketRequest,
} from "../database/customer.repository.js";
import {
  clearPendingTicketRequest,
  getConversation,
  getConversationHistory,
  saveConversationMessage,
} from "../database/conversation.repository.js";
import {
  cancelSupportHandoffForCustomer,
  confirmSupportHandoffForCustomer,
} from "./support-handoff.service.js";
import type { ChannelName } from "../channels/channel.types.js";

export interface ProcessIncomingMessageInput {
  customerId: string;
  message: string;
  conversationId: string;
  channel: ChannelName;
  contactId?: string | null;
  contactCanRaiseTickets?: boolean;
}

export interface ProcessIncomingMessageResult {
  conversationId: string;
  answer: string;
  ticket?: unknown;
  request?: unknown;
  supportHandoff?: {
    id: string;
    status: string;
  };
}

function isConfirmation(message: string): boolean {
  return /^(yes|yes please|confirm|confirmed|proceed|go ahead|submit|submit it|raise it)[.! ]*$/i
    .test(message.trim());
}

function isRejection(message: string): boolean {
  return /^(no|no thanks|cancel|cancel it|don't submit|do not submit|stop|no[, ]+cancel( it)?)[.! ]*$/i
    .test(message.trim());
}

export function isExplicitEscalationRequest(message: string): boolean {
  return /\b(human|real person|live agent|support representative|customer support agent|speak to (someone|a person|support)|talk to (someone|a person|support)|call me|escalate|human support)\b/i
    .test(message);
}

async function persistExchange(
  input: ProcessIncomingMessageInput,
  answer: string
) {
  await saveConversationMessage(
    input.conversationId,
    input.customerId,
    "user",
    input.message,
    input.channel
  );

  await saveConversationMessage(
    input.conversationId,
    input.customerId,
    "assistant",
    answer,
    input.channel
  );
}

export async function processIncomingMessage(
  input: ProcessIncomingMessageInput
): Promise<ProcessIncomingMessageResult> {
  const message = input.message.trim();

  if (!message) {
    throw new Error("Message is required.");
  }

  if (message.length > 20_000) {
    throw new Error("Message is too long.");
  }

  const conversation = await getConversation(
    input.conversationId,
    input.customerId
  );

  if (!conversation) {
    throw new Error("Conversation not found.");
  }

  if (conversation.pending_support_handoff_id) {
    const confirmsHandoff = isConfirmation(message);
    const rejectsHandoff = isRejection(message);

    if (input.channel === "whatsapp" && input.contactId !== conversation.contact_id) {
      const answer = "Only the verified contact associated with this WhatsApp conversation can confirm or cancel its support handoff.";
      await persistExchange(input, answer);
      return { conversationId: input.conversationId, answer };
    }

    if (confirmsHandoff) {
      const result = await confirmSupportHandoffForCustomer(
        input.customerId,
        input.conversationId,
        conversation.pending_support_handoff_id,
        input.contactId ?? conversation.contact_id ?? null
      );
      const answer = result.alreadyConfirmed
        ? `This support handoff is already confirmed. Reference: ${result.handoff.id}.`
        : `Your support handoff has been confirmed and recorded as an open handoff. Reference: ${result.handoff.id}. No service ticket or service visit was created, and no live support employee has been notified in this demo.`;
      await persistExchange(input, answer);
      return {
        conversationId: input.conversationId,
        answer,
        supportHandoff: { id: result.handoff.id, status: result.handoff.status },
      };
    }

    if (rejectsHandoff) {
      const cancelled = await cancelSupportHandoffForCustomer(
        input.customerId,
        input.conversationId,
        conversation.pending_support_handoff_id
      );
      const answer = `The support handoff draft has been cancelled. Reference: ${cancelled.id}. No ticket was created.`;
      await persistExchange(input, answer);
      return {
        conversationId: input.conversationId,
        answer,
        supportHandoff: { id: cancelled.id, status: cancelled.status },
      };
    }

    const answer = "A support handoff summary is waiting for your decision. Reply CONFIRM to send it to the Matsui support queue, or CANCEL to discard it.";
    await persistExchange(input, answer);
    return { conversationId: input.conversationId, answer };
  }

  if (conversation.pending_ticket_request_id) {
    const confirmsRequest = isConfirmation(message);
    const rejectsRequest = isRejection(message);

    if (
      (confirmsRequest || rejectsRequest) &&
      input.channel === "whatsapp" &&
      input.contactCanRaiseTickets !== true
    ) {
      const answer =
        "This WhatsApp contact is not authorized to change service-ticket requests. Please ask an authorized maintenance contact.";
      await persistExchange(input, answer);
      return { conversationId: input.conversationId, answer };
    }

    if (confirmsRequest) {
      const result = await confirmServiceTicketRequest(
        input.customerId,
        conversation.pending_ticket_request_id
      );

      await clearPendingTicketRequest(
        input.conversationId,
        input.customerId
      );

      const answer = result.alreadyConfirmed
        ? `This request was already confirmed. Ticket ID: ${result.ticket.id}`
        : `Your service ticket has been created successfully. Ticket ID: ${result.ticket.id}. Status: ${result.ticket.status}.`;

      await persistExchange(input, answer);
      return {
        conversationId: input.conversationId,
        answer,
        ticket: result.ticket,
      };
    }

    if (rejectsRequest) {
      const result = await cancelServiceTicketRequest(
        input.customerId,
        conversation.pending_ticket_request_id
      );

      await clearPendingTicketRequest(
        input.conversationId,
        input.customerId
      );

      const answer =
        "The service request has been cancelled. No ticket was created.";

      await persistExchange(input, answer);
      return {
        conversationId: input.conversationId,
        answer,
        request: result,
      };
    }
  }


  const history = await getConversationHistory(
    input.conversationId,
    input.customerId
  );

  const answer = await askAgent(
    message,
    input.customerId,
    input.conversationId,
    history,
    {
      canRaiseTickets:
        input.channel === "whatsapp"
          ? input.contactCanRaiseTickets === true
          : true,
      contactId: input.contactId ?? conversation.contact_id ?? null,
      channel: input.channel,
    }
  );

  await persistExchange(input, answer);

  return {
    conversationId: input.conversationId,
    answer,
  };
}
