import { ssn as ssnSchema } from "@riaos/module-onboarding/schemas";
import type { Citizenship, EmploymentStatus, MaritalStatus, PersonRecord } from "@riaos/module-onboarding/types";
import { Choices, Notice, OnFile, SelectField, Segmented, TextField, YesNo } from "../components/ui";
import { formatDate, formatPhone, formatSSN, fromIsoDate, toIsoDate } from "../lib/format";
import { isBlank, useForm } from "../lib/form";
import { COUNTRY_OPTIONS, STATE_OPTIONS } from "../lib/options";
import { SEALED_PLACEHOLDER } from "../lib/steps";
import { checklistErrors, merge } from "./errors";
import { StepFrame, type StepCtx } from "./StepFrame";

type MaskedPerson = PersonRecord<{ provided: true; last4: string }>;

function usePerson(ctx: StepCtx): MaskedPerson {
  return ctx.case.people.find((p) => p.id === ctx.step.personId) as MaskedPerson;
}

const editPerson = (id: string, fn: (p: PersonRecord) => void) => (draft: { people: PersonRecord[] }) => {
  const p = draft.people.find((x) => x.id === id);
  if (p) fn(p);
};

const nonBlank = (s: string) => (s.trim() === "" ? undefined : s.trim());
const orNull = (s: string) => (s.trim() === "" ? null : s.trim());

function eyebrow(ctx: StepCtx, p: MaskedPerson) {
  return ctx.step.group === "About you" ? "About you" : (p.firstName ?? ctx.step.group);
}

// ============================================================== Personal details

export function PersonIdentityStep({ ctx }: { ctx: StepCtx }) {
  const p = usePerson(ctx);
  const f = useForm(() => ({
    firstName: p.firstName ?? "",
    middleName: p.middleName ?? "",
    lastName: p.lastName ?? "",
    suffix: p.suffix ?? "",
    dob: fromIsoDate(p.dateOfBirth),
    ssn: "",
    ssnEditing: !p.ssn,
    citizenship: p.citizenship as Citizenship | undefined,
    country: p.countryOfCitizenship ?? "",
    marital: p.maritalStatus as MaritalStatus | undefined,
  }));
  const v = f.values;
  const dobIso = toIsoDate(v.dob);
  const ssnParsed = v.ssnEditing && v.ssn ? ssnSchema.safeParse(v.ssn) : undefined;

  const format: Record<string, string> = {};
  if (v.dob && !dobIso) format.dob = "Enter a real date as MM/DD/YYYY";
  if (ssnParsed && !ssnParsed.success) format.ssn = v.ssn.replace(/\D/g, "").length < 9 ? "SSN must be 9 digits" : ssnParsed.error.issues[0]!.message;

  const { errors: cl } = checklistErrors(
    ctx,
    editPerson(p.id, (d) => {
      d.firstName = nonBlank(v.firstName);
      d.lastName = nonBlank(v.lastName);
      d.dateOfBirth = dobIso;
      d.ssn = (!v.ssnEditing || ssnParsed?.success) ? SEALED_PLACEHOLDER : undefined;
      d.citizenship = v.citizenship;
      d.countryOfCitizenship = nonBlank(v.country);
      d.maritalStatus = v.marital;
    }),
    v,
    (i) => ({ name: ["firstName", "lastName"], dateOfBirth: "dob", ssn: "ssn", citizenship: "citizenship", countryOfCitizenship: "country" })[i.field],
  );
  const errors = merge(format, cl);
  const e = (k: string) => f.shown(errors, k);

  return (
    <StepFrame
      ctx={ctx}
      eyebrow={eyebrow(ctx, p)}
      title={ctx.step.group === "About you" ? "Let's start with the basics" : p.firstName ? `${p.firstName}'s basics` : "The basics"}
      lede="Use the legal name exactly as it appears on a government ID."
      onContinue={async () => {
        f.setAttempted(true);
        if (Object.keys(errors).length) return false;
        await ctx.save((api) =>
          api.updatePerson(p.id, {
            firstName: nonBlank(v.firstName),
            middleName: orNull(v.middleName),
            lastName: nonBlank(v.lastName),
            suffix: orNull(v.suffix),
            dateOfBirth: dobIso,
            ...(v.ssnEditing && v.ssn ? { ssn: v.ssn } : {}),
            citizenship: v.citizenship,
            countryOfCitizenship: v.citizenship === "us-citizen" ? null : nonBlank(v.country),
            maritalStatus: v.marital,
          }),
        );
        return true;
      }}
    >
      <div className="grid grid-name">
        <TextField label="First name" value={v.firstName} onChange={(x) => f.set("firstName", x)} onBlur={() => f.touch("firstName")} error={e("firstName")} valid={!!v.firstName.trim()} autoComplete="given-name" />
        <TextField label="Middle" placeholder="Optional" value={v.middleName} onChange={(x) => f.set("middleName", x)} autoComplete="additional-name" />
        <TextField label="Last name" value={v.lastName} onChange={(x) => f.set("lastName", x)} onBlur={() => f.touch("lastName")} error={e("lastName")} valid={!!v.lastName.trim()} autoComplete="family-name" />
        <TextField label="Suffix" value={v.suffix} onChange={(x) => f.set("suffix", x)} placeholder="Jr." autoComplete="honorific-suffix" />
      </div>

      <div className="grid grid-2" style={{ marginTop: 16 }}>
        <TextField label="Date of birth" value={v.dob} onChange={(x) => f.set("dob", x)} onBlur={() => f.touch("dob")} mask={formatDate} placeholder="MM/DD/YYYY" inputMode="numeric" autoComplete="bday" error={e("dob")} valid={!!dobIso && !errors.dob} mono />
        {v.ssnEditing ? (
          <TextField
            label="Social Security number"
            value={v.ssn}
            onChange={(x) => f.set("ssn", x)}
            onBlur={() => f.touch("ssn")}
            mask={formatSSN}
            placeholder="123-45-6789"
            inputMode="numeric"
            error={e("ssn")}
            valid={!!ssnParsed?.success}
            hint={p.ssn ? <>Replacing the number on file. <button type="button" className="btn-link" onClick={() => { f.set("ssnEditing", false); f.set("ssn", ""); }}>Keep existing</button></> : undefined}
            mono
          />
        ) : (
          <OnFile label="Social Security number" last4={p.ssn!.last4} format={(l) => `•••-••-${l}`} onChange={() => f.set("ssnEditing", true)} />
        )}
      </div>
      <p className="field-hint" style={{ marginTop: 8, display: "flex", gap: 6 }}>🔒 Encrypted the moment you save. Only the last four digits are ever shown again.</p>

      <h2 className="section-title">Citizenship</h2>
      <Choices
        legend="Citizenship"
        hideLegend
        value={v.citizenship}
        onChange={(x) => f.set("citizenship", x)}
        columns={3}
        error={e("citizenship")}
        options={[
          { value: "us-citizen", label: "U.S. citizen" },
          { value: "us-resident-alien", label: "Permanent resident", description: "Green card holder" },
          { value: "non-resident-alien", label: "Other", description: "Non-resident" },
        ]}
      />
      {v.citizenship && v.citizenship !== "us-citizen" && (
        <div style={{ marginTop: 16 }}>
          <SelectField label="Country of citizenship" value={v.country} onChange={(x) => f.set("country", x)} options={COUNTRY_OPTIONS.filter((c) => c.value !== "US")} error={e("country")} />
        </div>
      )}

      <h2 className="section-title">Marital status</h2>
      <p className="section-hint">Helps us plan for things like spousal benefits and beneficiaries.</p>
      <Segmented
        label="Marital status"
        hideLabel
        value={v.marital}
        onChange={(x) => f.set("marital", x)}
        options={[
          { value: "single", label: "Single" },
          { value: "married", label: "Married" },
          { value: "domestic-partner", label: "Partner" },
          { value: "divorced", label: "Divorced" },
          { value: "widowed", label: "Widowed" },
        ]}
      />
    </StepFrame>
  );
}

// ============================================================== Contact & address

export function PersonContactStep({ ctx }: { ctx: StepCtx }) {
  const p = usePerson(ctx);
  const r = p.residentialAddress;
  const m = p.mailingAddress;
  const f = useForm(() => ({
    email: p.email ?? "",
    phone: p.phone ? formatPhone(p.phone) : "",
    line1: r?.line1 ?? "", line2: r?.line2 ?? "", city: r?.city ?? "", state: r?.state ?? "", zip: r?.postalCode ?? "",
    mailingDifferent: !!m,
    mLine1: m?.line1 ?? "", mLine2: m?.line2 ?? "", mCity: m?.city ?? "", mState: m?.state ?? "", mZip: m?.postalCode ?? "",
  }));
  const v = f.values;

  const format: Record<string, string> = {};
  if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email.trim())) format.email = "Enter a valid email address";
  if (v.phone && v.phone.replace(/\D/g, "").length !== 10) format.phone = "Enter a 10-digit phone number";
  if (v.zip && !/^\d{5}(-\d{4})?$/.test(v.zip)) format.zip = "Enter a 5-digit ZIP code";
  if (v.mailingDifferent) {
    for (const k of ["mLine1", "mCity", "mState", "mZip"] as const) if (isBlank(v[k])) format[k] = "Required";
    if (v.mZip && !/^\d{5}(-\d{4})?$/.test(v.mZip)) format.mZip = "Enter a 5-digit ZIP code";
  }

  const resComplete = !!(v.line1.trim() && v.city.trim() && v.state && v.zip);
  const residential = resComplete ? { line1: v.line1.trim(), line2: nonBlank(v.line2), city: v.city.trim(), state: v.state, postalCode: v.zip, country: "US" } : undefined;

  const { errors: cl } = checklistErrors(
    ctx,
    editPerson(p.id, (d) => {
      d.email = nonBlank(v.email);
      d.phone = nonBlank(v.phone);
      d.residentialAddress = residential;
    }),
    v,
    (i) => ({ email: "email", phone: "phone", residentialAddress: ["line1", "city", "state", "zip"] })[i.field],
  );
  const errors = merge(format, cl);
  const e = (k: string) => f.shown(errors, k);

  return (
    <StepFrame
      ctx={ctx}
      eyebrow={eyebrow(ctx, p)}
      title="Where can we reach you?"
      lede="We'll use this for account documents and to confirm anything important."
      onContinue={async () => {
        f.setAttempted(true);
        if (Object.keys(errors).length) return false;
        await ctx.save((api) =>
          api.updatePerson(p.id, {
            email: v.email.trim(),
            phone: v.phone,
            residentialAddress: residential,
            mailingAddress: v.mailingDifferent
              ? { line1: v.mLine1.trim(), line2: nonBlank(v.mLine2), city: v.mCity.trim(), state: v.mState, postalCode: v.mZip, country: "US" }
              : null,
          }),
        );
        return true;
      }}
    >
      <div className="grid grid-2">
        <TextField label="Email" type="email" inputMode="email" autoComplete="email" value={v.email} onChange={(x) => f.set("email", x)} onBlur={() => f.touch("email")} error={e("email")} valid={!!v.email && !errors.email} />
        <TextField label="Mobile phone" inputMode="tel" autoComplete="tel-national" value={v.phone} mask={formatPhone} placeholder="(555) 555-0100" onChange={(x) => f.set("phone", x)} onBlur={() => f.touch("phone")} error={e("phone")} valid={!!v.phone && !errors.phone} mono />
      </div>

      <h2 className="section-title">Home address</h2>
      <p className="section-hint">Must be a street address — no PO boxes. You can add a separate mailing address below.</p>
      <div className="grid">
        <TextField label="Street address" autoComplete="address-line1" value={v.line1} onChange={(x) => f.set("line1", x)} onBlur={() => f.touch("line1")} error={e("line1")} valid={!!v.line1.trim() && !errors.line1} />
        <TextField label="Apt, suite, unit" optional autoComplete="address-line2" value={v.line2} onChange={(x) => f.set("line2", x)} />
        <div className="grid grid-3">
          <TextField label="City" autoComplete="address-level2" value={v.city} onChange={(x) => f.set("city", x)} onBlur={() => f.touch("city")} error={e("city")} />
          <SelectField label="State" autoComplete="address-level1" value={v.state} onChange={(x) => { f.set("state", x); f.touch("state"); }} options={STATE_OPTIONS} placeholder="State" error={e("state")} />
          <TextField label="ZIP" autoComplete="postal-code" inputMode="numeric" maxLength={10} value={v.zip} onChange={(x) => f.set("zip", x.replace(/[^\d-]/g, ""))} onBlur={() => f.touch("zip")} error={e("zip")} mono />
        </div>
      </div>

      <label className="confirm" style={{ marginTop: 20 }}>
        <input type="checkbox" checked={v.mailingDifferent} onChange={(ev) => f.set("mailingDifferent", ev.target.checked)} />
        <span>My mailing address is different</span>
      </label>
      {v.mailingDifferent && (
        <div className="grid" style={{ marginTop: 16 }}>
          <TextField label="Mailing street or PO box" value={v.mLine1} onChange={(x) => f.set("mLine1", x)} error={e("mLine1")} />
          <TextField label="Apt, suite, unit" optional value={v.mLine2} onChange={(x) => f.set("mLine2", x)} />
          <div className="grid grid-3">
            <TextField label="City" value={v.mCity} onChange={(x) => f.set("mCity", x)} error={e("mCity")} />
            <SelectField label="State" value={v.mState} onChange={(x) => f.set("mState", x)} options={STATE_OPTIONS} placeholder="State" error={e("mState")} />
            <TextField label="ZIP" inputMode="numeric" maxLength={10} value={v.mZip} onChange={(x) => f.set("mZip", x.replace(/[^\d-]/g, ""))} error={e("mZip")} mono />
          </div>
        </div>
      )}
    </StepFrame>
  );
}

// ============================================================== Work & disclosures

export function PersonWorkStep({ ctx }: { ctx: StepCtx }) {
  const p = usePerson(ctx);
  const a = p.affiliations;
  const f = useForm(() => ({
    status: p.employment?.status as EmploymentStatus | undefined,
    employer: p.employment?.employer ?? "",
    occupation: p.employment?.occupation ?? "",
    finra: a?.finraOrExchange as boolean | undefined,
    finraFirm: a?.finraFirmName ?? "",
    officer: a?.publicCompanyOfficer as boolean | undefined,
    symbols: a?.publicCompanySymbols?.join(", ") ?? "",
    pep: a?.politicallyExposed as boolean | undefined,
  }));
  const v = f.values;
  const working = v.status === "employed" || v.status === "self-employed";
  const symbols = v.symbols.split(/[,\s]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
  const answered = v.finra !== undefined && v.officer !== undefined && v.pep !== undefined;

  const { errors: cl } = checklistErrors(
    ctx,
    editPerson(p.id, (d) => {
      d.employment = v.status ? { status: v.status, employer: working ? nonBlank(v.employer) : undefined, occupation: working ? nonBlank(v.occupation) : undefined } : undefined;
      d.affiliations = answered
        ? { finraOrExchange: v.finra!, finraFirmName: nonBlank(v.finraFirm), publicCompanyOfficer: v.officer!, publicCompanySymbols: symbols, politicallyExposed: v.pep! }
        : undefined;
    }),
    { ...v, finra: v.finra ?? "", officer: v.officer ?? "", pep: v.pep ?? "" },
    (i) =>
      ({
        employment: v.status ? ["employer", "occupation"] : "status",
        affiliations: ["finra", "officer", "pep"],
        "affiliations.finraFirmName": "finraFirm",
        "affiliations.publicCompanySymbols": "symbols",
      })[i.field],
  );
  const errors = { ...cl };
  if (errors.finra === "Required") errors.finra = "Please answer";
  if (errors.officer === "Required") errors.officer = "Please answer";
  if (errors.pep === "Required") errors.pep = "Please answer";
  const e = (k: string) => f.shown(errors, k);

  return (
    <StepFrame
      ctx={ctx}
      eyebrow={eyebrow(ctx, p)}
      title="Work & a few required questions"
      lede="Regulators require us to ask everyone these. Most people answer “no” to all three."
      onContinue={async () => {
        f.setAttempted(true);
        if (Object.keys(errors).length) return false;
        await ctx.save((api) =>
          api.updatePerson(p.id, {
            employment: { status: v.status!, ...(working ? { employer: v.employer.trim(), occupation: v.occupation.trim() } : {}) },
            affiliations: {
              finraOrExchange: v.finra!,
              ...(v.finra ? { finraFirmName: v.finraFirm.trim() } : {}),
              publicCompanyOfficer: v.officer!,
              ...(v.officer ? { publicCompanySymbols: symbols } : {}),
              politicallyExposed: v.pep!,
            },
          }),
        );
        return true;
      }}
    >
      <Choices
        legend="Employment status"
        value={v.status}
        onChange={(x) => f.set("status", x)}
        columns={3}
        error={e("status")}
        options={[
          { value: "employed", label: "Employed" },
          { value: "self-employed", label: "Self-employed" },
          { value: "retired", label: "Retired" },
          { value: "unemployed", label: "Not employed" },
          { value: "student", label: "Student" },
          { value: "homemaker", label: "Homemaker" },
        ]}
      />
      {working && (
        <div className="grid grid-2" style={{ marginTop: 16 }}>
          <TextField label={v.status === "self-employed" ? "Business name" : "Employer"} autoComplete="organization" value={v.employer} onChange={(x) => f.set("employer", x)} onBlur={() => f.touch("employer")} error={e("employer")} valid={!!v.employer.trim()} />
          <TextField label="Occupation or title" autoComplete="organization-title" value={v.occupation} onChange={(x) => f.set("occupation", x)} onBlur={() => f.touch("occupation")} error={e("occupation")} valid={!!v.occupation.trim()} />
        </div>
      )}

      <h2 className="section-title" style={{ marginBottom: 12 }}>Disclosures</h2>
      <YesNo
        question="Do you work for a brokerage firm or stock exchange?"
        detail="Including FINRA member firms, or if you're registered with one."
        value={v.finra}
        onChange={(x) => f.set("finra", x)}
        error={e("finra")}
      />
      {v.finra && (
        <div className="followup">
          <TextField label="Name of the firm or exchange" value={v.finraFirm} onChange={(x) => f.set("finraFirm", x)} error={e("finraFirm")} />
        </div>
      )}
      <YesNo
        question="Are you a director, officer or 10% shareholder of a public company?"
        value={v.officer}
        onChange={(x) => f.set("officer", x)}
        error={e("officer")}
      />
      {v.officer && (
        <div className="followup">
          <TextField label="Company ticker symbol(s)" placeholder="e.g. ACME" value={v.symbols} onChange={(x) => f.set("symbols", x.toUpperCase())} error={e("symbols")} hint="Separate multiple tickers with commas." mono />
        </div>
      )}
      <YesNo
        question="Are you a senior political figure, or a close relative or associate of one?"
        detail="For example, a senior government, military or judicial official, in the U.S. or abroad."
        value={v.pep}
        onChange={(x) => f.set("pep", x)}
        error={e("pep")}
      />
    </StepFrame>
  );
}

// ============================================================== Photo ID

export function PersonIdStep({ ctx }: { ctx: StepCtx }) {
  const p = usePerson(ctx);
  const g = p.governmentId;
  const f = useForm(() => ({
    type: g?.type as "drivers-license" | "passport" | "state-id" | undefined,
    number: "",
    numberEditing: !g,
    issuer: g?.issuer ?? "",
    issueDate: fromIsoDate(g?.issueDate),
    expiration: fromIsoDate(g?.expirationDate),
  }));
  const v = f.values;
  const passport = v.type === "passport";
  const expIso = toIsoDate(v.expiration);
  const issueIso = toIsoDate(v.issueDate);

  const format: Record<string, string> = {};
  if (v.expiration && !expIso) format.expiration = "Enter a real date as MM/DD/YYYY";
  if (v.issueDate && !issueIso) format.issueDate = "Enter a real date as MM/DD/YYYY";
  else if (issueIso && issueIso > ctx.today) format.issueDate = "Issue date can't be in the future";
  if (v.numberEditing && v.number && (v.number.trim().length < 4 || v.number.trim().length > 30)) format.number = "That doesn't look like a valid ID number";
  if (v.numberEditing && !v.number.trim()) format.number = "Required";

  const complete = v.type && (!v.numberEditing || v.number.trim().length >= 4) && v.issuer && expIso;
  const { errors: cl } = checklistErrors(
    ctx,
    editPerson(p.id, (d) => {
      d.governmentId = complete ? { type: v.type!, number: SEALED_PLACEHOLDER, issuer: v.issuer, expirationDate: expIso! } : undefined;
    }),
    v,
    (i) => (i.field === "governmentId" ? ["type", "issuer", "expiration"] : undefined),
  );
  const errors = merge(format, cl);
  if (errors.expiration && errors.expiration !== "Required" && !format.expiration) errors.expiration = "This ID has expired. Please use a current one.";
  const e = (k: string) => f.shown(errors, k);

  return (
    <StepFrame
      ctx={ctx}
      eyebrow={eyebrow(ctx, p)}
      title="Verify your identity"
      lede="Federal law requires us to verify the identity of everyone who opens an account. Grab your driver's license or passport."
      onContinue={async () => {
        f.setAttempted(true);
        if (Object.keys(errors).length) return false;
        await ctx.save((api) =>
          api.updatePerson(p.id, {
            governmentId: {
              type: v.type,
              ...(v.numberEditing ? { number: v.number.trim() } : {}),
              issuer: v.issuer,
              ...(issueIso ? { issueDate: issueIso } : {}),
              expirationDate: expIso,
            },
          }),
        );
        return true;
      }}
    >
      <Choices
        legend="Type of ID"
        value={v.type}
        onChange={(x) => {
          f.set("type", x);
          if (x === "passport" && !v.issuer) f.set("issuer", "US");
          if (x !== "passport" && v.issuer.length === 2 && !STATE_OPTIONS.some((s) => s.value === v.issuer)) f.set("issuer", "");
        }}
        columns={3}
        error={e("type")}
        options={[
          { value: "drivers-license", label: "Driver's license" },
          { value: "passport", label: "Passport" },
          { value: "state-id", label: "State ID" },
        ]}
      />
      {v.type && (
        <div className="grid grid-2" style={{ marginTop: 20 }}>
          {v.numberEditing ? (
            <TextField label={passport ? "Passport number" : "ID number"} value={v.number} onChange={(x) => f.set("number", x.toUpperCase())} onBlur={() => f.touch("number")} error={e("number")} valid={v.number.trim().length >= 4} mono maxLength={30} />
          ) : (
            <OnFile label="ID number" last4={g!.number.last4} onChange={() => f.set("numberEditing", true)} />
          )}
          <SelectField
            label={passport ? "Issuing country" : "Issuing state"}
            value={v.issuer}
            onChange={(x) => f.set("issuer", x)}
            options={passport ? COUNTRY_OPTIONS : STATE_OPTIONS}
            error={e("issuer")}
          />
          <TextField label="Issue date" optional value={v.issueDate} onChange={(x) => f.set("issueDate", x)} onBlur={() => f.touch("issueDate")} mask={formatDate} placeholder="MM/DD/YYYY" inputMode="numeric" error={e("issueDate")} mono />
          <TextField label="Expiration date" value={v.expiration} onChange={(x) => f.set("expiration", x)} onBlur={() => f.touch("expiration")} mask={formatDate} placeholder="MM/DD/YYYY" inputMode="numeric" error={e("expiration")} valid={!!expIso && !errors.expiration} mono />
        </div>
      )}
      <div style={{ marginTop: 24 }}>
        <Notice kind="info">Your ID number is encrypted when saved. We only use it to verify your identity with the custodian.</Notice>
      </div>
    </StepFrame>
  );
}
