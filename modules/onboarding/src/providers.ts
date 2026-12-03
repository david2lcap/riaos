import { randomUUID } from "node:crypto";
import { IRA_TYPES, type AgreementStatus, type OnboardingCase } from "./types.js";
import type { AccountOpening, AgreementRequest, AgreementSigner, OnboardingStore, OpeningPacket, RevealedCase } from "./ports.js";

export class MemoryOnboardingStore implements OnboardingStore {
  private cases = new Map<string, OnboardingCase>();

  async insert(c: OnboardingCase) {
    if (this.cases.has(c.id)) throw new Error(`Case ${c.id} already exists`);
    this.cases.set(c.id, structuredClone(c));
  }
  async get(id: string) {
    const c = this.cases.get(id);
    return c && structuredClone(c);
  }
  async findByInviteHash(hash: string) {
    for (const c of this.cases.values()) if (c.invite?.tokenHash === hash) return structuredClone(c);
    return undefined;
  }
  async list(f: { status?: string; advisorId?: string } = {}) {
    return [...this.cases.values()]
      .filter((c) => (!f.status || c.status === f.status) && (!f.advisorId || c.advisorId === f.advisorId))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((c) => structuredClone(c));
  }
  async save(c: OnboardingCase) {
    if (!this.cases.has(c.id)) throw new Error(`Case ${c.id} not found`);
    this.cases.set(c.id, structuredClone(c));
  }
}

/**
 * Agreement signed outside RIAos (in person, PDF by email, custodian e-sign).
 * The advisor records the signature; the audit log captures who did and when.
 */
export class ManualAgreementSigner implements AgreementSigner {
  private envelopes = new Map<string, AgreementStatus>();

  async send(_req: AgreementRequest) {
    const envelopeId = `manual-${randomUUID()}`;
    this.envelopes.set(envelopeId, "sent");
    return { envelopeId };
  }
  async status(envelopeId: string) {
    return this.envelopes.get(envelopeId) ?? "voided";
  }
  async markSigned(envelopeId: string) {
    if (!this.envelopes.has(envelopeId)) throw new Error("Unknown envelope");
    this.envelopes.set(envelopeId, "signed");
  }
}

const REGISTRATION: Record<string, string> = {
  individual: "Individual brokerage",
  joint: "Joint brokerage",
  "traditional-ira": "Traditional IRA",
  "roth-ira": "Roth IRA",
  "rollover-ira": "Rollover IRA",
  "sep-ira": "SEP IRA",
  trust: "Trust",
};

/**
 * Builds a structured opening packet for Schwab. Ops uses it to open the accounts
 * in Schwab Advisor Center (or to pre-fill Schwab's digital account open).
 * Paperwork names are descriptive; confirm them against Schwab's current forms.
 */
export class SchwabPacketBuilder implements AccountOpening {
  async buildPacket(c: RevealedCase): Promise<OpeningPacket> {
    const person = (id: string) => c.people.find((p) => p.id === id)!;
    const notes: string[] = [];

    const accounts = c.accounts.map((a) => {
      const paperwork = [`Schwab account application — ${REGISTRATION[a.type]}`];
      if (IRA_TYPES.includes(a.type)) paperwork.push("IRA beneficiary designation");
      if (a.type === "trust") paperwork.push("Certification of trust (signed by all trustees)");
      if (a.funding?.method === "acat-transfer")
        paperwork.push(`Transfer of assets (ACAT) from ${a.funding.fromFirm} — ${a.funding.transferType ?? "full"} transfer`);
      if (a.funding?.method === "rollover")
        paperwork.push(`Rollover from ${a.funding.fromFirm}: client requests distribution from the plan; check whether it's a direct rollover`);
      if (a.funding?.method === "ach") paperwork.push("Bank link (MoneyLink) authorization");
      paperwork.push("Advisor trading and fee-payment authorization (part of the application)");

      return {
        accountId: a.id,
        registration: REGISTRATION[a.type] ?? a.type,
        owners: a.ownerIds.map(person),
        trustees: (a.trust?.trusteeIds ?? []).map(person),
        jointTenancy: a.jointTenancy,
        trust: a.trust,
        beneficiaries: a.beneficiaries,
        funding: a.funding,
        paperwork,
      };
    });

    if (c.people.some((p) => p.affiliations?.finraOrExchange))
      notes.push("An account holder is affiliated with a FINRA member or exchange: the employer may need a 407 letter and duplicate statements.");
    if (c.people.some((p) => p.affiliations?.politicallyExposed))
      notes.push("An account holder is politically exposed: expect enhanced due diligence from Schwab.");
    if (c.trustedContact?.declined) notes.push("Client declined to name a trusted contact.");

    return {
      custodian: "schwab",
      caseId: c.id,
      householdName: c.householdName,
      generatedAt: new Date().toISOString(),
      accounts,
      investmentProfile: c.profile,
      trustedContact: c.trustedContact,
      agreement: { signedAt: c.agreement.signedAt, feeSchedule: c.agreement.feeSchedule },
      notes,
    };
  }
}
