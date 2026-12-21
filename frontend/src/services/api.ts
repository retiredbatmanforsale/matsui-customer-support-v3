import type {
  Conversation,
  ConversationDetail,
} from "../types";

const API_BASE = "/api/agent";

async function request<T>(
  path: string,
  customerId: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "x-customer-id": customerId,
      ...options.headers,
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.error || `Request failed with status ${response.status}`
    );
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
      `/conversations/${conversationId}`,
      customerId
    );
  },

  createConversation(customerId: string) {
    return request<{ conversationId: string }>(
      "/conversations",
      customerId,
      {
        method: "POST",
      }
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
    }>(
        "/chat",
        customerId,
        {
        method: "POST",
        body: JSON.stringify({
            message,
            conversationId,
        }),
        }
    );
    },
};