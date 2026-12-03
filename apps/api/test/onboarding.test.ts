import type { Logger } from "@riaos/core";
import { FieldCipher } from "@riaos/module-onboarding";
import { describe, expect, it } from "vitest";
import config from "../../../riaos.config.js";
import { allModules, buildServer } from "../src/index.js";

const quiet: Logger = { info() {}, warn() {}, error() {} };
const key = FieldCipher.generateKey();
const ADVISOR = { "x-riaos-user": "advisor-1" };

async function setup() {
  const { app, kernel } = await buildServer({ config, modules: allModules, logger: quiet, secrets: (n) => (n === "RIAOS_FIELD_KEY" ? key : undefined) });
  const call = async (method: string, url: string, payload?: unknown, headers: Record<string, string> = ADVISOR) => {
    const res = await app.inject({ method: method as "GET", url, payload: payload as object, headers });
    return { status: res.statusCode, body: res.body ? res.json() : null, raw: res.body };
  };
  return { app, kernel, call };
}

const person = (first: string, ssn: string) => ({
  firstName: first,
  lastName: "Rivera",
  dateOfBirth: "1968-04-12",
  ssn,
  phone: "312-555-0142",
  residentialAddress: { line1: "400 Lake Shore Dr", city: "Chicago", state: "IL", postalCode: "60611" },
  citizenship: "us-citizen",
  maritalStatus: "married",
  employment: { status: "employed", employer: "Acme Corp", occupation: "Engineer" },
  affiliations: { finraOrExchange: false, publicCompanyOfficer: false, politicallyExposed: false },
  governmentId: { type: "drivers-license", number: "R1234567", issuer: "IL", expirationDate: "2029-04-12" },
});

describe("onboarding: advisor → client link → agreement → Schwab packet", () => {
  it("runs the full flow and never leaks sensitive values", async () => {
    const { app, kernel, call } = await setup();

    // Advisor opens a case and sets up who and what.
    const created = await call("POST", "/api/onboarding/cases", { householdName: "Rivera Household" });
    expect(created.status).toBe(201);
    const id = created.body.id;
    const base = `/api/onboarding/cases/${id}`;

    const maria = (await call("POST", `${base}/people`, { firstName: "Maria", lastName: "Rivera", email: "maria@example.com" })).body.people[0];
    const sam = (await call("POST", `${base}/people`, { firstName: "Sam", lastName: "Rivera", email: "sam@example.com" })).body.people[1];
    const joint = (await call("POST", `${base}/accounts`, { type: "joint", nickname: "Joint brokerage", ownerIds: [maria.id, sam.id] })).body.accounts[0];
    const roth = (await call("POST", `${base}/accounts`, { type: "roth-ira", nickname: "Maria Roth", ownerIds: [maria.id] })).body.accounts[1];

    expect((await call("POST", `${base}/accounts`, { type: "individual", ownerIds: ["nobody"] })).status).toBe(400);
    expect((await call("POST", `${base}/agreement`, {})).status).toBe(409); // info incomplete

    // Invite the client.
    const invite = await call("POST", `${base}/invite`);
    expect(invite.body.token).toBeTypeOf("string");
    const cl = `/api/onboarding/client/${invite.body.token}`;
    const asClient = (m: string, path: string, body?: unknown) => call(m, `${cl}${path}`, body, {});

    const clientView = await asClient("GET", "");
    expect(clientView.body.householdName).toBe("Rivera Household");
    expect(clientView.body.advisorId).toBeUndefined();
    expect((await call("GET", "/api/onboarding/client/not-a-real-token", undefined, {})).status).toBe(404);

    const early = await asClient("POST", "/submit");
    expect(early.status).toBe(409);
    expect(early.body.details.length).toBeGreaterThan(5);

    // Client fills everything in.
    expect((await asClient("PATCH", `/people/${maria.id}`, { ...person("Maria", "123-45-6789") })).status).toBe(200);
    expect((await asClient("PATCH", `/people/${sam.id}`, { ...person("Sam", "234-56-7890"), ssn: "000-12-3456" })).status).toBe(400);
    await asClient("PATCH", `/people/${sam.id}`, person("Sam", "234-56-7890"));
    await asClient("PUT", "/profile", {
      objective: "growth-and-income",
      riskTolerance: "moderate",
      timeHorizon: "6-10-years",
      liquidityNeeds: "low",
      investmentExperience: "good",
      annualIncome: 280000,
      netWorth: 3100000,
      liquidNetWorth: 1900000,
      sourceOfFunds: ["employment-income", "savings"],
    });
    await asClient("PUT", "/trusted-contact", { declined: false, name: "Ana Rivera", relationship: "sister", phone: "312-555-0199" });
    await asClient("PATCH", `/accounts/${joint.id}`, {
      jointTenancy: "jtwros",
      funding: { method: "acat-transfer", fromFirm: "Fidelity", fromAccountNumber: "Z12345678", transferType: "full" },
    });
    expect((await asClient("PATCH", `/accounts/${roth.id}`, { type: "individual" })).status).toBe(400); // clients can't change account type

    const bad = await asClient("PATCH", `/accounts/${roth.id}`, {
      beneficiaries: [
        { designation: "primary", name: "Sam Rivera", relationship: "spouse", percentage: 60 },
        { designation: "primary", name: "Leo Rivera", relationship: "son", percentage: 30 },
      ],
      funding: { method: "ach" },
    });
    expect(bad.status).toBe(200);
    expect((await asClient("GET", "/checklist")).body.items.map((i: { message: string }) => i.message)).toContain(
      "Maria Roth: primary beneficiary shares add up to 90%, not 100%",
    );
    await asClient("PATCH", `/accounts/${roth.id}`, {
      beneficiaries: [
        { designation: "primary", name: "Sam Rivera", relationship: "spouse", dateOfBirth: "1967-02-02", percentage: 100 },
        { designation: "contingent", name: "Leo Rivera", relationship: "son", dateOfBirth: "2001-09-09", percentage: 100 },
      ],
    });

    // Sensitive values are masked in every response and absent from the audit trail.
    const advisorView = await call("GET", base);
    expect(advisorView.body.people[0].ssn).toEqual({ provided: true, last4: "6789" });
    expect(advisorView.body.accounts[0].funding.fromAccountNumber).toEqual({ provided: true, last4: "5678" });
    const auditRaw = JSON.stringify(await kernel.auditLog.list());
    for (const secret of ["123456789", "234567890", "Z12345678", "R1234567"]) {
      expect(advisorView.raw).not.toContain(secret);
      expect(auditRaw).not.toContain(secret);
    }

    // Client submits → advisor gets a review task.
    const submitted = await asClient("POST", "/submit");
    expect(submitted.status).toBe(200);
    expect(submitted.body.status).toBe("in-review");
    const tasks = (await call("GET", "/api/tasks?assigneeId=advisor-1")).body;
    expect(tasks.map((t: { title: string }) => t.title)).toContain("Review onboarding: Rivera Household");
    expect((await asClient("PUT", "/trusted-contact", { declined: true })).status).toBe(409); // locked after submit

    // Agreement.
    const sent = await call("POST", `${base}/agreement`, { feeSchedule: "Standard tiered 1.00%" });
    expect(sent.body).toMatchObject({ status: "agreement-out", agreement: { status: "sent", provider: "manual" } });
    expect((await call("POST", `${base}/packet`)).status).toBe(409); // not signed yet
    const signed = await call("POST", `${base}/agreement/mark-signed`);
    expect(signed.body.status).toBe("ready-to-open");

    // Opening packet: the one place full values appear.
    const packet = await call("POST", `${base}/packet`);
    expect(packet.status).toBe(200);
    const jointPacket = packet.body.accounts.find((a: { accountId: string }) => a.accountId === joint.id);
    expect(jointPacket.owners.map((o: { ssn: string }) => o.ssn)).toEqual(["123456789", "234567890"]);
    expect(jointPacket.funding.fromAccountNumber).toBe("Z12345678");
    expect(jointPacket.paperwork.some((p: string) => p.includes("ACAT") && p.includes("Fidelity"))).toBe(true);
    expect(packet.body.accounts.find((a: { accountId: string }) => a.accountId === roth.id).paperwork).toContain("IRA beneficiary designation");

    // Accounts opened.
    expect((await call("POST", `${base}/opened`, { custodianAccountNumbers: { [joint.id]: "1234-5678" } })).status).toBe(400);
    const done = await call("POST", `${base}/opened`, { custodianAccountNumbers: { [joint.id]: "1234-5678", [roth.id]: "8765-4321" } });
    expect(done.body.status).toBe("complete");
    expect((await asClient("GET", "")).status).toBe(404); // link dies when the case completes

    const actions = (await kernel.auditLog.list({ subject: `onboarding-case:${id}` })).map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["case.created", "invite.created", "case.client-submitted", "agreement.sent", "agreement.signed", "packet.generated", "case.completed"]));
    expect((await kernel.auditLog.list({ actor: `client:${id}` })).length).toBeGreaterThan(5);
    expect(await kernel.auditLog.verify()).toBeNull();
    await app.close();
  });

  it("guards edits and removals", async () => {
    const { app, call } = await setup();
    const id = (await call("POST", "/api/onboarding/cases", { householdName: "Lee" })).body.id;
    const base = `/api/onboarding/cases/${id}`;
    const p = (await call("POST", `${base}/people`, { firstName: "Jo", lastName: "Lee" })).body.people[0];
    await call("POST", `${base}/accounts`, { type: "individual", ownerIds: [p.id] });
    expect((await call("DELETE", `${base}/people/${p.id}`)).status).toBe(409);
    expect((await call("POST", `${base}/people`, { firstName: "X", unknownField: 1 })).status).toBe(400);
    expect((await call("POST", `${base}/cancel`)).body.status).toBe("cancelled");
    expect((await call("POST", `${base}/people`, { firstName: "Y" })).status).toBe(409);
    expect((await call("GET", "/api/onboarding/cases/nope")).status).toBe(404);
    await app.close();
  });

  it("revoked invite links stop working", async () => {
    const { app, call } = await setup();
    const id = (await call("POST", "/api/onboarding/cases", { householdName: "Kim" })).body.id;
    const { token } = (await call("POST", `/api/onboarding/cases/${id}/invite`)).body;
    expect((await call("GET", `/api/onboarding/client/${token}`, undefined, {})).status).toBe(200);
    await call("DELETE", `/api/onboarding/cases/${id}/invite`);
    expect((await call("GET", `/api/onboarding/client/${token}`, undefined, {})).status).toBe(404);
    await app.close();
  });

  it("selfie: validates, masks in views, survives submit, readable by advisor", async () => {
    const { app, call } = await setup();
    const id = (await call("POST", "/api/onboarding/cases", { householdName: "Patel" })).body.id;
    const { token } = (await call("POST", `/api/onboarding/cases/${id}/invite`)).body;
    const cl = `/api/onboarding/client/${token}`;
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

    expect((await call("PUT", `${cl}/selfie`, { image: "data:text/html;base64,PHNjcmlwdD4=" }, {})).status).toBe(400);
    expect((await call("PUT", `${cl}/selfie`, { image: `data:image/jpeg;base64,${"A".repeat(1_380_000)}` }, {})).status).toBe(413);
    const saved = await call("PUT", `${cl}/selfie`, { image: png }, {});
    expect(saved.status).toBe(200);
    expect(saved.body.selfie).toMatchObject({ provided: true });
    expect(saved.raw).not.toContain("iVBORw0KGgo");
    expect(saved.body.firm).toEqual({ name: "Your Firm" });

    const adv = await call("GET", `/api/onboarding/cases/${id}/selfie`);
    expect(adv.body.dataUrl).toBe(png);
    expect((await call("DELETE", `${cl}/selfie`, undefined, {})).body.selfie).toBeUndefined();
    await app.close();
  });

  it("clients can't change account type, owners or trustees", async () => {
    const { app, call } = await setup();
    const id = (await call("POST", "/api/onboarding/cases", { householdName: "Trust" })).body.id;
    const base = `/api/onboarding/cases/${id}`;
    const t = (await call("POST", `${base}/people`, { firstName: "Tom", lastName: "Trustee" })).body.people[0];
    const x = (await call("POST", `${base}/people`, { firstName: "Eve", lastName: "Else" })).body.people[1];
    const acct = (await call("POST", `${base}/accounts`, { type: "trust", trust: { trusteeIds: [t.id] } })).body.accounts[0];
    const { token } = (await call("POST", `${base}/invite`)).body;
    const cl = `/api/onboarding/client/${token}`;

    const r = await call("PATCH", `${cl}/accounts/${acct.id}`, { trust: { name: "The Trust", trusteeIds: [x.id] } }, {});
    expect(r.status).toBe(200);
    expect(r.body.accounts[0].trust).toMatchObject({ name: "The Trust", trusteeIds: [t.id] });
    expect((await call("PATCH", `${cl}/accounts/${acct.id}`, { ownerIds: [x.id] }, {})).status).toBe(400);
    await app.close();
  });

  it("advisor list carries progress, filters by advisor, and /api/firm answers", async () => {
    const { app, call } = await setup();
    const id = (await call("POST", "/api/onboarding/cases", { householdName: "Progress" })).body.id;
    await call("POST", "/api/onboarding/cases", { householdName: "Someone else's" }, { "x-riaos-user": "advisor-2" });
    await call("POST", `/api/onboarding/cases/${id}/people`, { firstName: "Pat", lastName: "Doe" });

    const mine = (await call("GET", "/api/onboarding/cases?advisorId=advisor-1")).body;
    expect(mine.map((c: { householdName: string }) => c.householdName)).toEqual(["Progress"]);
    expect(mine[0].progress).toMatchObject({ informationComplete: false, readyToOpen: false });
    expect(mine[0].progress.outstanding.required).toBeGreaterThan(0);
    expect(mine[0].invite).toBeUndefined();
    expect((await call("GET", "/api/onboarding/cases")).body).toHaveLength(2);

    const firm = await call("GET", "/api/firm");
    expect(firm.status).toBe(200);
    expect(typeof firm.body.name).toBe("string");
    await app.close();
  });
});
