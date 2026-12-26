
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  askAgent: vi.fn(),
  cancelServiceTicketRequest: vi.fn(),
  confirmServiceTicketRequest: vi.fn(),
  clearPendingTicketRequest: vi.fn(),
  getConversation: vi.fn(),
  getConversationHistory: vi.fn(),
  saveConversationMessage: vi.fn(),
  prepareSupportHandoffDraft: vi.fn(),
  confirmSupportHandoffForCustomer: vi.fn(),
  cancelSupportHandoffForCustomer: vi.fn(),
}));

vi.mock("../src/agent/agent.js", () => ({
  askAgent: mocks.askAgent,
}));

vi.mock("../src/database/customer.repository.js", () => ({
  cancelServiceTicketRequest: mocks.cancelServiceTicketRequest,
  confirmServiceTicketRequest: mocks.confirmServiceTicketRequest,
}));

vi.mock("../src/database/conversation.repository.js", () => ({
  clearPendingTicketRequest: mocks.clearPendingTicketRequest,
  getConversation: mocks.getConversation,
  getConversationHistory: mocks.getConversationHistory,
  saveConversationMessage: mocks.saveConversationMessage,
}));

vi.mock("../src/agent/support-handoff.service.js", () => ({
  prepareSupportHandoffDraft: mocks.prepareSupportHandoffDraft,
  confirmSupportHandoffForCustomer: mocks.confirmSupportHandoffForCustomer,
  cancelSupportHandoffForCustomer: mocks.cancelSupportHandoffForCustomer,
}));

import { processIncomingMessage } from "../src/agent/message.service.js";

const baseInput = {
  customerId: "customer-1",
  conversationId: "conversation-1",
  channel: "whatsapp" as const,
  contactId: "contact-1",
  message: "What is the status of my machine?",
};

describe("shared incoming-message service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getConversation.mockResolvedValue({
      id: baseInput.conversationId,
      customer_id: baseInput.customerId,
      pending_ticket_request_id: null,
      pending_support_handoff_id: null,
      contact_id: baseInput.contactId,
    });
    mocks.getConversationHistory.mockResolvedValue([]);
    mocks.askAgent.mockResolvedValue("The machine is active.");
    mocks.saveConversationMessage.mockResolvedValue(undefined);
  });

  it("uses the same agent flow and persists WhatsApp messages with their channel", async () => {
    const result = await processIncomingMessage({
      ...baseInput,
      contactCanRaiseTickets: false,
    });

    expect(result.answer).toBe("The machine is active.");
    expect(mocks.askAgent).toHaveBeenCalledWith(
      baseInput.message,
      baseInput.customerId,
      baseInput.conversationId,
      [],
      {
        canRaiseTickets: false,
        contactId: baseInput.contactId,
        channel: "whatsapp",
      }
    );
    expect(mocks.saveConversationMessage).toHaveBeenCalledTimes(2);
    expect(mocks.saveConversationMessage).toHaveBeenNthCalledWith(
      1,
      baseInput.conversationId,
      baseInput.customerId,
      "user",
      baseInput.message,
      "whatsapp"
    );
    expect(mocks.saveConversationMessage).toHaveBeenNthCalledWith(
      2,
      baseInput.conversationId,
      baseInput.customerId,
      "assistant",
      "The machine is active.",
      "whatsapp"
    );
  });

  it("routes an explicit human-support request through the shared agent", async () => {
    const result = await processIncomingMessage({
      ...baseInput,
      message: "Please connect me to a human support representative.",
      contactCanRaiseTickets: false,
    });

    expect(result.answer).toBe("The machine is active.");
    expect(mocks.askAgent).toHaveBeenCalledWith(
      "Please connect me to a human support representative.",
      baseInput.customerId,
      baseInput.conversationId,
      [],
      {
        canRaiseTickets: false,
        contactId: baseInput.contactId,
        channel: "whatsapp",
      }
    );
    expect(mocks.saveConversationMessage).toHaveBeenCalledTimes(2);
  });

  it("confirms a pending support handoff from the same WhatsApp contact", async () => {
    mocks.getConversation.mockResolvedValue({
      id: baseInput.conversationId,
      customer_id: baseInput.customerId,
      pending_ticket_request_id: null,
      pending_support_handoff_id: "handoff-1",
      contact_id: baseInput.contactId,
    });
    mocks.confirmSupportHandoffForCustomer.mockResolvedValue({
      handoff: { id: "handoff-1", status: "open" },
      alreadyConfirmed: false,
    });

    const result = await processIncomingMessage({ ...baseInput, message: "confirm" });
    expect(mocks.confirmSupportHandoffForCustomer).toHaveBeenCalledWith(
      baseInput.customerId,
      baseInput.conversationId,
      "handoff-1",
      baseInput.contactId
    );
    expect(result.supportHandoff).toEqual({ id: "handoff-1", status: "open" });
    expect(result.answer).toMatch(/no service ticket/i);
    expect(mocks.askAgent).not.toHaveBeenCalled();
  });

  it("cancels a pending support handoff when the customer says no", async () => {
    mocks.getConversation.mockResolvedValue({
      id: baseInput.conversationId,
      customer_id: baseInput.customerId,
      pending_ticket_request_id: null,
      pending_support_handoff_id: "handoff-2",
      contact_id: baseInput.contactId,
    });
    mocks.cancelSupportHandoffForCustomer.mockResolvedValue({ id: "handoff-2", status: "cancelled" });

    const result = await processIncomingMessage({ ...baseInput, message: "cancel" });
    expect(mocks.cancelSupportHandoffForCustomer).toHaveBeenCalledWith(
      baseInput.customerId,
      baseInput.conversationId,
      "handoff-2"
    );
    expect(result.supportHandoff).toEqual({ id: "handoff-2", status: "cancelled" });
    expect(mocks.askAgent).not.toHaveBeenCalled();
  });

  it("fails closed when a different WhatsApp contact tries to confirm a handoff", async () => {
    mocks.getConversation.mockResolvedValue({
      id: baseInput.conversationId,
      customer_id: baseInput.customerId,
      pending_ticket_request_id: null,
      pending_support_handoff_id: "handoff-3",
      contact_id: "contact-owner",
    });

    const result = await processIncomingMessage({ ...baseInput, message: "yes" });
    expect(result.answer).toMatch(/verified contact/i);
    expect(mocks.confirmSupportHandoffForCustomer).not.toHaveBeenCalled();
  });

  it("does not allow a WhatsApp contact without ticket permission to confirm a ticket", async () => {
    mocks.getConversation.mockResolvedValue({
      id: baseInput.conversationId,
      customer_id: baseInput.customerId,
      pending_ticket_request_id: "request-1",
      contact_id: baseInput.contactId,
    });

    const result = await processIncomingMessage({
      ...baseInput,
      message: "confirm",
      contactCanRaiseTickets: false,
    });

    expect(result.answer).toMatch(/not authorized/i);
    expect(mocks.confirmServiceTicketRequest).not.toHaveBeenCalled();
    expect(mocks.clearPendingTicketRequest).not.toHaveBeenCalled();
    expect(mocks.askAgent).not.toHaveBeenCalled();
  });

  it("allows an authorized WhatsApp contact to confirm a pending ticket", async () => {
    mocks.getConversation.mockResolvedValue({
      id: baseInput.conversationId,
      customer_id: baseInput.customerId,
      pending_ticket_request_id: "request-1",
      contact_id: baseInput.contactId,
    });
    mocks.confirmServiceTicketRequest.mockResolvedValue({
      alreadyConfirmed: false,
      ticket: { id: "ticket-1", status: "open" },
    });

    const result = await processIncomingMessage({
      ...baseInput,
      message: "yes",
      contactCanRaiseTickets: true,
    });

    expect(mocks.confirmServiceTicketRequest).toHaveBeenCalledWith(
      baseInput.customerId,
      "request-1"
    );
    expect(mocks.clearPendingTicketRequest).toHaveBeenCalledWith(
      baseInput.conversationId,
      baseInput.customerId
    );
    expect(result.answer).toContain("ticket-1");
  });
});
