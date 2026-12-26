
import { randomUUID } from "node:crypto";
import type {
  ChannelAdapter,
  InboundTextMessage,
  OutboundTextMessage,
} from "../channel.types.js";

const WHATSAPP_TEXT_LIMIT = 4096;
const CUSTOMER_SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Invalid WhatsApp webhook: ${field} is required.`);
  }
  return value.trim();
}

/**
 * Converts common phone formats to the digits-only form used by WhatsApp's
 * Cloud API. Nine- and ten-digit local numbers are prefixed with the configured
 * default country code (91 by default), including the v3 synthetic seed format.
 */
export function normalizeWhatsAppPhone(
  rawPhone: string,
  defaultCountryCode = "91"
): string | null {
  let digits = rawPhone.replace(/\D/g, "");
  // The synthetic v3 seed includes nine-digit local subscriber numbers;
  // normal Indian ten-digit numbers are accepted as well.
  if ((digits.length === 9 || digits.length === 10) && defaultCountryCode) {
    digits = `${defaultCountryCode.replace(/\D/g, "")}${digits}`;
  }
  if (digits.length < 8 || digits.length > 15) {
    return null;
  }
  return digits;
}

export function isCustomerServiceWindowOpen(
  lastInboundAt: Date,
  now = new Date()
): boolean {
  const inboundMs = lastInboundAt.getTime();
  const nowMs = now.getTime();

  if (!Number.isFinite(inboundMs) || !Number.isFinite(nowMs)) {
    return false;
  }

  return nowMs >= inboundMs &&
    nowMs - inboundMs < CUSTOMER_SERVICE_WINDOW_MS;
}

/**
 * Splits long replies on word boundaries where possible. The WhatsApp text
 * message limit is 4,096 characters; Array.from keeps surrogate pairs intact.
 */
export function splitWhatsAppText(
  text: string,
  maxLength = WHATSAPP_TEXT_LIMIT
): string[] {
  if (!Number.isInteger(maxLength) || maxLength < 1) {
    throw new Error("maxLength must be a positive integer.");
  }

  const remainingInitial = Array.from(text.trim());
  if (remainingInitial.length === 0) return [];

  const chunks: string[] = [];
  let remaining = remainingInitial;

  while (remaining.length > maxLength) {
    let cutAt = maxLength;
    const searchStart = Math.floor(maxLength * 0.7);

    for (let i = maxLength - 1; i >= searchStart; i -= 1) {
      if (/\s/.test(remaining[i])) {
        cutAt = i;
        break;
      }
    }

    const chunk = remaining.slice(0, cutAt).join("").trim();
    if (chunk) chunks.push(chunk);
    remaining = remaining.slice(cutAt);
    while (remaining.length > 0 && /\s/.test(remaining[0])) {
      remaining.shift();
    }
  }

  const finalChunk = remaining.join("").trim();
  if (finalChunk) chunks.push(finalChunk);

  return chunks;
}

function parseTimestamp(value: unknown): Date {
  if (typeof value === "string" && /^\d+$/.test(value)) {
    const date = new Date(Number(value) * 1000);
    if (!Number.isNaN(date.getTime())) return date;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    const date = new Date(value > 10_000_000_000 ? value : value * 1000);
    if (!Number.isNaN(date.getTime())) return date;
  }

  if (value === undefined || value === null || value === "") {
    return new Date();
  }

  throw new Error("Invalid WhatsApp webhook: message timestamp is invalid.");
}

export class MockWhatsAppAdapter implements ChannelAdapter {
  readonly channel = "whatsapp" as const;

  parseInbound(payload: unknown): InboundTextMessage[] {
    if (!isRecord(payload)) {
      throw new Error("WhatsApp webhook body must be a JSON object.");
    }

    const entries = Array.isArray(payload.entry) ? payload.entry : [];
    const messages: InboundTextMessage[] = [];

    for (const entry of entries) {
      if (!isRecord(entry) || !Array.isArray(entry.changes)) continue;

      for (const change of entry.changes) {
        if (!isRecord(change) || !isRecord(change.value)) continue;

        const rawMessages = change.value.messages;
        if (!Array.isArray(rawMessages)) continue;

        for (const rawMessage of rawMessages) {
          if (!isRecord(rawMessage)) {
            throw new Error("Invalid WhatsApp webhook: message must be an object.");
          }

          const type = requireString(rawMessage.type, "message.type");
          const textValue = isRecord(rawMessage.text)
            ? rawMessage.text.body
            : null;

          messages.push({
            id: requireString(rawMessage.id, "message.id"),
            from: requireString(rawMessage.from, "message.from"),
            type,
            text: type === "text" && typeof textValue === "string"
              ? textValue
              : null,
            timestamp: parseTimestamp(rawMessage.timestamp),
          });
        }
      }
    }

    return messages;
  }

  sendText(
    to: string,
    text: string,
    lastInboundAt: Date,
    now = new Date()
  ): OutboundTextMessage[] {
    if (!isCustomerServiceWindowOpen(lastInboundAt, now)) {
      throw new Error(
        "WhatsApp customer service window is closed. A pre-approved template would be required."
      );
    }

    const chunks = splitWhatsAppText(text);
    return chunks.map((chunk) => ({
      id: `mock-${randomUUID()}`,
      to,
      type: "text",
      text: chunk,
    }));
  }
}
