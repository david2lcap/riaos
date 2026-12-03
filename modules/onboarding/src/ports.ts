import type { AccountRecord, AgreementStatus, InvestmentProfile, OnboardingCase, PersonRecord, TrustedContact } from "./types.js";

/** `onboarding.store`: where cases live. */
export interface OnboardingStore {
  insert(c: OnboardingCase): Promise<void>;
  get(id: string): Promise<OnboardingCase | undefined>;
  findByInviteHash(hash: string): Promise<OnboardingCase | undefined>;
  list(filter?: { status?: string; advisorId?: string }): Promise<OnboardingCase[]>;
  save(c: OnboardingCase): Promise<void>;
}

export interface AgreementRequest {
  caseId: string;
  householdName: string;
  templateId: string;
  feeSchedule?: string;
  signers: { personId: string; name: string; email: string }[];
  firmSigner?: { name: string; email: string };
  /** Merge fields for the agreement template. */
  fields: Record<string, string>;
}

/**
 * `onboarding.agreement`: sends the investment management agreement for signature.
 * Providers: manual (signed outside RIAos, advisor records it), docusign (planned).
 */
export interface AgreementSigner {
  send(req: AgreementRequest): Promise<{ envelopeId: string }>;
  status(envelopeId: string): Promise<AgreementStatus>;
  /** Only for providers where signing happens outside RIAos. */
  markSigned?(envelopeId: string): Promise<void>;
}

/** Case data with sensitive values decrypted. Only ever passed to the custodian port. */
export type RevealedCase = OnboardingCase<string>;

export interface OpeningPacket {
  custodian: string;
  caseId: string;
  householdName: string;
  generatedAt: string;
  accounts: {
    accountId: string;
    registration: string;
    owners: PersonRecord<string>[];
    trustees: PersonRecord<string>[];
    jointTenancy?: string;
    trust?: AccountRecord<string>["trust"];
    beneficiaries: AccountRecord<string>["beneficiaries"];
    funding?: AccountRecord<string>["funding"];
    /** Custodian paperwork this account needs. */
    paperwork: string[];
  }[];
  investmentProfile: Partial<InvestmentProfile>;
  trustedContact?: TrustedContact;
  agreement: { signedAt?: string; feeSchedule?: string };
  notes: string[];
}

/**
 * `onboarding.custodian`: turns a ready case into what the custodian needs.
 * Providers: schwab-packet (structured packet for ops to key into Schwab Advisor
 * Center); schwab-api (planned, direct digital account open).
 */
export interface AccountOpening {
  buildPacket(c: RevealedCase): Promise<OpeningPacket>;
}
