/**
 * Onboarding domain types.
 *
 * Everything is optional at the field level because clients fill the intake in
 * over several sittings. Completeness is decided by the checklist
 * (requirements.ts), not by the types.
 */

/** A sensitive value (SSN, TIN, ID number, account number) encrypted at rest. */
export interface SealedValue {
  cipher: string;
  last4: string;
}

/** How a sealed value is shown in API responses. */
export interface MaskedValue {
  provided: true;
  last4: string;
}

export interface Address {
  line1: string;
  line2?: string;
  city: string;
  /** Two-letter state code for US addresses. */
  state: string;
  postalCode: string;
  country: string;
}

export type Citizenship = "us-citizen" | "us-resident-alien" | "non-resident-alien";
export type MaritalStatus = "single" | "married" | "divorced" | "widowed" | "domestic-partner";
export type EmploymentStatus = "employed" | "self-employed" | "retired" | "unemployed" | "student" | "homemaker";

export interface Employment {
  status: EmploymentStatus;
  employer?: string;
  occupation?: string;
}

/** Regulatory disclosures custodians ask of every account holder. */
export interface Affiliations {
  /** Employed by or associated with a FINRA member firm or securities exchange. */
  finraOrExchange: boolean;
  finraFirmName?: string;
  /** Director, 10% shareholder or policy-making officer of a public company. */
  publicCompanyOfficer: boolean;
  publicCompanySymbols?: string[];
  /** Senior political figure, or family/close associate of one. */
  politicallyExposed: boolean;
}

export interface GovernmentId<V = SealedValue> {
  type: "drivers-license" | "passport" | "state-id";
  number: V;
  /** State code or country that issued it. */
  issuer: string;
  issueDate?: string;
  expirationDate: string;
}

export interface PersonRecord<V = SealedValue> {
  id: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  suffix?: string;
  dateOfBirth?: string;
  ssn?: V;
  email?: string;
  phone?: string;
  residentialAddress?: Address;
  /** Only when different from residential. */
  mailingAddress?: Address;
  citizenship?: Citizenship;
  countryOfCitizenship?: string;
  maritalStatus?: MaritalStatus;
  employment?: Employment;
  affiliations?: Affiliations;
  governmentId?: GovernmentId<V>;
}

export const ACCOUNT_TYPES = [
  "individual",
  "joint",
  "traditional-ira",
  "roth-ira",
  "rollover-ira",
  "sep-ira",
  "trust",
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const IRA_TYPES: readonly AccountType[] = ["traditional-ira", "roth-ira", "rollover-ira", "sep-ira"];

export type JointTenancy = "jtwros" | "tenants-in-common" | "community-property" | "tenants-by-entirety";

export interface BeneficiaryRecord<V = SealedValue> {
  id: string;
  designation: "primary" | "contingent";
  kind: "person" | "trust" | "estate" | "charity";
  name: string;
  relationship?: string;
  dateOfBirth?: string;
  /** SSN or TIN. */
  taxId?: V;
  /** Whole-number percentage. Each designation must total 100. */
  percentage: number;
  perStirpes?: boolean;
}

export interface TrustRecord<V = SealedValue> {
  name?: string;
  dateEstablished?: string;
  /** Trust EIN, or the grantor's SSN for many revocable trusts. */
  tin?: V;
  /** Person ids of the trustees; they get full KYC like owners. */
  trusteeIds: string[];
  revocable?: boolean;
  governingState?: string;
}

export interface FundingRecord<V = SealedValue> {
  method: "acat-transfer" | "ach" | "check" | "wire" | "rollover" | "none-yet";
  /** For transfers and rollovers. */
  fromFirm?: string;
  fromAccountNumber?: V;
  transferType?: "full" | "partial";
  approximateValue?: number;
}

export interface AccountRecord<V = SealedValue> {
  id: string;
  type: AccountType;
  nickname?: string;
  /** Person ids. Joint accounts have 2+; everything else exactly 1 (trusts use trusteeIds). */
  ownerIds: string[];
  jointTenancy?: JointTenancy;
  beneficiaries: BeneficiaryRecord<V>[];
  trust?: TrustRecord<V>;
  funding?: FundingRecord<V>;
}

export interface InvestmentProfile {
  objective: "capital-preservation" | "income" | "growth-and-income" | "growth" | "aggressive-growth";
  riskTolerance: "conservative" | "moderately-conservative" | "moderate" | "moderately-aggressive" | "aggressive";
  timeHorizon: "under-3-years" | "3-5-years" | "6-10-years" | "over-10-years";
  liquidityNeeds: "low" | "medium" | "high";
  investmentExperience: "none" | "limited" | "good" | "extensive";
  annualIncome: number;
  netWorth: number;
  /** Net worth excluding home and illiquid assets. */
  liquidNetWorth: number;
  federalTaxBracket?: number;
  sourceOfFunds: ("employment-income" | "savings" | "investments" | "inheritance" | "business-sale" | "retirement-rollover" | "other")[];
}

/** FINRA Rule 4512: firms must make a reasonable effort to get one; the client may decline. */
export type TrustedContact =
  | { declined: true }
  | { declined: false; name: string; relationship?: string; phone?: string; email?: string };

export type AgreementStatus = "not-sent" | "sent" | "signed" | "declined" | "voided";

export interface AgreementRecord {
  status: AgreementStatus;
  provider?: string;
  envelopeId?: string;
  feeSchedule?: string;
  sentAt?: string;
  signedAt?: string;
}

export type CaseStatus =
  /** Client and/or advisor are filling in information. */
  | "collecting"
  /** Client submitted; advisor reviewing. */
  | "in-review"
  /** Investment management agreement sent for signature. */
  | "agreement-out"
  /** Information complete and agreement signed. */
  | "ready-to-open"
  /** Opening packet generated and handed to the custodian. */
  | "submitted"
  /** Custodian account numbers recorded. */
  | "complete"
  | "cancelled";

export interface OnboardingCase<V = SealedValue> {
  id: string;
  householdName: string;
  advisorId: string;
  custodian: "schwab";
  status: CaseStatus;
  people: PersonRecord<V>[];
  accounts: AccountRecord<V>[];
  profile: Partial<InvestmentProfile>;
  trustedContact?: TrustedContact;
  agreement: AgreementRecord;
  /** Set when a client invite link is active. Only the hash of the token is stored. */
  invite?: { tokenHash: string; expiresAt: string };
  /** Links to the CRM household once the CRM module exists. */
  crmHouseholdId?: string;
  /** accountId -> custodian account number, recorded when accounts open. */
  custodianAccountNumbers?: Record<string, string>;
  /** Optional photo the client takes at the end so the team can put a face to the name. Not used for ID verification. */
  selfie?: { contentType: string; data: string; takenAt: string };
  createdAt: string;
  updatedAt: string;
  submittedAt?: string;
}

/** What API responses return: sealed values masked, invite hash stripped. */
export type OnboardingCaseView = Omit<OnboardingCase<MaskedValue>, "invite" | "selfie"> & {
  invite?: { active: boolean; expiresAt: string };
  selfie?: { provided: true; takenAt: string };
};
