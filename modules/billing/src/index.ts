import { defineModule } from "@riaos/core";

/** Tiered or flat AUM schedule. Rates are annual decimals (0.01 = 1%). */
export interface FeeSchedule {
  id: string;
  name: string;
  method: "tiered" | "blended" | "flat-rate" | "flat-fee";
  tiers: { upTo: number | null; rate: number }[];
  minimumAnnualFee?: number;
  frequency: "monthly" | "quarterly";
  timing: "advance" | "arrears";
  valuation: "period-end" | "average-daily-balance";
}

export interface BillingRun {
  id: string;
  periodStart: string;
  periodEnd: string;
  status: "draft" | "approved" | "submitted-to-custodian" | "posted";
  lines: { householdId: string; accountId: string; billableValue: number; fee: number; debitAccountId: string }[];
}

/**
 * The `billing.fee-debit` port: submits fee files to custodians.
 * Providers: schwab, fidelity, pershing, manual-invoice.
 */
export interface FeeDebit {
  submit(run: BillingRun): Promise<{ confirmationId: string }>;
}

export const billingModule = defineModule({
  manifest: {
    id: "billing",
    name: "Billing",
    version: "0.0.1",
    status: "planned",
    category: "finance",
    description: "Fee schedules, householding for breakpoints, billing runs, custodian fee files and invoices.",
    dependsOn: ["crm", "portfolio-accounting"],
    integratesWith: ["compensation", "compliance"],
    ports: [{ name: "fee-debit", description: "Fee collection", defaultProvider: "manual-invoice" }],
    replaces: ["Black Diamond billing"],
  },
});
