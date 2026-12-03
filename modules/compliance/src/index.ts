import { defineModule } from "@riaos/core";

/**
 * The audit trail itself lives in @riaos/core so it is always on, even if this
 * module is disabled. This module adds review workflows on top of it.
 */
export interface ReviewItem {
  id: string;
  kind: "marketing" | "correspondence" | "trade" | "code-of-ethics" | "complaint" | "other";
  subject: string;
  submittedBy: string;
  status: "pending" | "approved" | "approved-with-changes" | "rejected";
  reviewerId?: string;
  findings: { rule: string; severity: "fail" | "flag" | "note"; passage?: string; comment: string }[];
  submittedAt: string;
  decidedAt?: string;
}

/** The `compliance.archive` port: WORM storage for books and records. Providers: native-s3-object-lock, smarsh, global-relay. */
export interface RecordsArchive {
  store(record: { kind: string; subject: string; content: string | Uint8Array; retainUntil: string }): Promise<{ archiveId: string }>;
}

export const complianceModule = defineModule({
  manifest: {
    id: "compliance",
    name: "Compliance",
    version: "0.0.1",
    status: "planned",
    category: "compliance",
    description:
      "Marketing and correspondence review, Form ADV delivery tracking, code of ethics attestations, books-and-records archiving.",
    integratesWith: ["email", "onboarding", "billing"],
    ports: [{ name: "archive", description: "Books-and-records archive", defaultProvider: "native-s3-object-lock" }],
  },
});
