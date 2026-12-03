import { z } from "zod";
import { ACCOUNT_TYPES } from "./types.js";

/**
 * Request validation. These check format only; whether the intake is complete is
 * the checklist's job. Every field is optional so forms can save as they go, and
 * `null` clears a field.
 */
const opt = <T extends z.ZodTypeAny>(s: T) => s.nullable().optional();

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");

const digits = (s: string) => s.replace(/[\s-]/g, "");

/** SSN: 9 digits, rejecting numbers the SSA never issues. Normalized to digits only. */
export const ssn = z
  .string()
  .transform(digits)
  .refine((s) => /^\d{9}$/.test(s), "SSN must be 9 digits")
  .refine((s) => !/^(000|666|9\d\d)/.test(s) && s.slice(3, 5) !== "00" && s.slice(5) !== "0000", "Not a valid SSN");

/** SSN or EIN. */
export const taxId = z
  .string()
  .transform(digits)
  .refine((s) => /^\d{9}$/.test(s), "Tax ID must be 9 digits");

export const accountNumber = z
  .string()
  .transform(digits)
  .refine((s) => /^[A-Za-z0-9]{4,20}$/.test(s), "Account number must be 4-20 letters or digits");

export const address = z.object({
  line1: z.string().min(1),
  line2: z.string().optional(),
  city: z.string().min(1),
  state: z.string().min(2).max(3),
  postalCode: z.string().min(3).max(10),
  country: z.string().length(2).default("US"),
});

export const personInput = z
  .object({
    firstName: opt(z.string().min(1)),
    middleName: opt(z.string()),
    lastName: opt(z.string().min(1)),
    suffix: opt(z.string()),
    dateOfBirth: opt(isoDate),
    ssn: opt(ssn),
    email: opt(z.string().email()),
    phone: opt(z.string().regex(/^\+?[\d\s().-]{7,20}$/, "invalid phone number")),
    residentialAddress: opt(address),
    mailingAddress: opt(address),
    citizenship: opt(z.enum(["us-citizen", "us-resident-alien", "non-resident-alien"])),
    countryOfCitizenship: opt(z.string().length(2)),
    maritalStatus: opt(z.enum(["single", "married", "divorced", "widowed", "domestic-partner"])),
    employment: opt(
      z.object({
        status: z.enum(["employed", "self-employed", "retired", "unemployed", "student", "homemaker"]),
        employer: z.string().optional(),
        occupation: z.string().optional(),
      }),
    ),
    affiliations: opt(
      z.object({
        finraOrExchange: z.boolean(),
        finraFirmName: z.string().optional(),
        publicCompanyOfficer: z.boolean(),
        publicCompanySymbols: z.array(z.string()).optional(),
        politicallyExposed: z.boolean(),
      }),
    ),
    governmentId: opt(
      z.object({
        type: z.enum(["drivers-license", "passport", "state-id"]),
        /** Omit to keep the number already on file. */
        number: z.string().min(4).max(30).optional(),
        issuer: z.string().min(2),
        issueDate: isoDate.optional(),
        expirationDate: isoDate,
      }),
    ),
  })
  .strict();
export type PersonInput = z.infer<typeof personInput>;

export const beneficiaryInput = z.object({
  id: z.string().optional(),
  designation: z.enum(["primary", "contingent"]),
  kind: z.enum(["person", "trust", "estate", "charity"]).default("person"),
  name: z.string().min(1),
  relationship: z.string().optional(),
  dateOfBirth: isoDate.optional(),
  /** Omit to keep the value already on file for this beneficiary id. */
  taxId: taxId.optional(),
  percentage: z.number().int().min(1).max(100),
  perStirpes: z.boolean().optional(),
});

export const trustInput = z.object({
  name: z.string().min(1).optional(),
  dateEstablished: isoDate.optional(),
  /** Omit to keep the value already on file. */
  tin: taxId.optional(),
  trusteeIds: z.array(z.string()).default([]),
  revocable: z.boolean().optional(),
  governingState: z.string().min(2).max(3).optional(),
});

export const fundingInput = z.object({
  method: z.enum(["acat-transfer", "ach", "check", "wire", "rollover", "none-yet"]),
  fromFirm: z.string().optional(),
  /** Omit to keep the value already on file. */
  fromAccountNumber: accountNumber.optional(),
  transferType: z.enum(["full", "partial"]).optional(),
  approximateValue: z.number().nonnegative().optional(),
});

const accountFields = {
  nickname: opt(z.string()),
  ownerIds: z.array(z.string()).optional(),
  jointTenancy: opt(z.enum(["jtwros", "tenants-in-common", "community-property", "tenants-by-entirety"])),
  beneficiaries: z.array(beneficiaryInput).optional(),
  trust: opt(trustInput),
  funding: opt(fundingInput),
};

export const newAccountInput = z.object({ type: z.enum(ACCOUNT_TYPES), ...accountFields }).strict();
export const accountPatch = z.object({ type: z.enum(ACCOUNT_TYPES).optional(), ...accountFields }).strict();
/** Clients can fill in account details but not change what's being opened or who owns it. */
export const clientAccountPatch = z
  .object({ jointTenancy: accountFields.jointTenancy, beneficiaries: accountFields.beneficiaries, trust: accountFields.trust, funding: accountFields.funding })
  .strict();
export type AccountPatch = z.infer<typeof accountPatch>;

export const profileInput = z
  .object({
    objective: z.enum(["capital-preservation", "income", "growth-and-income", "growth", "aggressive-growth"]),
    riskTolerance: z.enum(["conservative", "moderately-conservative", "moderate", "moderately-aggressive", "aggressive"]),
    timeHorizon: z.enum(["under-3-years", "3-5-years", "6-10-years", "over-10-years"]),
    liquidityNeeds: z.enum(["low", "medium", "high"]),
    investmentExperience: z.enum(["none", "limited", "good", "extensive"]),
    annualIncome: z.number().nonnegative(),
    netWorth: z.number(),
    liquidNetWorth: z.number(),
    federalTaxBracket: z.number().min(0).max(50),
    sourceOfFunds: z
      .array(z.enum(["employment-income", "savings", "investments", "inheritance", "business-sale", "retirement-rollover", "other"]))
      .min(1),
  })
  .partial()
  .strict();

export const trustedContactInput = z
  .union([
    z.object({ declined: z.literal(true) }).strict(),
    z
      .object({
        declined: z.literal(false),
        name: z.string().min(1),
        relationship: z.string().optional(),
        phone: z.string().optional(),
        email: z.string().email().optional(),
      })
      .strict(),
  ])
  .refine((t) => t.declined || t.phone || t.email, "Give a phone number or email for the trusted contact");

export const newCaseInput = z
  .object({
    householdName: z.string().min(1),
    /** Defaults to the user creating the case. */
    advisorId: z.string().optional(),
    crmHouseholdId: z.string().optional(),
  })
  .strict();

export const sendAgreementInput = z.object({ feeSchedule: z.string().min(1).optional() }).strict();

export const openedInput = z
  .object({ custodianAccountNumbers: z.record(z.string(), z.string().min(4)) })
  .strict();

export const selfieInput = z.object({ image: z.string().max(1_400_000) }).strict();
