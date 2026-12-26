
import { beforeEach, describe, expect, it, vi } from "vitest";

const { queryMock } = vi.hoisted(() => ({
  queryMock: vi.fn(),
}));

vi.mock("../src/database/db.js", () => ({
  pool: {
    query: queryMock,
  },
}));

import {
  claimMockWhatsAppEvent,
  findAuthorizedWhatsAppContact,
} from "../src/database/whatsapp.repository.js";

describe("WhatsApp persistence helpers", () => {
  beforeEach(() => {
    queryMock.mockReset();
  });

  it("claims a new inbound webhook message once", async () => {
    queryMock.mockResolvedValueOnce({
      rows: [{ message_id: "wamid.001" }],
    });

    const result = await claimMockWhatsAppEvent(
      "wamid.001",
      "91911110001"
    );

    expect(result).toEqual({ claimed: true });
    expect(queryMock).toHaveBeenCalledOnce();
    expect(queryMock.mock.calls[0][0]).toContain("ON CONFLICT (sender_phone, message_id)");
  });

  it("returns the stored result when a webhook message is delivered twice", async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [] }) // insert: already exists
      .mockResolvedValueOnce({
        rows: [{
          status: "processed",
          response: { status: "processed", conversationId: "conversation-1" },
        }],
      });

    const result = await claimMockWhatsAppEvent(
      "wamid.001",
      "91911110001"
    );

    expect(result).toEqual({
      claimed: false,
      existing: {
        status: "processed",
        response: {
          status: "processed",
          conversationId: "conversation-1",
        },
      },
    });
  });

  it("does not replay a failed event on duplicate delivery", async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{
          status: "failed",
          response: { status: "failed", error: "temporary failure" },
        }],
      });

    const result = await claimMockWhatsAppEvent(
      "wamid.002",
      "91911110001"
    );

    expect(result).toEqual({
      claimed: false,
      existing: {
        status: "failed",
        response: { status: "failed", error: "temporary failure" },
      },
    });
  });

  it("returns only one active, authorized contact for a phone number", async () => {
    queryMock.mockResolvedValueOnce({
      rows: [{
        customer_id: "customer-1",
        contact_id: "contact-1",
        contact_name: "Maintenance Manager",
        phone: "+91-91111-0001",
        can_raise_tickets: true,
      }],
    });

    const result = await findAuthorizedWhatsAppContact("91911110001");

    expect(result).toEqual({
      customerId: "customer-1",
      contactId: "contact-1",
      contactName: "Maintenance Manager",
      phone: "+91-91111-0001",
      canRaiseTickets: true,
    });
    expect(queryMock.mock.calls[0][0]).toContain("c.is_authorized = TRUE");
  });

  it("fails closed when a phone number maps to multiple authorized contacts", async () => {
    queryMock.mockResolvedValueOnce({
      rows: [
        { customer_id: "customer-1", contact_id: "contact-1" },
        { customer_id: "customer-2", contact_id: "contact-2" },
      ],
    });

    const result = await findAuthorizedWhatsAppContact("91911110001");
    expect(result).toBeNull();
  });
});
