import { defineModule } from "@riaos/core";

export type OnboardingStepKind =
  | "collect-documents"
  | "kyc"
  | "risk-profile"
  | "ips"
  | "advisory-agreement"
  | "form-adv-delivery"
  | "account-opening"
  | "asset-transfer"
  | "custom";

export interface OnboardingCase {
  id: string;
  householdId: string;
  templateId: string;
  status: "in-progress" | "waiting-on-client" | "waiting-on-custodian" | "complete" | "cancelled";
  steps: { kind: OnboardingStepKind; title: string; status: "todo" | "done" | "skipped"; completedAt?: string }[];
  openedAt: string;
}

/**
 * The `onboarding.esign` port. Providers: docusign, custodian-native (e.g. Schwab forms).
 * The `onboarding.custodian` port for account opening and ACATS. Providers: schwab, fidelity, pershing.
 */
export interface ESign {
  sendEnvelope(e: { templateId: string; signers: { name: string; email: string }[]; fields: Record<string, string> }): Promise<{ envelopeId: string }>;
  status(envelopeId: string): Promise<"sent" | "completed" | "declined" | "voided">;
}

export const onboardingModule = defineModule({
  manifest: {
    id: "onboarding",
    name: "Client Onboarding",
    version: "0.0.1",
    status: "planned",
    category: "relationship",
    description: "Prospect-to-client workflow: documents, KYC, agreements, account opening and transfers.",
    dependsOn: ["crm", "tasks"],
    integratesWith: ["compliance", "email", "portfolio-accounting"],
    ports: [
      { name: "esign", description: "Electronic signature", defaultProvider: "docusign" },
      { name: "custodian", description: "Account opening and transfers", defaultProvider: "schwab" },
    ],
  },
});
