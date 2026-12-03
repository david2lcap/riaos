import { defineModule } from "@riaos/core";

/** How revenue from a household is split among advisors and the firm. */
export interface PayoutRule {
  id: string;
  advisorId: string;
  basis: "household-revenue" | "new-assets" | "fixed";
  /** Share of revenue, decimal. Ignored for fixed. */
  rate?: number;
  fixedAmount?: number;
  appliesTo: { householdIds?: string[]; serviceTiers?: string[] };
  effectiveFrom: string;
  effectiveTo?: string;
}

export interface PayoutStatement {
  advisorId: string;
  periodStart: string;
  periodEnd: string;
  lines: { householdId?: string; description: string; revenue: number; payout: number }[];
  total: number;
}

/** The `compensation.payroll` port: hands approved payouts to payroll. Providers: quickbooks, gusto, export-csv. */
export interface Payroll {
  submit(statements: PayoutStatement[]): Promise<{ batchId: string }>;
}

export const compensationModule = defineModule({
  manifest: {
    id: "compensation",
    name: "Firm Pay",
    version: "0.0.1",
    status: "planned",
    category: "finance",
    description: "Advisor payout rules and splits, revenue-share statements, and payroll hand-off.",
    dependsOn: ["billing"],
    ports: [{ name: "payroll", description: "Payroll system", defaultProvider: "export-csv" }],
  },
});
