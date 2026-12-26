import {
  cancelSupportHandoff,
  confirmSupportHandoff,
  createSupportHandoffDraft,
  getCustomerSupportHandoffs,
  getSupportHandoff,
} from "../database/support-handoff.repository.js";
import type { ChannelName } from "../channels/channel.types.js";

export type SupportHandoffPriority = "low" | "medium" | "high" | "critical";

export interface SupportEvidenceRefInput {
  documentName: string;
  sectionTitle: string;
}

export interface SupportHandoffDraftInput {
  machineSerialNumber?: string;
  issueSummary: string;
  symptoms?: string[];
  errorCode?: string | null;
  troubleshootingSteps?: string[];
  escalationReason: string;
  priority?: SupportHandoffPriority;
  technicalEvidenceRefs?: SupportEvidenceRefInput[];
  historicalEvidenceRefs?: SupportEvidenceRefInput[];
}

export interface PrepareSupportHandoffContext {
  customerId: string;
  conversationId: string;
  contactId?: string | null;
  channel: ChannelName;
}

function cleanText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value.replace(/\u0000/g, "").trim();
  return cleaned ? cleaned.slice(0, maxLength) : undefined;
}

function cleanStringList(value: unknown, maxItems = 12): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.replace(/\u0000/g, "").trim().slice(0, 700))
    .filter(Boolean)
    .slice(0, maxItems);
}

function cleanEvidenceRefs(value: unknown): SupportEvidenceRefInput[] {
  if (!Array.isArray(value)) return [];
  const unique = new Map<string, SupportEvidenceRefInput>();
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const documentName = cleanText(record.documentName, 300);
    const sectionTitle = cleanText(record.sectionTitle, 300);
    if (!documentName || !sectionTitle) continue;
    unique.set(`${documentName}\u0000${sectionTitle}`, {
      documentName,
      sectionTitle,
    });
    if (unique.size >= 12) break;
  }
  return [...unique.values()];
}

export function normalizeSupportHandoffDraft(
  raw: unknown
): SupportHandoffDraftInput {
  if (!raw || typeof raw !== "object") {
    throw new Error("A structured handoff draft is required.");
  }
  const value = raw as Record<string, unknown>;
  const issueSummary = cleanText(value.issueSummary, 3000);
  const escalationReason = cleanText(value.escalationReason, 1000);
  if (!issueSummary || issueSummary.length < 8) {
    throw new Error("The handoff needs a clear issue summary.");
  }
  if (!escalationReason) {
    throw new Error("The handoff needs an escalation reason.");
  }

  const requestedPriority = value.priority;
  const priority: SupportHandoffPriority =
    requestedPriority === "low" ||
    requestedPriority === "medium" ||
    requestedPriority === "high" ||
    requestedPriority === "critical"
      ? requestedPriority
      : "medium";

  return {
    machineSerialNumber: cleanText(value.machineSerialNumber, 100),
    issueSummary,
    symptoms: cleanStringList(value.symptoms),
    errorCode: cleanText(value.errorCode, 100) ?? null,
    troubleshootingSteps: cleanStringList(value.troubleshootingSteps),
    escalationReason,
    priority,
    technicalEvidenceRefs: cleanEvidenceRefs(value.technicalEvidenceRefs),
    historicalEvidenceRefs: cleanEvidenceRefs(value.historicalEvidenceRefs),
  };
}

export async function prepareSupportHandoffDraft(
  context: PrepareSupportHandoffContext,
  rawDraft: unknown
) {
  const draft = normalizeSupportHandoffDraft(rawDraft);
  return createSupportHandoffDraft({ ...context, draft });
}

export async function confirmSupportHandoffForCustomer(
  customerId: string,
  conversationId: string,
  handoffId: string,
  confirmedByContactId?: string | null
) {
  return confirmSupportHandoff(
    customerId,
    conversationId,
    handoffId,
    confirmedByContactId
  );
}

export async function cancelSupportHandoffForCustomer(
  customerId: string,
  conversationId: string,
  handoffId: string
) {
  return cancelSupportHandoff(customerId, conversationId, handoffId);
}

export async function listSupportHandoffsForCustomer(customerId: string) {
  return getCustomerSupportHandoffs(customerId);
}

export async function getSupportHandoffForCustomer(
  customerId: string,
  handoffId: string
) {
  return getSupportHandoff(customerId, handoffId);
}
