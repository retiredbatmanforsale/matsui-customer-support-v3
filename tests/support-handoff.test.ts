import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createSupportHandoffDraft: vi.fn(),
  confirmSupportHandoff: vi.fn(),
  cancelSupportHandoff: vi.fn(),
  getCustomerSupportHandoffs: vi.fn(),
  getSupportHandoff: vi.fn(),
}));

vi.mock("../src/database/support-handoff.repository.js", () => mocks);

import {
  normalizeSupportHandoffDraft,
  prepareSupportHandoffDraft,
} from "../src/agent/support-handoff.service.js";

const validDraft = {
  issueSummary: "DRY-220 temperature error persists after restart.",
  escalationReason: "Customer requested a human technical review.",
  priority: "high",
};

describe("structured support handoff preparation", () => {
  beforeEach(() => vi.clearAllMocks());

  it("normalizes a structured draft and keeps only supported fields", () => {
    const result = normalizeSupportHandoffDraft({
      ...validDraft,
      machineSerialNumber: " GFC-DRY-101 ",
      symptoms: [" Temperature error ", "", 42],
      errorCode: " E-17 ",
      troubleshootingSteps: ["Filter cleaned", "Machine restarted"],
      technicalEvidenceRefs: [
        { documentName: "dry-220.pdf", sectionTitle: "Troubleshooting" },
        { documentName: "dry-220.pdf", sectionTitle: "Troubleshooting" },
      ],
      unsupportedField: "ignored",
    });

    expect(result).toEqual({
      machineSerialNumber: "GFC-DRY-101",
      issueSummary: validDraft.issueSummary,
      symptoms: ["Temperature error"],
      errorCode: "E-17",
      troubleshootingSteps: ["Filter cleaned", "Machine restarted"],
      escalationReason: validDraft.escalationReason,
      priority: "high",
      technicalEvidenceRefs: [{ documentName: "dry-220.pdf", sectionTitle: "Troubleshooting" }],
      historicalEvidenceRefs: [],
    });
  });

  it("defaults an invalid priority to medium", () => {
    expect(normalizeSupportHandoffDraft({ ...validDraft, priority: "urgent" }).priority).toBe("medium");
  });

  it("rejects a draft without an issue summary", () => {
    expect(() => normalizeSupportHandoffDraft({ ...validDraft, issueSummary: " " }))
      .toThrow(/issue summary/i);
  });

  it("rejects a draft without an escalation reason", () => {
    expect(() => normalizeSupportHandoffDraft({ ...validDraft, escalationReason: " " }))
      .toThrow(/escalation reason/i);
  });

  it("passes tenant, conversation, contact and channel context to the repository", async () => {
    mocks.createSupportHandoffDraft.mockResolvedValue({ handoff: { id: "handoff-1" }, alreadyPending: false });
    const context = {
      customerId: "customer-1",
      conversationId: "conversation-1",
      contactId: "contact-1",
      channel: "whatsapp" as const,
    };

    const result = await prepareSupportHandoffDraft(context, validDraft);
    expect(result).toEqual({ handoff: { id: "handoff-1" }, alreadyPending: false });
    expect(mocks.createSupportHandoffDraft).toHaveBeenCalledWith({
      ...context,
      draft: {
        machineSerialNumber: undefined,
        issueSummary: validDraft.issueSummary,
        symptoms: [],
        errorCode: null,
        troubleshootingSteps: [],
        escalationReason: validDraft.escalationReason,
        priority: "high",
        technicalEvidenceRefs: [],
        historicalEvidenceRefs: [],
      },
    });
  });
});
