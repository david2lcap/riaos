import { describe, expect, it } from "vitest";
import { ageOn, evaluate, type OnboardingCase, type PersonRecord } from "../src/index.js";

const sealed = { cipher: "x", last4: "6789" };
const fullPerson = (id: string, over: Partial<PersonRecord> = {}): PersonRecord => ({
  id,
  firstName: "Pat",
  lastName: "Example",
  dateOfBirth: "1970-05-01",
  ssn: sealed,
  email: `${id}@example.com`,
  phone: "555-555-0100",
  residentialAddress: { line1: "1 Main St", city: "Springfield", state: "IL", postalCode: "62701", country: "US" },
  citizenship: "us-citizen",
  maritalStatus: "married",
  employment: { status: "retired" },
  affiliations: { finraOrExchange: false, publicCompanyOfficer: false, politicallyExposed: false },
  governmentId: { type: "drivers-license", number: sealed, issuer: "IL", expirationDate: "2030-01-01" },
  ...over,
});

const baseCase = (over: Partial<OnboardingCase> = {}): OnboardingCase => ({
  id: "c1",
  householdName: "Example",
  advisorId: "a1",
  custodian: "schwab",
  status: "collecting",
  people: [fullPerson("p1")],
  accounts: [{ id: "acct1", type: "individual", ownerIds: ["p1"], beneficiaries: [], funding: { method: "ach" } }],
  profile: {
    objective: "growth",
    riskTolerance: "moderate",
    timeHorizon: "over-10-years",
    liquidityNeeds: "low",
    investmentExperience: "good",
    annualIncome: 150000,
    netWorth: 2000000,
    liquidNetWorth: 1200000,
    sourceOfFunds: ["savings"],
  },
  trustedContact: { declined: true },
  agreement: { status: "not-sent" },
  createdAt: "",
  updatedAt: "",
  ...over,
});

const opts = { asOf: "2026-12-03", minimumAge: 18 };
const required = (c: OnboardingCase) => evaluate(c, opts).items.filter((i) => i.severity === "required").map((i) => i.field);

describe("onboarding checklist", () => {
  it("a complete case only waits on the agreement", () => {
    const r = evaluate(baseCase(), opts);
    expect(r.informationComplete).toBe(true);
    expect(r.readyToOpen).toBe(false);
    expect(required(baseCase())).toEqual(["agreement"]);
    expect(evaluate(baseCase({ agreement: { status: "signed" } }), opts).readyToOpen).toBe(true);
  });

  it("an empty case lists accounts, profile and trusted contact", () => {
    const r = required(baseCase({ people: [], accounts: [], profile: {}, trustedContact: undefined }));
    expect(r).toContain("accounts");
    expect(r).toContain("riskTolerance");
    expect(r).toContain("sourceOfFunds");
    expect(r).toContain("trustedContact");
  });

  it("only requires KYC for owners and trustees", () => {
    const c = baseCase({ people: [fullPerson("p1"), { id: "p2", firstName: "Kid" }] });
    expect(evaluate(c, opts).informationComplete).toBe(true);
  });

  it("flags minors, PO boxes, expired IDs and missing employer details", () => {
    const c = baseCase({
      people: [
        fullPerson("p1", {
          dateOfBirth: "2010-01-01",
          residentialAddress: { line1: "P.O. Box 12", city: "X", state: "IL", postalCode: "1", country: "US" },
          governmentId: { type: "passport", number: sealed, issuer: "US", expirationDate: "2025-01-01" },
          employment: { status: "employed" },
        }),
      ],
    });
    const msgs = evaluate(c, opts).items.map((i) => i.message);
    expect(msgs).toContain("Pat Example: must be at least 18 to own an account");
    expect(msgs.some((m) => m.includes("can't be a PO box"))).toBe(true);
    expect(msgs).toContain("Pat Example: government ID has expired");
    expect(msgs).toContain("Pat Example: employer and occupation");
  });

  it("requires affiliation details when a box is checked", () => {
    const c = baseCase({ people: [fullPerson("p1", { affiliations: { finraOrExchange: true, publicCompanyOfficer: true, politicallyExposed: false } })] });
    expect(required(c)).toEqual(expect.arrayContaining(["affiliations.finraFirmName", "affiliations.publicCompanySymbols"]));
  });

  it("enforces joint ownership and tenancy", () => {
    const c = baseCase({ accounts: [{ id: "j", type: "joint", ownerIds: ["p1"], beneficiaries: [] }] });
    expect(required(c)).toEqual(expect.arrayContaining(["ownerIds", "jointTenancy"]));
  });

  it("requires trust details and KYC for trustees", () => {
    const c = baseCase({
      people: [fullPerson("p1"), { id: "t1", firstName: "Terry" }],
      accounts: [{ id: "t", type: "trust", ownerIds: [], beneficiaries: [], trust: { trusteeIds: ["t1"] } }],
    });
    const r = required(c);
    expect(r).toEqual(expect.arrayContaining(["trust.name", "trust.tin", "trust.dateEstablished", "trust.revocable", "trust.governingState", "ssn", "dateOfBirth"]));
  });

  it("beneficiary shares must total 100% per designation; IRAs without one get a recommendation", () => {
    const ira = (beneficiaries: OnboardingCase["accounts"][0]["beneficiaries"]) =>
      baseCase({ accounts: [{ id: "i", type: "roth-ira", ownerIds: ["p1"], beneficiaries, funding: { method: "ach" } }] });
    const b = (designation: "primary" | "contingent", percentage: number) => ({ id: `${designation}${percentage}`, designation, kind: "person" as const, name: "B", dateOfBirth: "2000-01-01", percentage });

    expect(evaluate(ira([]), opts).items.find((i) => i.field === "beneficiaries")?.severity).toBe("recommended");
    expect(evaluate(ira([b("primary", 60), b("primary", 30)]), opts).items.map((i) => i.message)).toContain(
      "roth-ira: primary beneficiary shares add up to 90%, not 100%",
    );
    expect(required(ira([b("primary", 60), b("primary", 40), b("contingent", 100)]))).toEqual(["agreement"]);
  });

  it("transfers need the source firm and account", () => {
    const c = baseCase({ accounts: [{ id: "a", type: "individual", ownerIds: ["p1"], beneficiaries: [], funding: { method: "acat-transfer" } }] });
    expect(required(c)).toEqual(expect.arrayContaining(["funding.fromFirm", "funding.fromAccountNumber", "funding.transferType"]));
  });

  it("liquid net worth can't exceed net worth", () => {
    expect(required(baseCase({ profile: { ...baseCase().profile, liquidNetWorth: 3_000_000 } }))).toContain("liquidNetWorth");
  });

  it("computes age correctly around birthdays", () => {
    expect(ageOn("2008-12-03", "2026-12-03")).toBe(18);
    expect(ageOn("2008-12-04", "2026-12-03")).toBe(17);
  });
});
