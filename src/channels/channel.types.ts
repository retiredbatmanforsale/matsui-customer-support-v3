
export type ChannelName = "web" | "whatsapp";

export interface InboundTextMessage {
  id: string;
  from: string;
  text: string | null;
  timestamp: Date;
  type: string;
}

export interface OutboundTextMessage {
  id: string;
  to: string;
  type: "text";
  text: string;
}

export interface ChannelAdapter {
  readonly channel: ChannelName;
  parseInbound(payload: unknown): InboundTextMessage[];
  sendText(
    to: string,
    text: string,
    lastInboundAt: Date,
    now?: Date
  ): OutboundTextMessage[];
}

export interface VerifiedChannelContact {
  customerId: string;
  contactId: string;
  contactName: string;
  phone: string;
  canRaiseTickets: boolean;
}
