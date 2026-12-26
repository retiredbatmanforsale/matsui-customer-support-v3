import type {
  Conversation,
  ConversationDetail,
} from "../types";

const API_BASE = "/api/agent";

type ApiErrorBody = {
  error?: unknown;
  message?: unknown;
};

async function request<T>(
  path: string,
  customerId: string,
  options: RequestInit = {}
): Promise<T> {
  let response: Response;

  try {
    const headers = new Headers(options.headers);
    headers.set("Accept", "application/json");
    headers.set("Content-Type", "application/json");
    headers.set("x-customer-id", customerId);

    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      cache: "no-store",
    });
  } catch {
    throw new Error(
      "Unable to reach the support service. Check that the backend is running and try again."
    );
  }

  const data: unknown = await response.json().catch(() => ({}));

  if (!response.ok) {
    const body = (data && typeof data === "object" ? data : {}) as ApiErrorBody;
    const message =
      (typeof body.error === "string" && body.error) ||
      (typeof body.message === "string" && body.message) ||
      `Request failed (${response.status}). Please try again.`;

    throw new Error(message);
  }

  return data as T;
}

export const api = {
  getConversations(customerId: string) {
    return request<{ conversations: Conversation[] }>(
      "/conversations",
      customerId
    );
  },

  getConversation(customerId: string, conversationId: string) {
    return request<ConversationDetail>(
      `/conversations/${encodeURIComponent(conversationId)}`,
      customerId
    );
  },

  createConversation(customerId: string) {
    return request<{ conversationId: string }>(
      "/conversations",
      customerId,
      { method: "POST" }
    );
  },

  sendMessage(
    customerId: string,
    conversationId: string | null,
    message: string
  ) {
    return request<{
      conversationId: string;
      answer: string;
      ticket?: unknown;
    }>("/chat", customerId, {
      method: "POST",
      body: JSON.stringify({ message, conversationId }),
    });
  },
};
