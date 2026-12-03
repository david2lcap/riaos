import { addDays, defineModule, HttpError, todayIn, type RouteRequest } from "@riaos/core";
import type { TaskStore } from "@riaos/module-tasks";
import { z } from "zod";
import type { AccountOpening, AgreementSigner, OnboardingStore } from "./ports.js";
import { ManualAgreementSigner, MemoryOnboardingStore, SchwabPacketBuilder } from "./providers.js";
import * as S from "./schemas.js";
import { FieldCipher } from "./sealing.js";
import { OnboardingService } from "./service.js";
import type { OnboardingCase } from "./types.js";

export * from "./ports.js";
export * from "./providers.js";
export * from "./requirements.js";
export { FieldCipher } from "./sealing.js";
export { OnboardingService } from "./service.js";
export * from "./types.js";

const settingsSchema = z.object({
  minimumAge: z.number().int().min(18).default(18),
  inviteTtlDays: z.number().int().min(1).max(60).default(14),
  agreementTemplateId: z.string().default("investment-management-agreement"),
  defaultFeeSchedule: z.string().optional(),
  firmSigner: z.object({ name: z.string(), email: z.string().email() }).optional(),
  clientPortalUrl: z.string().url().optional(),
  /** Secret holding the base64 32-byte key for encrypting SSNs and account numbers. */
  fieldKeySecret: z.string().default("RIAOS_FIELD_KEY"),
});

function parse<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, body: unknown): T {
  const r = schema.safeParse(body ?? {});
  if (!r.success) throw new HttpError(400, "Invalid request body", r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  return r.data;
}

export const onboardingModule = defineModule<z.infer<typeof settingsSchema>>({
  manifest: {
    id: "onboarding",
    name: "Client Onboarding",
    version: "0.1.0",
    status: "preview",
    category: "relationship",
    description:
      "Collects everything needed to open custodian accounts (Schwab first) through a secure client link, tracks what's missing, executes the investment management agreement, and produces the account-opening packet.",
    integratesWith: ["crm", "tasks", "compliance", "email"],
    ports: [
      { name: "store", description: "Where onboarding cases are stored", defaultProvider: "memory" },
      { name: "agreement", description: "Investment management agreement signature", defaultProvider: "manual" },
      { name: "custodian", description: "Account opening at the custodian", defaultProvider: "schwab-packet" },
    ],
    settings: settingsSchema,
  },
  providers: {
    store: { memory: () => new MemoryOnboardingStore() },
    agreement: { manual: () => new ManualAgreementSigner() },
    custodian: { "schwab-packet": () => new SchwabPacketBuilder() },
  },
  register(ctx) {
    const s = ctx.settings;

    let key = ctx.secret(s.fieldKeySecret);
    if (!key) {
      if (process.env.NODE_ENV === "production") throw new Error(`Secret ${s.fieldKeySecret} is required to store SSNs and account numbers`);
      ctx.log.warn(`${s.fieldKeySecret} not set; using a throwaway key. Encrypted data won't survive a restart.`);
      key = FieldCipher.generateKey();
    }

    const svc = new OnboardingService({
      store: ctx.port<OnboardingStore>("store"),
      signer: ctx.port<AgreementSigner>("agreement"),
      signerProvider: ctx.providerFor("agreement"),
      opening: ctx.port<AccountOpening>("custodian"),
      cipher: new FieldCipher(key),
      settings: s,
      firmName: ctx.firm.name,
      today: () => todayIn(ctx.firm.timeZone),
      now: () => new Date(),
      audit: (e) => ctx.audit(e),
      publish: async (type, payload, actor) => void (await ctx.events.publish(type, payload, actor)),
      onClientSubmitted: ctx.isEnabled("tasks")
        ? async (c) => {
            const tasks = ctx.port<TaskStore>("tasks.store");
            const task = await tasks.create({
              title: `Review onboarding: ${c.householdName}`,
              notes: `The client submitted their account-opening information. Case ${c.id}.`,
              priority: "high",
              dueDate: addDays(todayIn(ctx.firm.timeZone), 1),
              assigneeId: c.advisorId,
              createdBy: "module:onboarding",
            });
            await ctx.auditLog.append({ actor: "module:onboarding", module: "tasks", action: "task.created", subject: `task:${task.id}`, data: task });
          }
        : undefined,
    });

    // ------------------------------------------------------------ advisor routes
    type AdvisorHandler = (c: OnboardingCase, req: RouteRequest) => Promise<unknown>;
    const advisor = (method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, fn: AdvisorHandler) =>
      ctx.route({
        method,
        path: `/cases/:id${path}`,
        handler: async (req) => {
          const c = await svc.load(req.params.id!);
          const out = await fn(c, req);
          return { body: isCase(out) ? svc.view(out) : out };
        },
      });

    ctx.route({
      method: "GET",
      path: "/cases",
      handler: async ({ query }) => ({ body: await svc.list({ status: query.status, advisorId: query.advisorId }) }),
    });
    ctx.route({
      method: "POST",
      path: "/cases",
      handler: async ({ body, actor }) => ({ status: 201, body: svc.view(await svc.create(parse(S.newCaseInput, body), actor)) }),
    });

    advisor("GET", "", async (c) => c);
    advisor("GET", "/checklist", async (c) => svc.checklist(c));
    advisor("POST", "/cancel", (c, r) => svc.cancel(c, r.actor));

    advisor("POST", "/people", (c, r) => svc.addPerson(c, parse(S.personInput, r.body), r.actor, "advisor"));
    advisor("PATCH", "/people/:personId", (c, r) => svc.updatePerson(c, r.params.personId!, parse(S.personInput, r.body), r.actor, "advisor"));
    advisor("DELETE", "/people/:personId", (c, r) => svc.removePerson(c, r.params.personId!, r.actor));

    advisor("POST", "/accounts", (c, r) => svc.addAccount(c, parse(S.newAccountInput, r.body), r.actor));
    advisor("PATCH", "/accounts/:accountId", (c, r) => svc.updateAccount(c, r.params.accountId!, parse(S.accountPatch, r.body), r.actor, "advisor"));
    advisor("DELETE", "/accounts/:accountId", (c, r) => svc.removeAccount(c, r.params.accountId!, r.actor));

    advisor("PUT", "/profile", (c, r) => svc.setProfile(c, parse(S.profileInput, r.body), r.actor, "advisor"));
    advisor("PUT", "/trusted-contact", (c, r) => svc.setTrustedContact(c, parse(S.trustedContactInput, r.body), r.actor, "advisor"));

    advisor("POST", "/invite", (c, r) => svc.createInvite(c, r.actor));
    advisor("DELETE", "/invite", (c, r) => svc.revokeInvite(c, r.actor));
    advisor("POST", "/return-to-client", (c, r) => svc.returnToClient(c, r.actor));

    advisor("POST", "/agreement", (c, r) => svc.sendAgreement(c, parse(S.sendAgreementInput, r.body), r.actor));
    advisor("POST", "/agreement/refresh", (c, r) => svc.refreshAgreement(c, r.actor));
    advisor("POST", "/agreement/mark-signed", (c, r) => svc.markAgreementSigned(c, r.actor));

    // Contains unmasked SSNs and account numbers. Restrict to ops roles once auth lands.
    advisor("POST", "/packet", (c, r) => svc.generatePacket(c, r.actor));
    advisor("GET", "/selfie", async (c) => {
      if (!c.selfie) throw new HttpError(404, "No selfie on file");
      return { contentType: c.selfie.contentType, dataUrl: `data:${c.selfie.contentType};base64,${c.selfie.data}`, takenAt: c.selfie.takenAt };
    });
    advisor("POST", "/opened", (c, r) => svc.recordOpened(c, parse(S.openedInput, r.body), r.actor));

    // ------------------------------------------------------------ client link routes
    // The token in the URL is the client's credential. Actor is recorded as client:<caseId>.
    type ClientHandler = (c: OnboardingCase, req: RouteRequest, actor: string) => Promise<unknown>;
    const client = (method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, fn: ClientHandler) =>
      ctx.route({
        method,
        path: `/client/:token${path}`,
        handler: async (req) => {
          const c = await svc.loadByToken(req.params.token!);
          const out = await fn(c, req, `client:${c.id}`);
          return { body: isCase(out) ? { ...clientView(svc.view(out)), firm: { name: ctx.firm.name } } : out };
        },
      });

    client("GET", "", async (c) => c);
    client("GET", "/checklist", async (c) => {
      const cl = svc.checklist(c);
      // The agreement is handled separately; don't show it as the client's to-do.
      return { ...cl, items: cl.items.filter((i) => i.section !== "agreement") };
    });
    client("POST", "/people", (c, r, a) => svc.addPerson(c, parse(S.personInput, r.body), a, "client"));
    client("PATCH", "/people/:personId", (c, r, a) => svc.updatePerson(c, r.params.personId!, parse(S.personInput, r.body), a, "client"));
    client("PATCH", "/accounts/:accountId", (c, r, a) => svc.updateAccount(c, r.params.accountId!, parse(S.clientAccountPatch, r.body), a, "client"));
    client("PUT", "/profile", (c, r, a) => svc.setProfile(c, parse(S.profileInput, r.body), a, "client"));
    client("PUT", "/trusted-contact", (c, r, a) => svc.setTrustedContact(c, parse(S.trustedContactInput, r.body), a, "client"));
    client("POST", "/submit", (c, _r, a) => svc.clientSubmit(c, a));
    client("PUT", "/selfie", (c, r, a) => svc.setSelfie(c, parse(S.selfieInput, r.body), a));
    client("DELETE", "/selfie", (c, _r, a) => svc.removeSelfie(c, a));
  },
});

function isCase(x: unknown): x is OnboardingCase {
  return typeof x === "object" && x !== null && "householdName" in x && "people" in x && "status" in x;
}

/** Clients don't see internal fields. */
function clientView(v: ReturnType<OnboardingService["view"]>) {
  const { advisorId: _a, crmHouseholdId: _c, invite: _i, custodianAccountNumbers: _n, ...rest } = v;
  return rest;
}
