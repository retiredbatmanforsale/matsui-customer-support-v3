import { Router } from "express";
import {
  prepareServiceTicketRequest,
  confirmServiceTicketRequest,
} from "../database/customer.repository.js";
import {
  createConversation,
  getConversation,
  getConversationHistory,
  getCustomerConversations,
} from "../database/conversation.repository.js";
import { processIncomingMessage } from "./message.service.js";
import {
  getSupportHandoffForCustomer,
  listSupportHandoffsForCustomer,
} from "./support-handoff.service.js";

const router = Router();

// Customer-scoped handoff reads. The support-staff queue/dashboard is a
// separate follow-on and is intentionally not part of this phase slice.
router.get("/support-handoffs", async (_req, res) => {
  try {
    const customerId = res.locals.customerId as string;
    const handoffs = await listSupportHandoffsForCustomer(customerId);
    return res.status(200).json({ handoffs });
  } catch (error) {
    console.error("List support handoffs error:", error);
    return res.status(500).json({ error: "Unable to retrieve support handoffs." });
  }
});

router.get("/support-handoffs/:handoffId", async (req, res) => {
  try {
    const customerId = res.locals.customerId as string;
    const handoff = await getSupportHandoffForCustomer(customerId, req.params.handoffId);
    if (!handoff) return res.status(404).json({ error: "Support handoff not found." });
    return res.status(200).json({ handoff });
  } catch (error) {
    console.error("Get support handoff error:", error);
    return res.status(500).json({ error: "Unable to retrieve support handoff." });
  }
});

router.get("/conversations/:conversationId", async (req, res) => {
  try {
    const customerId = res.locals.customerId as string;
    const { conversationId } = req.params;

    const conversation = await getConversation(
      conversationId,
      customerId
    );

    if (!conversation) {
      return res.status(404).json({
        error: "Conversation not found.",
      });
    }

    const messages = await getConversationHistory(
      conversationId,
      customerId
    );

    return res.status(200).json({
      conversationId: conversation.id,
      channel: conversation.channel,
      hasPendingTicketRequest: Boolean(
        conversation.pending_ticket_request_id
      ),
      pendingSupportHandoffId: conversation.pending_support_handoff_id ?? null,
      escalation: conversation.escalation_id
        ? {
            id: conversation.escalation_id,
            status: conversation.escalation_status,
          }
        : null,
      messages,
    });
  } catch (error) {
    console.error("Get conversation error:", error);

    return res.status(500).json({
      error: "Unable to retrieve conversation.",
    });
  }
});

router.get("/conversations", async (req, res) => {
  try {
    const customerId = res.locals.customerId as string;

    const conversations = await getCustomerConversations(customerId);

    return res.status(200).json({ conversations });
  } catch (error) {
    console.error("List conversations error:", error);

    return res.status(500).json({
      error: "Unable to retrieve conversations.",
    });
  }
});

router.post("/ticket-requests", async (req, res) => {
  try {
    const customerId = res.locals.customerId as string;
    const {
      machineSerialNumber,
      title,
      description,
      priority,
      errorCode,
    } = req.body;

    if (
      !machineSerialNumber ||
      !title ||
      !description ||
      !["low", "medium", "high"].includes(priority)
    ) {
      return res.status(400).json({
        error: "Valid machineSerialNumber, title, description and priority are required.",
      });
    }

    const result = await prepareServiceTicketRequest(
      customerId,
      machineSerialNumber,
      title,
      description,
      priority,
      errorCode
    );

    return res.status(201).json({
      message: "Review this ticket request and confirm before submission.",
      ...result,
    });
  } catch (error) {
    console.error("Prepare ticket error:", error);
    return res.status(400).json({
      error: error instanceof Error ? error.message : "Unable to prepare ticket.",
    });
  }
});

router.post("/ticket-requests/:requestId/confirm", async (req, res) => {
  try {
    const customerId = res.locals.customerId as string;

    const result = await confirmServiceTicketRequest(
      customerId,
      req.params.requestId
    );

    return res.status(200).json({
      message: result.alreadyConfirmed
        ? "This request was already confirmed."
        : "Service ticket created successfully.",
      ...result,
    });
  } catch (error) {
    console.error("Confirm ticket error:", error);
    return res.status(400).json({
      error: error instanceof Error ? error.message : "Unable to confirm ticket.",
    });
  }
});



router.post("/chat", async (req, res) => {
  try {
    const { message, conversationId } = req.body;
    const customerId = res.locals.customerId as string;

    if (!message || typeof message !== "string" || !message.trim()) {
      return res.status(400).json({
        error: "Message is required",
      });
    }

    let activeConversationId: string;

    if (conversationId) {
      const conversation = await getConversation(
        conversationId,
        customerId
      );

      if (!conversation) {
        return res.status(404).json({
          error: "Conversation not found.",
        });
      }

      activeConversationId = conversation.id;
    } else {
      activeConversationId = await createConversation(customerId, "web");
    }

    const result = await processIncomingMessage({
      customerId,
      message,
      conversationId: activeConversationId,
      channel: "web",
    });

    return res.json(result);
  } catch (error) {
    console.error("Agent error:", error);

    return res.status(500).json({
      error: "Agent request failed",
    });
  }
});

router.post("/conversations", async (req, res) => {
  try {
    const customerId = res.locals.customerId as string;

    const conversationId = await createConversation(customerId);

    return res.status(201).json({
      conversationId,
    });
  } catch (error) {
    console.error("Create conversation error:", error);

    return res.status(500).json({
      error: "Unable to create conversation.",
    });
  }
});


export default router;