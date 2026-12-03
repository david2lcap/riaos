import { defineConfig } from "@riaos/core";

/**
 * Firm-level configuration: which modules run and which provider backs each port.
 * Turn a module off with enabled: false. Swap a provider (e.g. crm records to
 * "wealthbox") to keep using an existing tool while RIAos takes over the rest.
 */
export default defineConfig({
  firm: {
    name: "Your Firm",
    timeZone: "America/New_York",
  },
  modules: {
    tasks: { enabled: true, providers: { store: "memory" } },
    reminders: { enabled: true, settings: { lookAheadDays: 3 } },
    onboarding: {
      enabled: true,
      providers: { store: "memory", agreement: "manual", custodian: "schwab-packet" },
      settings: { inviteTtlDays: 14, clientPortalUrl: "http://localhost:4000/onboard" },
    },

    // Planned — contracts defined, not implemented yet.
    crm: { enabled: false },
    email: { enabled: false },
    "portfolio-accounting": { enabled: false },
    planning: { enabled: false },
    billing: { enabled: false },
    compensation: { enabled: false },
    compliance: { enabled: false },
  },
});
