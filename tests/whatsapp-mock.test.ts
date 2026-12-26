
import { describe, expect, it } from "vitest";
import {
  isCustomerServiceWindowOpen,
  MockWhatsAppAdapter,
  normalizeWhatsAppPhone,
  splitWhatsAppText,
} from "../src/channels/whatsapp/mock-whatsapp.adapter.js";

const adapter = new MockWhatsAppAdapter();

describe("mock WhatsApp adapter", () => {
  it("normalizes seeded Indian contact numbers and Cloud API sender numbers", () => {
    expect(normalizeWhatsAppPhone("+91-91111-0001")).toBe("91911110001");
    expect(normalizeWhatsAppPhone("91911110001")).toBe("91911110001");
    expect(normalizeWhatsAppPhone("911110001")).toBe("91911110001");
    expect(normalizeWhatsAppPhone("123")).toBeNull();
  });

  it("parses text messages from a Cloud API-shaped webhook", () => {
    const parsed = adapter.parseInbound({
      object: "whatsapp_business_account",
      entry: [{
        changes: [{
          value: {
            messages: [{
              from: "91911110001",
              id: "wamid.test.001",
              timestamp: "1798200000",
              type: "text",
              text: { body: "Machine GFC-DRY-101 is showing an alarm." },
            }],
          },
        }],
      }],
    });

    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      id: "wamid.test.001",
      from: "91911110001",
      type: "text",
      text: "Machine GFC-DRY-101 is showing an alarm.",
    });
    expect(parsed[0].timestamp).toBeInstanceOf(Date);
  });

  it("ignores status-only webhook events", () => {
    expect(adapter.parseInbound({
      entry: [{ changes: [{ value: { statuses: [{ id: "wamid.1" }] } }] }],
    })).toEqual([]);
  });

  it("enforces the 24-hour customer service window", () => {
    const now = new Date("2026-12-25T12:00:00.000Z");
    expect(
      isCustomerServiceWindowOpen(
        new Date("2026-12-24T12:01:00.000Z"),
        now
      )
    ).toBe(true);
    expect(
      isCustomerServiceWindowOpen(
        new Date("2026-12-24T12:00:00.000Z"),
        now
      )
    ).toBe(false);
    expect(
      isCustomerServiceWindowOpen(
        new Date("2026-12-25T12:01:00.000Z"),
        now
      )
    ).toBe(false);
  });

  it("splits long replies without exceeding the per-message character limit", () => {
    const source = `${"Troubleshooting details ".repeat(400)}✅`;
    const chunks = splitWhatsAppText(source);

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => Array.from(chunk).length <= 4096)).toBe(true);
    expect(chunks.join(" ").replace(/\s+/g, " ").trim())
      .toContain("Troubleshooting details");
    expect(chunks.join("")).toContain("✅");
  });

  it("does not produce an outbound free-form reply outside the window", () => {
    expect(() =>
      adapter.sendText(
        "91911110001",
        "A reply",
        new Date("2026-12-23T12:00:00.000Z"),
        new Date("2026-12-25T12:00:00.000Z")
      )
    ).toThrow(/customer service window is closed/i);
  });

  it("returns mock outbound messages for a reply within the window", () => {
    const messages = adapter.sendText(
      "91911110001",
      "Your machine is registered.",
      new Date("2026-12-25T11:00:00.000Z"),
      new Date("2026-12-25T12:00:00.000Z")
    );

    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      to: "91911110001",
      type: "text",
      text: "Your machine is registered.",
    });
    expect(messages[0].id).toMatch(/^mock-/);
  });
});
