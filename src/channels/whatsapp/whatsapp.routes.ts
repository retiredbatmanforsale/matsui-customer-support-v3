
import { Router } from "express";
import { timingSafeEqual } from "node:crypto";
import { processIncomingMessage } from "../../agent/message.service.js";
import type { InboundTextMessage } from "../channel.types.js";
import {
  claimMockWhatsAppEvent,
  findAuthorizedWhatsAppContact,
  finishMockWhatsAppEvent,
} from "../../database/whatsapp.repository.js";
import {
  getOrCreateWhatsAppConversation,
} from "../../database/conversation.repository.js";
import { MockWhatsAppAdapter, isCustomerServiceWindowOpen, normalizeWhatsAppPhone } from "./mock-whatsapp.adapter.js";

const router = Router();
const adapter = new MockWhatsAppAdapter();
const MAX_INBOUND_TEXT_LENGTH = 4096;

function tokenMatches(provided: string, expected: string): boolean {
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);

  if (providedBuffer.length !== expectedBuffer.length) return false;
  return timingSafeEqual(providedBuffer, expectedBuffer);
}

function responseForDuplicate(
  messageId: string,
  status: string,
  response: Record<string, unknown> | null
) {
  return {
    ...(response ?? {
      messageId,
      status,
      message: status === "processing"
        ? "This inbound message is already being processed."
        : "This inbound message was already handled.",
    }),
    duplicate: true,
  };
}

/**
 * Local-only mock of the Meta WhatsApp Cloud API webhook.
 *
 * Configure WHATSAPP_MOCK_ENABLED=true and WHATSAPP_MOCK_TOKEN before use.
 * The endpoint never calls Meta or sends a real WhatsApp message.
 */
router.post("/webhook", async (req, res) => {
  if (process.env.WHATSAPP_MOCK_ENABLED !== "true") {
    return res.status(404).json({ error: "Mock WhatsApp adapter is disabled." });
  }

  const expectedToken = process.env.WHATSAPP_MOCK_TOKEN;
  if (!expectedToken) {
    return res.status(503).json({
      error: "WHATSAPP_MOCK_TOKEN is not configured.",
    });
  }

  const providedToken = req.header("x-mock-whatsapp-token") ?? "";
  if (!tokenMatches(providedToken, expectedToken)) {
    return res.status(401).json({ error: "Invalid mock webhook token." });
  }

  let inboundMessages: InboundTextMessage[];
  try {
    inboundMessages = adapter.parseInbound(req.body);
  } catch (error) {
    return res.status(400).json({
      error: error instanceof Error
        ? error.message
        : "Invalid WhatsApp webhook payload.",
    });
  }

  // WhatsApp also sends status-only webhook notifications. They are not
  // customer messages and are intentionally ignored by this mock.
  if (inboundMessages.length === 0) {
    return res.status(200).json({
      success: true,
      accepted: 0,
      results: [],
      message: "No inbound text messages found; status-only event ignored.",
    });
  }

  const results: Record<string, unknown>[] = [];

  for (const inbound of inboundMessages) {
    let normalizedPhone = normalizeWhatsAppPhone(
      inbound.from,
      process.env.WHATSAPP_DEFAULT_COUNTRY_CODE || "91"
    );

    const eventPhone = normalizedPhone ?? inbound.from;
    let claim: Awaited<ReturnType<typeof claimMockWhatsAppEvent>>;
    try {
      claim = await claimMockWhatsAppEvent(
        inbound.id,
        eventPhone
      );
    } catch (error) {
      console.error("WhatsApp event claim failed:", error);
      results.push({
        messageId: inbound.id,
        status: "failed",
        error: "Unable to register inbound message.",
      });
      continue;
    }

    if (!claim.claimed) {
      results.push(
        responseForDuplicate(
          inbound.id,
          claim.existing.status,
          claim.existing.response
        )
      );
      continue;
    }

    try {
      if (!normalizedPhone) {
        const response = {
          messageId: inbound.id,
          status: "rejected",
          reason: "invalid_sender_phone",
          message: "The sender phone number is invalid.",
        };
        await finishMockWhatsAppEvent(inbound.id, eventPhone, "rejected", response);
        results.push(response);
        continue;
      }

      if (inbound.type !== "text" || inbound.text === null) {
        const response = {
          messageId: inbound.id,
          status: "rejected",
          reason: "unsupported_message_type",
          message: "This mock adapter currently accepts text messages only.",
        };
        await finishMockWhatsAppEvent(inbound.id, eventPhone, "rejected", response);
        results.push(response);
        continue;
      }

      if (!inbound.text.trim()) {
        const response = {
          messageId: inbound.id,
          status: "rejected",
          reason: "empty_message",
          message: "The inbound message is empty.",
        };
        await finishMockWhatsAppEvent(inbound.id, eventPhone, "rejected", response);
        results.push(response);
        continue;
      }

      if (Array.from(inbound.text).length > MAX_INBOUND_TEXT_LENGTH) {
        const response = {
          messageId: inbound.id,
          status: "rejected",
          reason: "message_too_long",
          message: `Inbound WhatsApp text must not exceed ${MAX_INBOUND_TEXT_LENGTH} characters.`,
        };
        await finishMockWhatsAppEvent(inbound.id, eventPhone, "rejected", response);
        results.push(response);
        continue;
      }

      const now = new Date();
      if (
        inbound.timestamp.getTime() > now.getTime() + 5 * 60 * 1000 ||
        !isCustomerServiceWindowOpen(inbound.timestamp, now)
      ) {
        const response = {
          messageId: inbound.id,
          status: "window_closed",
          reason: "customer_service_window_closed",
          message:
            "The 24-hour customer service window is closed for this inbound event. A pre-approved template would be required for a business-initiated message.",
        };
        await finishMockWhatsAppEvent(inbound.id, eventPhone, "rejected", response);
        results.push(response);
        continue;
      }

      const contact = await findAuthorizedWhatsAppContact(normalizedPhone);
      if (!contact) {
        // Do not reveal whether the number exists, is unauthorized, or maps
        // ambiguously to multiple records.
        const response = {
          messageId: inbound.id,
          status: "rejected",
          reason: "sender_not_verified",
          message:
            "This phone number is not mapped to one active, authorized Matsui contact.",
        };
        await finishMockWhatsAppEvent(inbound.id, eventPhone, "rejected", response);
        results.push(response);
        continue;
      }

      const conversationId = await getOrCreateWhatsAppConversation(
        contact.customerId,
        contact.contactId,
        inbound.timestamp
      );

      const agentResult = await processIncomingMessage({
        customerId: contact.customerId,
        contactId: contact.contactId,
        contactCanRaiseTickets: contact.canRaiseTickets,
        conversationId,
        channel: "whatsapp",
        message: inbound.text,
      });

      const replies = adapter.sendText(
        normalizedPhone,
        agentResult.answer,
        inbound.timestamp
      );

      const response: Record<string, unknown> = {
        messageId: inbound.id,
        status: "processed",
        conversationId: agentResult.conversationId,
        contactName: contact.contactName,
        replies,
        ...(agentResult.supportHandoff
          ? { supportHandoff: agentResult.supportHandoff }
          : {}),
      };

      await finishMockWhatsAppEvent(inbound.id, eventPhone, "processed", response);
      results.push(response);
    } catch (error) {
      console.error("Mock WhatsApp message processing failed:", error);
      const response = {
        messageId: inbound.id,
        status: "failed",
        error: "Unable to process the inbound WhatsApp message.",
      };
      try {
        await finishMockWhatsAppEvent(inbound.id, eventPhone, "failed", response);
      } catch (persistError) {
        console.error("Failed to persist WhatsApp event failure:", persistError);
      }
      results.push(response);
    }
  }

  return res.status(200).json({
    success: true,
    accepted: results.filter(
      (result) => result.status === "processed" && result.duplicate !== true
    ).length,
    results,
  });
});

export default router;
