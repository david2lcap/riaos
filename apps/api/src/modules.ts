import type { RiaModule } from "@riaos/core";
import { billingModule } from "@riaos/module-billing";
import { compensationModule } from "@riaos/module-compensation";
import { complianceModule } from "@riaos/module-compliance";
import { crmModule } from "@riaos/module-crm";
import { emailModule } from "@riaos/module-email";
import { onboardingModule } from "@riaos/module-onboarding";
import { planningModule } from "@riaos/module-planning";
import { portfolioAccountingModule } from "@riaos/module-portfolio-accounting";
import { remindersModule } from "@riaos/module-reminders";
import { tasksModule } from "@riaos/module-tasks";

/** Every module this build ships. Which ones run is decided by riaos.config.ts. */
export const allModules: RiaModule[] = [
  billingModule,
  compensationModule,
  complianceModule,
  crmModule,
  emailModule,
  onboardingModule,
  planningModule,
  portfolioAccountingModule,
  remindersModule,
  tasksModule,
] as RiaModule[];
