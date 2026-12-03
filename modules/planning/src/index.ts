import { defineModule } from "@riaos/core";

export interface PlanAssumptions {
  inflation: number;
  returnByRisk: Record<string, { mean: number; stdev: number }>;
  planningAge: number;
}

export interface Goal {
  id: string;
  kind: "retirement" | "education" | "purchase" | "legacy" | "custom";
  name: string;
  targetAmount: number;
  targetYear: number;
  priority: "need" | "want" | "wish";
}

export interface PlanResult {
  probabilityOfSuccess: number;
  /** Median and 10th-percentile portfolio value by year. */
  projection: { year: number; p50: number; p10: number }[];
}

/**
 * The `planning.engine` port: runs projections and Monte Carlo.
 * Providers: native, rightcapital (read-through during migration), moneyguide.
 */
export interface PlanningEngine {
  run(input: { householdId: string; goals: Goal[]; assumptions: PlanAssumptions; trials?: number }): Promise<PlanResult>;
}

export const planningModule = defineModule({
  manifest: {
    id: "planning",
    name: "Financial Planning",
    version: "0.0.1",
    status: "planned",
    category: "planning",
    description: "Goals, cash flow, retirement projections, Monte Carlo, tax and estate scenarios.",
    dependsOn: ["crm"],
    integratesWith: ["portfolio-accounting"],
    ports: [{ name: "engine", description: "Projection engine", defaultProvider: "native" }],
    replaces: ["RightCapital"],
  },
});
