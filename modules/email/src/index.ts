import { defineModule } from "@riaos/core";

export interface EmailMessage {
  id: string;
  threadId: string;
  from: string;
  to: string[];
  cc: string[];
  subject: string;
  bodyText: string;
  sentAt: string;
  /** Households matched by sender/recipient address, when CRM is enabled. */
  householdIds: string[];
}

/**
 * The `email.mailbox` port. Providers: gmail, outlook (Microsoft 365).
 * All client email is also handed to compliance for archiving (Rule 204-2).
 */
export interface Mailbox {
  search(q: { text?: string; from?: string; after?: string; limit?: number }): Promise<EmailMessage[]>;
  getThread(threadId: string): Promise<EmailMessage[]>;
  /** Drafts only. Sending requires a human to approve in the UI. */
  createDraft(d: { to: string[]; cc?: string[]; subject: string; bodyText: string; replyToId?: string }): Promise<{ draftId: string }>;
}

export const emailModule = defineModule({
  manifest: {
    id: "email",
    name: "Email",
    version: "0.0.1",
    status: "planned",
    category: "relationship",
    description: "Client-linked inbox, AI-drafted replies for advisor approval, and archiving hand-off.",
    integratesWith: ["crm", "tasks", "compliance"],
    ports: [{ name: "mailbox", description: "Connected mailbox", defaultProvider: "gmail" }],
  },
});
