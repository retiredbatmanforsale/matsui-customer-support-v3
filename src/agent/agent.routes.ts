import { Router } from "express";
import { askAgent } from "./agent.js";
import {
  prepareServiceTicketRequest,
  confirmServiceTicketRequest,
} from "../database/customer.repository.js";
import {
  createConversation,
  getConversation,
  getConversationHistory,
  saveConversationMessage,
  clearPendingTicketRequest,
  getCustomerConversations,
} from "../database/conversation.repository.js";

import {
  cancelServiceTicketRequest,
} from "../database/customer.repository.js";

const router = Router();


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
      hasPendingTicketRequest: Boolean(
        conversation.pending_ticket_request_id
      ),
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

    if (!message || typeof message !== "string") {
      return res.status(400).json({
        error: "Message is required",
      });
    }

    // Create a conversation or validate the supplied conversation.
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
      activeConversationId = await createConversation(customerId);
    }

    const conversation = await getConversation(
      activeConversationId,
      customerId
    );

    // Handle explicit ticket confirmation in the backend.
    if (conversation.pending_ticket_request_id) {
      const normalized = message.trim().toLowerCase();

      const isConfirmation =
        /^(yes|yes please|confirm|confirmed|proceed|go ahead|submit|submit it|raise it)[.! ]*$/.test(normalized);

      const isRejection =
        /^(no|no thanks|cancel|cancel it|don't submit|do not submit|stop|no[, ]+cancel( it)?)[.! ]*$/.test(normalized);

      if (isConfirmation) {
        const result = await confirmServiceTicketRequest(
          customerId,
          conversation.pending_ticket_request_id
        );

        await clearPendingTicketRequest(activeConversationId, customerId);

        const answer = result.alreadyConfirmed
          ? `This request was already confirmed. Ticket ID: ${result.ticket.id}`
          : `Your service ticket has been created successfully. Ticket ID: ${result.ticket.id}. Status: ${result.ticket.status}.`;

        await saveConversationMessage(
          activeConversationId,
          customerId,
          "user",
          message
        );

        await saveConversationMessage(
          activeConversationId,
          customerId,
          "assistant",
          answer
        );

        return res.json({
          conversationId: activeConversationId,
          answer,
          ticket: result.ticket,
        });
      }

      if (isRejection) {
        const result = await cancelServiceTicketRequest(
          customerId,
          conversation.pending_ticket_request_id
        );

        await clearPendingTicketRequest(activeConversationId, customerId);

        const answer = "The service request has been cancelled. No ticket was created.";

        await saveConversationMessage(
          activeConversationId,
          customerId,
          "user",
          message
        );

        await saveConversationMessage(
          activeConversationId,
          customerId,
          "assistant",
          answer
        );

        return res.json({
          conversationId: activeConversationId,
          answer,
          request: result,
        });
      }
    }

    // Load previous messages before saving the current message.
    const history = await getConversationHistory(
      activeConversationId,
      customerId
    );

    const answer = await askAgent(
      message,
      customerId,
      activeConversationId,
      history
    );

    await saveConversationMessage(
          activeConversationId,
          customerId,
          "user",
          message
        );

        await saveConversationMessage(
          activeConversationId,
          customerId,
          "assistant",
          answer
        );

    return res.json({
      conversationId: activeConversationId,
      answer,
    });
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