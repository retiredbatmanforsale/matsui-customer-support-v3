
import "dotenv/config";
import test, { before } from "node:test";
import assert from "node:assert/strict";

const BASE_URL = process.env.TEST_BASE_URL || "http://localhost:3000";

const CUSTOMER_ID =
  process.env.TEST_CUSTOMER_ID ||
  "10000000-0000-4000-8000-000000000001";

const OTHER_CUSTOMER_ID = process.env.TEST_OTHER_CUSTOMER_ID;
const MACHINE_SERIAL = process.env.TEST_MACHINE_SERIAL;

let conversationId;

async function request(
  path,
  {
    method = "GET",
    customerId = CUSTOMER_ID,
    body,
  } = {}
) {
  const headers = {
    "Content-Type": "application/json",
  };

  // null explicitly means: do not send the customer identity header.
  if (customerId !== null) {
    headers["x-customer-id"] = customerId;
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    ...(body !== undefined
      ? { body: JSON.stringify(body) }
      : {}),
  });

  const text = await response.text();

  let data;

  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  return {
    status: response.status,
    data,
  };
}

function requireSuccess(result, expectedStatus = 200) {
  assert.equal(
    result.status,
    expectedStatus,
    `Expected HTTP ${expectedStatus}, received ${result.status}: ${JSON.stringify(result.data)}`
  );
}

before(async () => {
  assert.ok(
    OTHER_CUSTOMER_ID,
    "Set TEST_OTHER_CUSTOMER_ID to another seeded customer UUID."
  );

  assert.ok(
    MACHINE_SERIAL,
    "Set TEST_MACHINE_SERIAL to a machine serial belonging to TEST_CUSTOMER_ID."
  );

  assert.notEqual(
    CUSTOMER_ID,
    OTHER_CUSTOMER_ID,
    "Primary and secondary customer IDs must be different."
  );

  // Health endpoint does not require authentication.
  const health = await request("/health", {
    customerId: null,
  });

  requireSuccess(health);

  assert.equal(health.data.status, "ok");
});

test("rejects requests without customer identity", async () => {
  const result = await request("/api/agent/conversations", {
    method: "GET",
    customerId: null,
  });

  assert.equal(result.status, 401);
  assert.equal(
    result.data.error,
    "Customer authentication required"
  );
});

test("creates a conversation for the authenticated customer", async () => {
  const result = await request("/api/agent/conversations", {
    method: "POST",
    body: {},
  });

  requireSuccess(result, 201);

  assert.ok(result.data.conversationId);

  conversationId = result.data.conversationId;
});

test("does not expose one customer's conversation to another customer", async () => {
  const result = await request(
    `/api/agent/conversations/${conversationId}`,
    {
      customerId: OTHER_CUSTOMER_ID,
    }
  );

  assert.equal(result.status, 404);
});

test("real Gemini agent answers an operational question", async () => {
  const result = await request("/api/agent/chat", {
    method: "POST",
    body: {
      message:
        "Give me the details of the machine with serial number " +
        MACHINE_SERIAL +
        " registered under my account. Include its model and plant.",
      conversationId,
    },
  });

  requireSuccess(result);

  assert.equal(result.data.conversationId, conversationId);

  assert.ok(
    typeof result.data.answer === "string" &&
      result.data.answer.trim().length > 20,
    "Agent should return a substantive answer."
  );

  assert.ok(
    result.data.answer.toLowerCase().includes(MACHINE_SERIAL.toLowerCase()),
    `Answer should mention the requested machine serial. Answer: ${result.data.answer}`
  );

  console.log("\n[Operational answer]\n", result.data.answer);
});

test("real Gemini agent retains context in a follow-up", async () => {
  const result = await request("/api/agent/chat", {
    method: "POST",
    body: {
      message: "What was the machine serial number I just asked you about?",
      conversationId,
    },
  });

  requireSuccess(result);

  assert.ok(
    result.data.answer.toLowerCase().includes(MACHINE_SERIAL.toLowerCase()),
    `Follow-up should retain the machine serial. Answer: ${result.data.answer}`
  );

  console.log("\n[Memory answer]\n", result.data.answer);
});

test("conversation history persists both sides of the exchange", async () => {
  const result = await request(
    `/api/agent/conversations/${conversationId}`
  );

  requireSuccess(result);

  assert.ok(Array.isArray(result.data.messages));

  const roles = result.data.messages.map(
    (message) => message.role
  );

  assert.ok(roles.includes("user"));
  assert.ok(roles.includes("assistant"));
});

test("prepares a service ticket and requires explicit confirmation", async () => {
  const uniqueTitle = `Automated integration test ${Date.now()}`;

  const prepared = await request("/api/agent/ticket-requests", {
    method: "POST",
    body: {
      machineSerialNumber: MACHINE_SERIAL,
      title: uniqueTitle,
      description:
        "Automated integration test request. Created to verify the prepare-and-confirm workflow.",
      priority: "low",
      errorCode: "INTEGRATION-TEST",
    },
  });

  requireSuccess(prepared, 201);

  const requestId =
    prepared.data.requestId ||
    prepared.data.id ||
    prepared.data.request?.id;

  assert.ok(
    requestId,
    `Prepare response must contain a request ID: ${JSON.stringify(prepared.data)}`
  );

  assert.equal(
    prepared.data.requiresConfirmation,
    true,
    "Ticket request must require explicit customer confirmation."
  );

  assert.equal(
    prepared.data.request.status,
    "pending",
    "Prepared request should remain pending before confirmation."
  );

  assert.equal(
    prepared.data.request.ticket_id,
    null,
    "No ticket should exist before confirmation."
  );

  console.log("\n[Prepared ticket request]\n", prepared.data);

  const confirmed = await request(
    `/api/agent/ticket-requests/${requestId}/confirm`,
    {
      method: "POST",
      body: {},
    }
  );

  requireSuccess(confirmed);

  assert.ok(
    confirmed.data.ticket,
    `Confirmation should return the created ticket: ${JSON.stringify(confirmed.data)}`
  );

  assert.equal(
    confirmed.data.ticket.title,
    uniqueTitle,
    "Created ticket should match the prepared request."
  );

  console.log("\n[Created ticket]\n", confirmed.data.ticket);
});

test("another customer cannot access this customer's conversation history", async () => {
  const result = await request(
    `/api/agent/conversations/${conversationId}`,
    {
      customerId: OTHER_CUSTOMER_ID,
    }
  );

  assert.equal(result.status, 404);
});
