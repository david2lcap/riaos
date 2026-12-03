import { IRA_TYPES, type AccountRecord, type OnboardingCase, type PersonRecord } from "./types.js";

/**
 * The onboarding checklist: what's still missing before accounts can be opened.
 *
 * Based on the information custodians (Schwab first) typically require for new
 * advisory accounts: customer identification (USA PATRIOT Act CIP), suitability
 * profile, FINRA 4512 trusted contact, regulatory affiliations, beneficiaries and
 * trust certification. Verify against the custodian's current forms before relying on it.
 */
export interface ChecklistItem {
  /** required items block opening; recommended items don't. */
  severity: "required" | "recommended";
  section: "people" | "accounts" | "profile" | "trusted-contact" | "agreement";
  /** Person or account id the item is about. */
  ref?: string;
  field: string;
  message: string;
}

export interface Checklist {
  /** No required items outstanding in the client information (agreement not included). */
  informationComplete: boolean;
  /** Information complete and agreement signed: ready to open. */
  readyToOpen: boolean;
  items: ChecklistItem[];
  /** Outstanding item counts. */
  outstanding: { required: number; recommended: number };
}

export interface ChecklistOptions {
  /** ISO date used for age and ID-expiration checks. */
  asOf: string;
  minimumAge: number;
}

const PO_BOX = /\b(p\.?\s*o\.?\s*box|post\s+office\s+box)\b/i;

export function personLabel(p: PersonRecord): string {
  return [p.firstName, p.lastName].filter(Boolean).join(" ") || "Unnamed person";
}

export function accountLabel(a: AccountRecord): string {
  return a.nickname ?? a.type;
}

export function ageOn(dateOfBirth: string, asOf: string): number {
  const [by, bm, bd] = dateOfBirth.split("-").map(Number) as [number, number, number];
  const [y, m, d] = asOf.split("-").map(Number) as [number, number, number];
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

/** People who need full customer identification: account owners and trustees. */
export function kycPeople(c: OnboardingCase): Set<string> {
  const ids = new Set<string>();
  for (const a of c.accounts) {
    a.ownerIds.forEach((id) => ids.add(id));
    a.trust?.trusteeIds.forEach((id) => ids.add(id));
  }
  return ids;
}

export function evaluate(c: OnboardingCase, opts: ChecklistOptions): Checklist {
  const items: ChecklistItem[] = [];
  const req = (section: ChecklistItem["section"], field: string, message: string, ref?: string) =>
    items.push({ severity: "required", section, field, message, ref });
  const rec = (section: ChecklistItem["section"], field: string, message: string, ref?: string) =>
    items.push({ severity: "recommended", section, field, message, ref });

  // ---- Accounts
  if (c.accounts.length === 0) req("accounts", "accounts", "Add at least one account to open");
  const personIds = new Set(c.people.map((p) => p.id));

  for (const a of c.accounts) {
    const label = accountLabel(a);
    const unknown = [...a.ownerIds, ...(a.trust?.trusteeIds ?? [])].filter((id) => !personIds.has(id));
    if (unknown.length) req("accounts", "ownerIds", `${label}: references people not on this case`, a.id);

    if (a.type === "joint") {
      if (a.ownerIds.length < 2) req("accounts", "ownerIds", `${label}: joint accounts need at least two owners`, a.id);
      if (!a.jointTenancy) req("accounts", "jointTenancy", `${label}: choose how the joint account is held (e.g. JTWROS)`, a.id);
    } else if (a.type === "trust") {
      const t = a.trust;
      if (!t) req("accounts", "trust", `${label}: trust details are missing`, a.id);
      else {
        if (!t.name) req("accounts", "trust.name", `${label}: trust name`, a.id);
        if (!t.dateEstablished) req("accounts", "trust.dateEstablished", `${label}: date the trust was established`, a.id);
        if (!t.tin) req("accounts", "trust.tin", `${label}: trust tax ID (EIN, or grantor SSN for a revocable trust)`, a.id);
        if (t.trusteeIds.length === 0) req("accounts", "trust.trusteeIds", `${label}: at least one trustee`, a.id);
        if (t.revocable === undefined) req("accounts", "trust.revocable", `${label}: is the trust revocable?`, a.id);
        if (!t.governingState) req("accounts", "trust.governingState", `${label}: state whose law governs the trust`, a.id);
      }
    } else if (a.ownerIds.length !== 1) {
      req("accounts", "ownerIds", `${label}: needs exactly one owner`, a.id);
    }

    if (IRA_TYPES.includes(a.type)) {
      const primaries = a.beneficiaries.filter((b) => b.designation === "primary");
      if (primaries.length === 0) rec("accounts", "beneficiaries", `${label}: no primary beneficiary named`, a.id);
    }
    for (const designation of ["primary", "contingent"] as const) {
      const group = a.beneficiaries.filter((b) => b.designation === designation);
      const total = group.reduce((s, b) => s + b.percentage, 0);
      if (group.length > 0 && total !== 100) {
        req("accounts", "beneficiaries", `${label}: ${designation} beneficiary shares add up to ${total}%, not 100%`, a.id);
      }
    }
    for (const b of a.beneficiaries) {
      if (b.kind === "person" && !b.dateOfBirth) rec("accounts", "beneficiaries.dateOfBirth", `${label}: date of birth for beneficiary ${b.name}`, a.id);
    }

    const f = a.funding;
    if (!f) rec("accounts", "funding", `${label}: how will the account be funded?`, a.id);
    else if (f.method === "acat-transfer" || f.method === "rollover") {
      if (!f.fromFirm) req("accounts", "funding.fromFirm", `${label}: firm the assets are coming from`, a.id);
      if (!f.fromAccountNumber) req("accounts", "funding.fromAccountNumber", `${label}: account number at the other firm`, a.id);
      if (f.method === "acat-transfer" && !f.transferType) req("accounts", "funding.transferType", `${label}: full or partial transfer?`, a.id);
      rec("accounts", "funding.statement", `${label}: upload a recent statement from ${f.fromFirm ?? "the other firm"} (needed for the transfer)`, a.id);
    }
  }

  // ---- People (owners and trustees)
  const needed = kycPeople(c);
  for (const p of c.people.filter((p) => needed.has(p.id))) {
    const who = personLabel(p);
    const r = (field: string, msg: string) => req("people", field, `${who}: ${msg}`, p.id);
    if (!p.firstName || !p.lastName) r("name", "full legal name");
    if (!p.dateOfBirth) r("dateOfBirth", "date of birth");
    else if (ageOn(p.dateOfBirth, opts.asOf) < opts.minimumAge) r("dateOfBirth", `must be at least ${opts.minimumAge} to own an account`);
    if (!p.ssn) r("ssn", "Social Security number");
    if (!p.email) r("email", "email address");
    if (!p.phone) r("phone", "phone number");
    if (!p.residentialAddress) r("residentialAddress", "residential address");
    else if (PO_BOX.test(`${p.residentialAddress.line1} ${p.residentialAddress.line2 ?? ""}`))
      r("residentialAddress", "residential address can't be a PO box (add it as a mailing address instead)");
    if (!p.citizenship) r("citizenship", "citizenship");
    else if (p.citizenship !== "us-citizen" && !p.countryOfCitizenship) r("countryOfCitizenship", "country of citizenship");
    if (!p.maritalStatus) rec("people", "maritalStatus", `${who}: marital status`, p.id);
    if (!p.employment) r("employment", "employment status");
    else if ((p.employment.status === "employed" || p.employment.status === "self-employed") && (!p.employment.employer || !p.employment.occupation))
      r("employment", "employer and occupation");
    if (!p.affiliations) r("affiliations", "answer the FINRA / public company / political exposure questions");
    else {
      if (p.affiliations.finraOrExchange && !p.affiliations.finraFirmName) r("affiliations.finraFirmName", "name of the FINRA member firm or exchange");
      if (p.affiliations.publicCompanyOfficer && !p.affiliations.publicCompanySymbols?.length) r("affiliations.publicCompanySymbols", "ticker of the public company");
    }
    if (!p.governmentId) r("governmentId", "driver's license, passport or state ID");
    else if (p.governmentId.expirationDate < opts.asOf) r("governmentId", "government ID has expired");
  }

  // ---- Investment profile
  const pr = c.profile;
  const profileFields: [keyof typeof pr, string][] = [
    ["objective", "investment objective"],
    ["riskTolerance", "risk tolerance"],
    ["timeHorizon", "time horizon"],
    ["liquidityNeeds", "liquidity needs"],
    ["investmentExperience", "investment experience"],
    ["annualIncome", "annual income"],
    ["netWorth", "net worth"],
    ["liquidNetWorth", "liquid net worth"],
  ];
  for (const [k, label] of profileFields) if (pr[k] === undefined) req("profile", k, `Investment profile: ${label}`);
  if (!pr.sourceOfFunds?.length) req("profile", "sourceOfFunds", "Investment profile: source of funds");
  if (pr.liquidNetWorth !== undefined && pr.netWorth !== undefined && pr.liquidNetWorth > pr.netWorth)
    req("profile", "liquidNetWorth", "Investment profile: liquid net worth can't be more than net worth");

  // ---- Trusted contact (FINRA 4512)
  if (!c.trustedContact) req("trusted-contact", "trustedContact", "Name a trusted contact person, or decline");

  const informationComplete = !items.some((i) => i.severity === "required");

  // ---- Agreement
  if (c.agreement.status !== "signed") {
    req("agreement", "agreement", c.agreement.status === "sent" ? "Investment management agreement is out for signature" : "Investment management agreement not yet signed");
  }

  const required = items.filter((i) => i.severity === "required").length;
  return {
    informationComplete,
    readyToOpen: informationComplete && c.agreement.status === "signed",
    items,
    outstanding: { required, recommended: items.length - required },
  };
}
