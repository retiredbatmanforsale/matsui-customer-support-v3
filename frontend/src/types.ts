export interface Customer {
  id: string;
  name: string;
  email: string;
}

export interface Conversation {
  id: string;
  created_at?: string;
  updated_at?: string;
  last_message?: string | null;
}

export interface ChatMessage {
  id?: string;
  role: "user" | "assistant";
  content: string;
  created_at?: string;
}

export interface ConversationDetail {
  conversationId: string;
  hasPendingTicketRequest: boolean;
  messages: ChatMessage[];
}
