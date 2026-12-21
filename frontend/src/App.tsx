import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import {
  Bot,
  Building2,
  ChevronRight,
  LogOut,
  Menu,
  MessageSquare,
  MessageSquarePlus,
  Send,
  ShieldCheck,
  User,
  Wrench,
  X,
} from "lucide-react";

import { api } from "./services/api";
import MarkdownMessage from "./components/MarkdownMessage";
import type {
  ChatMessage,
  Conversation,
  Customer,
} from "./types";

const CUSTOMERS: Customer[] = [
  {
    id: "10000000-0000-4000-8000-000000000001",
    name: "Apex Polymer Industries",
    email: "support@apex.example",
  },
  {
    id: "10000000-0000-4000-8000-000000000002",
    name: "Northstar Packaging Pvt Ltd",
    email: "maintenance@northstar.example",
  },
  {
    id: "10000000-0000-4000-8000-000000000003",
    name: "Vertex Moulding Works",
    email: "plantops@vertex.example",
  },
];

function formatDate(value?: string) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}

function LoginScreen({
  onLogin,
}: {
  onLogin: (customerId: string) => void;
}) {
  return (
    <div className="login-page">
      <div className="login-card">
        <div className="brand-lockup">
          <div className="brand-icon">
            <Building2 size={23} />
          </div>
          <div>
            <div className="brand-name">Matsui Technologies</div>
            <div className="brand-caption">CUSTOMER SUPPORT</div>
          </div>
        </div>

        <div className="login-heading">
          <div className="eyebrow">DEMO CUSTOMER PORTAL</div>
          <h1>Welcome back</h1>
          <p>
            Select a customer account to access its support
            conversations and machine information.
          </p>
        </div>

        <div className="customer-options">
          {CUSTOMERS.map((customer, index) => (
            <button
              className="customer-option"
              key={customer.id}
              onClick={() => onLogin(customer.id)}
            >
              <div className={`customer-avatar avatar-${index}`}>
                {customer.name.charAt(0)}
              </div>

              <div className="customer-option-info">
                <strong>{customer.name}</strong>
                <span>{customer.email}</span>
              </div>

              <ChevronRight size={19} className="option-arrow" />
            </button>
          ))}
        </div>

        <div className="demo-notice">
          <ShieldCheck size={17} />
          <span>
            Demo mode. Selecting an account switches the customer
            context; this is not production authentication.
          </span>
        </div>
      </div>
    </div>
  );
}

function Sidebar({
  customer,
  conversations,
  activeConversationId,
  loadingConversations,
  onNewConversation,
  onOpenConversation,
  onLogout,
  mobileOpen,
  onClose,
}: {
  customer: Customer;
  conversations: Conversation[];
  activeConversationId: string | null;
  loadingConversations: boolean;
  onNewConversation: () => void;
  onOpenConversation: (id: string) => void;
  onLogout: () => void;
  mobileOpen: boolean;
  onClose: () => void;
}) {
  return (
    <>
      {mobileOpen && (
        <button
          className="mobile-overlay"
          onClick={onClose}
          aria-label="Close sidebar"
        />
      )}

      <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand">
          <div className="brand-icon">
            <Building2 size={21} />
          </div>
          <div>
            <div className="brand-name">Matsui</div>
            <div className="brand-caption">SUPPORT PORTAL</div>
          </div>

          <button
            className="icon-button sidebar-close"
            onClick={onClose}
            aria-label="Close sidebar"
          >
            <X size={19} />
          </button>
        </div>

        <button
          className="new-chat-button"
          onClick={() => {
            onNewConversation();
            onClose();
          }}
        >
          <MessageSquarePlus size={18} />
          <span>New conversation</span>
        </button>

        <div className="sidebar-section-heading">
          <span>YOUR CONVERSATIONS</span>
          <span className="conversation-count">
            {conversations.length}
          </span>
        </div>

        <div className="conversation-list">
          {loadingConversations ? (
            <div className="sidebar-empty">Loading conversations...</div>
          ) : conversations.length === 0 ? (
            <div className="sidebar-empty">
              No conversations yet.
              <br />
              Start a new conversation.
            </div>
          ) : (
            conversations.map((conversation) => (
              <button
                key={conversation.id}
                className={`conversation-item ${
                  activeConversationId === conversation.id
                    ? "conversation-active"
                    : ""
                }`}
                onClick={() => {
                  onOpenConversation(conversation.id);
                  onClose();
                }}
              >
                <MessageSquare size={17} />

                <span className="conversation-item-content">
                  <span className="conversation-title">
                    {conversation.last_message?.trim() ||
                      "New conversation"}
                  </span>
                  <span className="conversation-date">
                    {formatDate(
                      conversation.updated_at ||
                        conversation.created_at
                    )}
                  </span>
                </span>
              </button>
            ))
          )}
        </div>

        <div className="sidebar-bottom">
          <div className="customer-profile">
            <div className="customer-avatar profile-avatar">
              {customer.name.charAt(0)}
            </div>

            <div className="customer-profile-info">
              <strong>{customer.name}</strong>
              <span>Demo customer</span>
            </div>
          </div>

          <button className="logout-button" onClick={onLogout}>
            <LogOut size={17} />
            <span>Switch customer</span>
          </button>
        </div>
      </aside>
    </>
  );
}

function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";

  return (
    <div className={`message-row ${isUser ? "message-user" : ""}`}>
      {!isUser && (
        <div className="message-avatar assistant-avatar">
          <Bot size={18} />
        </div>
      )}

      <div className="message-content">
        <div className="message-author">
          {isUser ? "You" : "Matsui AI Assistant"}
        </div>

        <div
          className={`message-bubble ${
            isUser ? "user-bubble" : "assistant-bubble"
          }`}
        >
          <div className="message-text">
            {message.role === "assistant" ? (
              <MarkdownMessage content={message.content} />
            ) : (
              message.content
            )}
          </div>
        </div>
      </div>

      {isUser && (
        <div className="message-avatar user-avatar">
          <User size={17} />
        </div>
      )}
    </div>
  );
}

function WelcomeScreen({
  customerName,
  onSuggestion,
}: {
  customerName: string;
  onSuggestion: (text: string) => void;
}) {
  const suggestions = [
    {
      title: "My machines",
      description: "Show me the machines registered to my company.",
      prompt: "Show me all machines registered to my company.",
      icon: <Building2 size={19} />,
    },
    {
      title: "Service history",
      description: "Check previous service visits and tickets.",
      prompt: "Show me my previous service tickets and service history.",
      icon: <Wrench size={19} />,
    },
    {
      title: "Technical help",
      description: "Help me troubleshoot a machine issue.",
      prompt: "I need help troubleshooting an issue with my machine.",
      icon: <Bot size={19} />,
    },
  ];

  return (
    <div className="welcome-screen">
      <div className="welcome-icon">
        <Bot size={30} />
      </div>

      <div className="eyebrow">MATSUI CUSTOMER SUPPORT</div>

      <h1>
        Hello, {customerName.split(" ")[0]}.
        <br />
        How can we help?
      </h1>

      <p>
        Ask questions about your machines, technical documentation,
        service history, contracts, and spare parts.
      </p>

      <div className="suggestion-grid">
        {suggestions.map((item) => (
          <button
            key={item.title}
            className="suggestion-card"
            onClick={() => onSuggestion(item.prompt)}
          >
            <div className="suggestion-icon">{item.icon}</div>
            <strong>{item.title}</strong>
            <span>{item.description}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ChatInput({
  value,
  onChange,
  onSend,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  disabled: boolean;
}) {
  function handleKeyDown(
    event: KeyboardEvent<HTMLTextAreaElement>
  ) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      onSend();
    }
  }

  return (
    <div className="chat-input-wrapper">
      <div className="chat-input-box">
        <textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask Matsui anything about your equipment..."
          rows={1}
          disabled={disabled}
        />

        <button
          className="send-button"
          onClick={onSend}
          disabled={disabled || !value.trim()}
          aria-label="Send message"
        >
          <Send size={18} />
        </button>
      </div>

      <div className="input-footer">
        <span>Enter to send · Shift + Enter for a new line</span>
        <span>AI responses should be verified for critical actions.</span>
      </div>
    </div>
  );
}

export default function App() {
  const [customerId, setCustomerId] = useState<string | null>(
    () => localStorage.getItem("matsui_customer_id")
  );

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] =
    useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");

  const [loadingConversations, setLoadingConversations] =
    useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);

  const [hasPendingTicketRequest, setHasPendingTicketRequest] =
    useState(false);

  const [error, setError] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const customer = CUSTOMERS.find(
    (item) => item.id === customerId
  );

  useEffect(() => {
    if (!customerId) {
      setConversations([]);
      setMessages([]);
      setActiveConversationId(null);
      return;
    }

    void loadConversations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [messages, sending]);

  async function loadConversations() {
    if (!customerId) return;

    setLoadingConversations(true);
    setError("");

    try {
      const data = await api.getConversations(customerId);
      setConversations(data.conversations || []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load conversations."
      );
    } finally {
      setLoadingConversations(false);
    }
  }

  function login(id: string) {
    localStorage.setItem("matsui_customer_id", id);
    setCustomerId(id);
    setMessages([]);
    setActiveConversationId(null);
    setHasPendingTicketRequest(false);
    setError("");
  }

  function logout() {
    localStorage.removeItem("matsui_customer_id");
    setCustomerId(null);
    setConversations([]);
    setMessages([]);
    setActiveConversationId(null);
    setHasPendingTicketRequest(false);
    setError("");
  }

  async function createNewConversation(): Promise<string | null> {
    if (!customerId) return null;

    setError("");

    try {
      const data = await api.createConversation(customerId);

      if (!data.conversationId) {
        throw new Error(
          "The backend did not return a conversationId."
        );
      }

      setActiveConversationId(data.conversationId);
      setMessages([]);
      setHasPendingTicketRequest(false);

      await loadConversations();

      return data.conversationId;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create a conversation."
      );
      return null;
    }
  }

  async function openConversation(id: string) {
    if (!customerId) return;

    setActiveConversationId(id);
    setLoadingMessages(true);
    setMessages([]);
    setError("");

    try {
      const data = await api.getConversation(customerId, id);

      setMessages(data.messages || []);
      setHasPendingTicketRequest(
        Boolean(data.hasPendingTicketRequest)
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load this conversation."
      );
    } finally {
      setLoadingMessages(false);
    }
  }

  async function sendMessage(textOverride?: string) {
    const content = (textOverride ?? draft).trim();

    if (!content || !customerId || sending) return;

    setError("");
    setDraft("");

    setSending(true);

    let conversationId = activeConversationId;

    try {
      if (!conversationId) {
        conversationId = await createNewConversation();

        if (!conversationId) {
          setSending(false);
          return;
        }
      }

      const userMessage: ChatMessage = {
        role: "user",
        content,
      };

      setMessages((current) => [...current, userMessage]);

      const response = await api.sendMessage(
        customerId,
        conversationId,
        content
      );

      if (!response.answer) {
        throw new Error(
          "The backend returned an empty assistant response."
        );
      }

      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content: response.answer,
        },
      ]);

      // Fetch the latest conversation state from the backend.
      const conversationData = await api.getConversation(
        customerId,
        conversationId
      );

      setHasPendingTicketRequest(
        conversationData.hasPendingTicketRequest
      );

      await loadConversations();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to send your message."
      );
    } finally {
      setSending(false);
    }
  }

  if (!customer) {
    return <LoginScreen onLogin={login} />;
  }

  return (
    <div className="app-shell">
      <Sidebar
        customer={customer}
        conversations={conversations}
        activeConversationId={activeConversationId}
        loadingConversations={loadingConversations}
        onNewConversation={() => void createNewConversation()}
        onOpenConversation={(id) => void openConversation(id)}
        onLogout={logout}
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
      />

      <main className="main-panel">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button mobile-menu"
              onClick={() => setMobileOpen(true)}
              aria-label="Open sidebar"
            >
              <Menu size={21} />
            </button>

            <div>
              <div className="topbar-title">
                AI Customer Support
              </div>
              <div className="topbar-subtitle">
                Matsui Technologies India
              </div>
            </div>
          </div>

          <div className="topbar-right">
            <span className="connection-indicator">
              <span className="status-dot" />
              Demo environment
            </span>
          </div>
        </header>

        <section className="chat-area">
          {error && (
            <div className="error-banner">
              <span>{error}</span>
              <button
                onClick={() => setError("")}
                aria-label="Dismiss error"
              >
                <X size={17} />
              </button>
            </div>
          )}

          {hasPendingTicketRequest && (
            <div className="pending-ticket-banner">
              <Wrench size={17} />
              <span>
                This conversation has a service request awaiting
                confirmation. Use the backend's confirmation workflow
                before treating it as a created ticket.
              </span>
            </div>
          )}

          {loadingMessages ? (
            <div className="center-state">
              <div className="loading-spinner" />
              <span>Loading conversation...</span>
            </div>
          ) : messages.length === 0 ? (
            <WelcomeScreen
              customerName={customer.name}
              onSuggestion={(text) => void sendMessage(text)}
            />
          ) : (
            <div className="messages-container">
              <div className="messages-inner">
                {messages.map((message, index) => (
                  <MessageBubble
                    key={`${index}-${message.role}`}
                    message={message}
                  />
                ))}

                {sending && (
                  <div className="message-row">
                    <div className="message-avatar assistant-avatar">
                      <Bot size={18} />
                    </div>
                    <div className="message-content">
                      <div className="message-author">
                        Matsui AI Assistant
                      </div>
                      <div className="typing-indicator">
                        <span />
                        <span />
                        <span />
                      </div>
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>
            </div>
          )}
        </section>

        <footer className="chat-footer">
          <ChatInput
            value={draft}
            onChange={setDraft}
            onSend={() => void sendMessage()}
            disabled={sending}
          />
        </footer>
      </main>
    </div>
  );
}