import { accountLabel, evaluate, kycPeople, type ChecklistItem } from "@riaos/module-onboarding/requirements";
import type { AccountRecord, OnboardingCase } from "@riaos/module-onboarding/types";
import type { ClientCase } from "./api";

export type StepKind =
  | "welcome"
  | "person-identity"
  | "person-contact"
  | "person-work"
  | "person-id"
  | "account"
  | "profile"
  | "trusted-contact"
  | "review";

export interface Step {
  id: string;
  kind: StepKind;
  group: string;
  title: string;
  /** Short label for the progress rail. */
  label: string;
  personId?: string;
  accountId?: string;
}

/** Which checklist fields each person step owns. */
const PERSON_FIELDS: Record<string, string[]> = {
  "person-identity": ["name", "dateOfBirth", "ssn", "citizenship", "countryOfCitizenship", "maritalStatus"],
  "person-contact": ["email", "phone", "residentialAddress"],
  "person-work": ["employment", "affiliations", "affiliations.finraFirmName", "affiliations.publicCompanySymbols"],
  "person-id": ["governmentId"],
};

export const fullName = (p: { firstName?: string; lastName?: string }) => [p.firstName, p.lastName].filter(Boolean).join(" ");

export function buildSteps(c: ClientCase): Step[] {
  const steps: Step[] = [{ id: "welcome", kind: "welcome", group: "Start", title: "Welcome", label: "Welcome" }];
  const kyc = kycPeople(c as unknown as OnboardingCase);
  const people = c.people.filter((p) => kyc.has(p.id));

  for (const p of people) {
    const name = fullName(p) || "Account holder";
    const group = people.length > 1 ? name : "About you";
    steps.push(
      { id: `${p.id}:identity`, kind: "person-identity", group, title: "Personal details", label: "Personal details", personId: p.id },
      { id: `${p.id}:contact`, kind: "person-contact", group, title: "Contact & address", label: "Contact & address", personId: p.id },
      { id: `${p.id}:work`, kind: "person-work", group, title: "Work & disclosures", label: "Work & disclosures", personId: p.id },
      { id: `${p.id}:id`, kind: "person-id", group, title: "Photo ID", label: "Photo ID", personId: p.id },
    );
  }
  for (const a of c.accounts) {
    const label = accountLabel(a as unknown as AccountRecord);
    steps.push({ id: `acct:${a.id}`, kind: "account", group: "Accounts", title: label, label, accountId: a.id });
  }
  steps.push(
    { id: "profile", kind: "profile", group: "Investing", title: "Your investment profile", label: "Investment profile" },
    { id: "trusted-contact", kind: "trusted-contact", group: "Investing", title: "Trusted contact", label: "Trusted contact" },
    { id: "review", kind: "review", group: "Finish", title: "Review & submit", label: "Review & submit" },
  );
  return steps;
}

/** Checklist items a step is responsible for. */
export function itemsForStep(step: Step, items: ChecklistItem[]): ChecklistItem[] {
  switch (step.kind) {
    case "welcome":
    case "review":
      return [];
    case "account":
      return items.filter((i) => i.section === "accounts" && i.ref === step.accountId && i.field !== "ownerIds");
    case "profile":
      return items.filter((i) => i.section === "profile");
    case "trusted-contact":
      return items.filter((i) => i.section === "trusted-contact");
    default: {
      const fields = PERSON_FIELDS[step.kind]!;
      return items.filter((i) => i.section === "people" && i.ref === step.personId && fields.includes(i.field));
    }
  }
}

const PLACEHOLDER = { cipher: "", last4: "" };

/** Runs the shared checklist against the case with unsaved edits applied. */
export function checkDraft(c: ClientCase, today: string, edit: (draft: OnboardingCase) => void): ChecklistItem[] {
  // Masked values count as "provided" for the checklist, which only checks presence.
  const draft = structuredClone(c) as unknown as OnboardingCase;
  edit(draft);
  return evaluate(draft, { asOf: today, minimumAge: 18 }).items;
}

export { PLACEHOLDER as SEALED_PLACEHOLDER };

/** True once the client has entered anything themselves (drives "Welcome back"). */
export function hasClientProgress(c: ClientCase): boolean {
  return (
    c.people.some((p) => p.ssn || p.dateOfBirth || p.residentialAddress || p.employment || p.governmentId) ||
    c.accounts.some((a) => a.funding || a.beneficiaries.length > 0 || a.jointTenancy) ||
    Object.keys(c.profile).length > 0 ||
    !!c.trustedContact
  );
}

/** Strips "Maria Rivera: " / "Investment profile: " prefixes for inline display. */
export function shortMessage(item: ChecklistItem): string {
  const s = item.message.replace(/^[^:]+:\s*/, "");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function stepStatus(step: Step, items: ChecklistItem[], visited: Set<string>): "done" | "todo" | "attention" {
  if (step.kind === "welcome") return visited.has(step.id) ? "done" : "todo";
  if (step.kind === "review") return "todo";
  // An account isn't done until the client has said how it'll be funded, even though that's only "recommended".
  const mine = itemsForStep(step, items).filter((i) => i.severity === "required" || (step.kind === "account" && i.field === "funding"));
  if (mine.length === 0) return "done";
  return visited.has(step.id) ? "attention" : "todo";
}

export function todayLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
