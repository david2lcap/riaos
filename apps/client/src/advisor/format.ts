import type { CaseStatus } from "@riaos/module-onboarding/types";

export const STATUS: Record<CaseStatus, { label: string; tone: "neutral" | "info" | "warn" | "ok" | "muted" }> = {
  collecting: { label: "Collecting info", tone: "neutral" },
  "in-review": { label: "Ready for review", tone: "warn" },
  "agreement-out": { label: "Agreement out", tone: "info" },
  "ready-to-open": { label: "Ready to open", tone: "warn" },
  submitted: { label: "Submitted to Schwab", tone: "info" },
  complete: { label: "Complete", tone: "ok" },
  cancelled: { label: "Cancelled", tone: "muted" },
};

/** Statuses where the advisor (not the client) has the next move. */
export const NEEDS_ACTION: CaseStatus[] = ["in-review", "agreement-out", "ready-to-open", "submitted"];

export function relativeTime(iso: string, now = Date.now()): string {
  const s = Math.round((now - new Date(iso).getTime()) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} day${d > 1 ? "s" : ""} ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function dateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

const ACTIONS: Record<string, string> = {
  "case.created": "Opened the case",
  "person.added": "Added a person",
  "person.updated": "Updated personal details",
  "person.removed": "Removed a person",
  "account.added": "Added an account",
  "account.updated": "Updated account details",
  "account.removed": "Removed an account",
  "profile.updated": "Updated the investment profile",
  "trusted-contact.updated": "Updated the trusted contact",
  "invite.created": "Created a client link",
  "invite.revoked": "Revoked the client link",
  "case.client-submitted": "Submitted their information",
  "case.returned-to-client": "Sent back to the client",
  "agreement.sent": "Sent the advisory agreement",
  "agreement.signed": "Agreement signed",
  "agreement.declined": "Agreement declined",
  "agreement.voided": "Agreement voided",
  "packet.generated": "Generated the Schwab opening packet",
  "case.completed": "Recorded account numbers — complete",
  "case.cancelled": "Cancelled the case",
  "selfie.added": "Added a selfie 📸",
  "selfie.removed": "Removed their selfie",
};
export const actionLabel = (a: string) => ACTIONS[a] ?? a;

export function actorLabel(actor: string, me: string): string {
  if (actor.startsWith("client:")) return "Client";
  if (actor === me) return "You";
  if (actor.startsWith("module:")) return "RIAos";
  return actor;
}
