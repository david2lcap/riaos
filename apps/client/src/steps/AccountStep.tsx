import { IRA_TYPES, type AccountRecord, type AccountType, type JointTenancy } from "@riaos/module-onboarding/types";
import { Plus, Trash, Users } from "../components/icons";
import { Choices, Notice, OnFile, SelectField, Segmented, TextField, YesNo } from "../components/ui";
import { formatDate, formatMoney, formatTaxId, fromIsoDate, moneyFromNumber, parseMoney, toIsoDate } from "../lib/format";
import { useForm } from "../lib/form";
import { ACCOUNT_TYPE_LABEL, STATE_OPTIONS } from "../lib/options";
import { fullName, SEALED_PLACEHOLDER } from "../lib/steps";
import { checklistErrors, merge } from "./errors";
import { StepFrame, type StepCtx } from "./StepFrame";

type Masked = { provided: true; last4: string };
type FundingMethod = NonNullable<AccountRecord["funding"]>["method"];

interface BeneRow {
  key: string;
  id?: string;
  designation: "primary" | "contingent";
  name: string;
  relationship: string;
  dob: string;
  percentage: string;
}

let rowSeq = 0;
const newRow = (designation: BeneRow["designation"], percentage = ""): BeneRow => ({ key: `new-${++rowSeq}`, designation, name: "", relationship: "", dob: "", percentage });

const RELATIONSHIPS = ["Spouse", "Partner", "Child", "Grandchild", "Parent", "Sibling", "Other relative", "Friend", "Trust", "Charity", "Estate"];
const nonBlank = (s: string) => (s.trim() === "" ? undefined : s.trim());

export function AccountStep({ ctx }: { ctx: StepCtx }) {
  const a = ctx.case.accounts.find((x) => x.id === ctx.step.accountId) as unknown as AccountRecord<Masked>;
  const isIra = IRA_TYPES.includes(a.type as AccountType);
  const isTrust = a.type === "trust";
  const isJoint = a.type === "joint";
  const owners = [...a.ownerIds, ...(a.trust?.trusteeIds ?? [])].map((id) => ctx.case.people.find((p) => p.id === id)).filter(Boolean);

  const f = useForm(() => ({
    tenancy: a.jointTenancy as JointTenancy | undefined,
    trustName: a.trust?.name ?? "",
    trustDate: fromIsoDate(a.trust?.dateEstablished),
    tin: "",
    tinEditing: !a.trust?.tin,
    revocable: a.trust?.revocable as boolean | undefined,
    governingState: a.trust?.governingState ?? "",
    benes: a.beneficiaries.map<BeneRow>((b) => ({
      key: b.id, id: b.id, designation: b.designation, name: b.name, relationship: b.relationship ?? "", dob: fromIsoDate(b.dateOfBirth), percentage: String(b.percentage),
    })),
    method: a.funding?.method as FundingMethod | undefined,
    fromFirm: a.funding?.fromFirm ?? "",
    acctNo: "",
    acctNoEditing: !a.funding?.fromAccountNumber,
    transferType: a.funding?.transferType as "full" | "partial" | undefined,
    approx: moneyFromNumber(a.funding?.approximateValue),
  }));
  const v = f.values;
  const transfer = v.method === "acat-transfer" || v.method === "rollover";

  // ---- format checks
  const format: Record<string, string> = {};
  const trustDateIso = toIsoDate(v.trustDate);
  if (isTrust) {
    if (v.trustDate && !trustDateIso) format.trustDate = "Enter a real date as MM/DD/YYYY";
    else if (trustDateIso && trustDateIso > ctx.today) format.trustDate = "Can't be in the future";
    if (v.tinEditing && v.tin && v.tin.replace(/\D/g, "").length !== 9) format.tin = "Tax ID must be 9 digits";
  }
  v.benes.forEach((b) => {
    if (!b.name.trim()) format[`bene.${b.key}.name`] = "Required";
    const pct = Number(b.percentage);
    if (!b.percentage) format[`bene.${b.key}.percentage`] = "Required";
    else if (!Number.isInteger(pct) || pct < 1 || pct > 100) format[`bene.${b.key}.percentage`] = "Whole number, 1–100";
    if (b.dob && !toIsoDate(b.dob)) format[`bene.${b.key}.dob`] = "MM/DD/YYYY";
    else if (b.dob && toIsoDate(b.dob)! > ctx.today) format[`bene.${b.key}.dob`] = "Can't be in the future";
  });
  if (!v.method) format.method = "Choose how you'll fund this account";
  if (transfer && v.acctNoEditing && v.acctNo && !/^[A-Za-z0-9]{4,20}$/.test(v.acctNo.replace(/[\s-]/g, ""))) format.acctNo = "4–20 letters or numbers";

  // ---- checklist on the draft
  const draftBenes = v.benes.map((b) => ({
    id: b.key, designation: b.designation, kind: "person" as const, name: b.name, dateOfBirth: toIsoDate(b.dob), percentage: Number(b.percentage) || 0,
  }));
  const acctNoProvided = (!v.acctNoEditing && !!a.funding?.fromAccountNumber) || v.acctNo.trim().length >= 4;
  const { errors: cl, items } = checklistErrors(
    ctx,
    (d) => {
      const acct = d.accounts.find((x) => x.id === a.id)!;
      acct.jointTenancy = v.tenancy;
      if (isTrust)
        acct.trust = {
          trusteeIds: a.trust?.trusteeIds ?? [],
          name: nonBlank(v.trustName),
          dateEstablished: trustDateIso,
          tin: (!v.tinEditing || v.tin.replace(/\D/g, "").length === 9) ? SEALED_PLACEHOLDER : undefined,
          revocable: v.revocable,
          governingState: nonBlank(v.governingState),
        };
      acct.beneficiaries = draftBenes;
      acct.funding = v.method
        ? { method: v.method, fromFirm: nonBlank(v.fromFirm), fromAccountNumber: acctNoProvided ? SEALED_PLACEHOLDER : undefined, transferType: v.transferType }
        : undefined;
    },
    { ...v, revocable: v.revocable ?? "", benePrimary: "x", beneContingent: "x" },
    (i) =>
      ({
        jointTenancy: "tenancy",
        "trust.name": "trustName",
        "trust.dateEstablished": "trustDate",
        "trust.tin": "tin",
        "trust.revocable": "revocable",
        "trust.governingState": "governingState",
        beneficiaries: i.message.includes("contingent") ? "beneContingent" : "benePrimary",
        "funding.fromFirm": "fromFirm",
        "funding.fromAccountNumber": "acctNo",
        "funding.transferType": "transferType",
      })[i.field],
  );
  const errors = merge(format, cl);
  if (errors.revocable === "Required") errors.revocable = "Please answer";
  const e = (k: string) => f.shown(errors, k);
  const advisorOnly = items.filter((i) => i.severity === "required" && i.field === "trust.trusteeIds");

  const setBene = (key: string, patch: Partial<BeneRow>) => f.set("benes", v.benes.map((b) => (b.key === key ? { ...b, ...patch } : b)));
  const total = (d: BeneRow["designation"]) => v.benes.filter((b) => b.designation === d).reduce((s, b) => s + (Number(b.percentage) || 0), 0);

  const fundingOptions: { value: FundingMethod; label: string; description: string }[] = [
    { value: "acat-transfer", label: "Transfer from another firm", description: "Move an existing brokerage or IRA account" },
    ...(isIra ? [{ value: "rollover" as const, label: "Roll over a 401(k) or other plan", description: "From a current or former employer's plan" }] : []),
    { value: "ach", label: "Link a bank account", description: "Electronic transfer from checking or savings" },
    { value: "check", label: "Mail a check", description: "We'll send instructions" },
    { value: "wire", label: "Wire transfer", description: "We'll send wiring instructions" },
    { value: "none-yet", label: "Not sure yet", description: "We'll figure it out together" },
  ];

  return (
    <StepFrame
      ctx={ctx}
      eyebrow="Accounts"
      title={a.nickname ?? ACCOUNT_TYPE_LABEL[a.type] ?? a.type}
      lede={a.nickname ? ACCOUNT_TYPE_LABEL[a.type] : undefined}
      onContinue={async () => {
        f.setAttempted(true);
        if (Object.keys(errors).length) return false;
        await ctx.save((api) =>
          api.updateAccount(a.id, {
            ...(isJoint ? { jointTenancy: v.tenancy } : {}),
            ...(isTrust
              ? {
                  trust: {
                    name: v.trustName.trim(),
                    dateEstablished: trustDateIso,
                    ...(v.tinEditing && v.tin ? { tin: v.tin } : {}),
                    trusteeIds: a.trust?.trusteeIds ?? [],
                    revocable: v.revocable,
                    governingState: v.governingState,
                  },
                }
              : {}),
            ...(isIra
              ? {
                  beneficiaries: v.benes.map((b) => ({
                    ...(b.id ? { id: b.id } : {}),
                    designation: b.designation,
                    kind: ["Trust", "Charity", "Estate"].includes(b.relationship) ? b.relationship.toLowerCase() : "person",
                    name: b.name.trim(),
                    relationship: nonBlank(b.relationship),
                    dateOfBirth: toIsoDate(b.dob),
                    percentage: Number(b.percentage),
                  })),
                }
              : {}),
            funding: {
              method: v.method,
              ...(transfer
                ? {
                    fromFirm: v.fromFirm.trim(),
                    ...(v.acctNoEditing && v.acctNo ? { fromAccountNumber: v.acctNo } : {}),
                    ...(v.method === "acat-transfer" ? { transferType: v.transferType } : {}),
                  }
                : {}),
              ...(parseMoney(v.approx) !== undefined ? { approximateValue: parseMoney(v.approx) } : {}),
            },
          }),
        );
        return true;
      }}
    >
      {owners.length > 0 && (
        <p className="section-hint" style={{ display: "flex", gap: 8, alignItems: "center", marginTop: -12 }}>
          <Users width={16} height={16} /> {isTrust ? "Trustees" : owners.length > 1 ? "Owners" : "Owner"}: {owners.map((o) => fullName(o!)).join(" & ")}
        </p>
      )}
      {advisorOnly.length > 0 && <Notice kind="warn">Your advisor still needs to add the trustees for this account. You can keep going.</Notice>}

      {isJoint && (
        <>
          <h2 className="section-title">How should the account be owned?</h2>
          <p className="section-hint">This decides what happens to the account if one owner dies. Ask your advisor if you're unsure.</p>
          <Choices
            legend="Joint ownership"
            hideLegend
            value={v.tenancy}
            onChange={(x) => f.set("tenancy", x)}
            error={e("tenancy")}
            options={[
              { value: "jtwros", label: "Joint with right of survivorship", description: "Most common. The surviving owner automatically gets the whole account." },
              { value: "tenants-in-common", label: "Tenants in common", description: "Each owner's share passes through their own estate." },
              { value: "community-property", label: "Community property", description: "For married couples in community property states." },
              { value: "tenants-by-entirety", label: "Tenants by the entirety", description: "For married couples, in states that allow it." },
            ]}
          />
        </>
      )}

      {isTrust && (
        <>
          <h2 className="section-title">About the trust</h2>
          <p className="section-hint">You'll find these on the first page of the trust document.</p>
          <div className="grid">
            <TextField label="Full name of the trust" placeholder="The Rivera Family Trust" value={v.trustName} onChange={(x) => f.set("trustName", x)} onBlur={() => f.touch("trustName")} error={e("trustName")} valid={!!v.trustName.trim()} />
            <div className="grid grid-2">
              <TextField label="Date established" placeholder="MM/DD/YYYY" mask={formatDate} inputMode="numeric" value={v.trustDate} onChange={(x) => f.set("trustDate", x)} onBlur={() => f.touch("trustDate")} error={e("trustDate")} valid={!!trustDateIso && !errors.trustDate} mono />
              {v.tinEditing ? (
                <TextField label="Trust tax ID" hint="The trust's EIN, or the grantor's SSN for most revocable trusts." placeholder="12-3456789" mask={formatTaxId} inputMode="numeric" value={v.tin} onChange={(x) => f.set("tin", x)} onBlur={() => f.touch("tin")} error={e("tin")} valid={v.tin.replace(/\D/g, "").length === 9} mono />
              ) : (
                <OnFile label="Trust tax ID" last4={a.trust!.tin!.last4} onChange={() => f.set("tinEditing", true)} />
              )}
            </div>
            <SelectField label="State whose law governs the trust" value={v.governingState} onChange={(x) => f.set("governingState", x)} options={STATE_OPTIONS} error={e("governingState")} />
          </div>
          <div style={{ marginTop: 8 }}>
            <YesNo question="Is this a revocable trust?" detail="A living trust you can change or cancel. Most family trusts are." value={v.revocable} onChange={(x) => f.set("revocable", x)} error={e("revocable")} />
          </div>
        </>
      )}

      {isIra && (
        <>
          <h2 className="section-title">Beneficiaries</h2>
          <p className="section-hint">Who inherits this IRA. Shares must add up to 100% for primary, and separately for contingent (backup) beneficiaries.</p>
          {(["primary", "contingent"] as const).map((designation) => {
            const rows = v.benes.filter((b) => b.designation === designation);
            const t = total(designation);
            const errKey = designation === "primary" ? "benePrimary" : "beneContingent";
            if (designation === "contingent" && rows.length === 0)
              return (
                <button key={designation} type="button" className="btn btn-outline" style={{ marginTop: 14 }} onClick={() => f.set("benes", [...v.benes, newRow("contingent", "100")])}>
                  <Plus /> Add a contingent beneficiary
                </button>
              );
            return (
              <div key={designation} style={{ marginTop: designation === "contingent" ? 24 : 0 }}>
                <div className="field-label" style={{ marginBottom: 10 }}>{designation === "primary" ? "Primary" : "Contingent"}</div>
                {rows.map((b, i) => (
                  <div className="bene" key={b.key}>
                    <div className="bene-head">
                      <span>{b.name.trim() || `${designation === "primary" ? "Primary" : "Contingent"} beneficiary ${i + 1}`}</span>
                      <button type="button" className="btn-link" style={{ color: "var(--muted)" }} aria-label="Remove beneficiary" onClick={() => f.set("benes", v.benes.filter((x) => x.key !== b.key))}>
                        <Trash />
                      </button>
                    </div>
                    <div className="grid grid-2">
                      <TextField label="Full name" value={b.name} onChange={(x) => setBene(b.key, { name: x })} error={f.attempted ? errors[`bene.${b.key}.name`] : undefined} />
                      <SelectField label="Relationship" optional value={b.relationship} onChange={(x) => setBene(b.key, { relationship: x })} options={RELATIONSHIPS.map((r) => ({ value: r, label: r }))} />
                      <TextField label="Date of birth" optional placeholder="MM/DD/YYYY" mask={formatDate} inputMode="numeric" value={b.dob} onChange={(x) => setBene(b.key, { dob: x })} error={errors[`bene.${b.key}.dob`]} mono />
                      <TextField label="Share" inputMode="numeric" value={b.percentage} onChange={(x) => setBene(b.key, { percentage: x.replace(/\D/g, "").slice(0, 3) })} error={f.attempted ? errors[`bene.${b.key}.percentage`] : undefined} suffix="%" mono />
                    </div>
                  </div>
                ))}
                {rows.length > 0 && (
                  <div className="meter" aria-live="polite">
                    <div className="meter-bar"><span className={t === 100 ? "ok" : t > 100 ? "over" : ""} style={{ width: `${Math.min(t, 100)}%` }} /></div>
                    <strong style={{ color: t === 100 ? "var(--success)" : t > 100 ? "var(--danger)" : "var(--warn)" }}>{t}%</strong>
                  </div>
                )}
                {errors[errKey] && (f.attempted || t > 100) && <div className="field-error" data-error="true" style={{ marginTop: 6 }}>{errors[errKey]}</div>}
                <button type="button" className="btn btn-outline" style={{ marginTop: 12 }} onClick={() => f.set("benes", [...v.benes, newRow(designation, rows.length === 0 ? "100" : "")])}>
                  <Plus /> {rows.length === 0 ? `Add a ${designation} beneficiary` : "Add another"}
                </button>
              </div>
            );
          })}
          {v.benes.filter((b) => b.designation === "primary").length === 0 && (
            <div style={{ marginTop: 14 }}>
              <Notice kind="warn">Without a beneficiary, this IRA may go through probate. We strongly recommend naming at least one.</Notice>
            </div>
          )}
        </>
      )}

      <h2 className="section-title">How will you fund it?</h2>
      <p className="section-hint">Nothing moves until you approve it. This just tells us what paperwork to prepare.</p>
      <Choices legend="Funding" hideLegend value={v.method} onChange={(x) => f.set("method", x)} columns={2} error={e("method")} options={fundingOptions} />

      {transfer && (
        <div className="grid grid-2" style={{ marginTop: 20 }}>
          <TextField label={v.method === "rollover" ? "Plan provider" : "Current firm"} placeholder={v.method === "rollover" ? "e.g. Fidelity, Vanguard" : "e.g. Fidelity"} value={v.fromFirm} onChange={(x) => f.set("fromFirm", x)} onBlur={() => f.touch("fromFirm")} error={e("fromFirm")} valid={!!v.fromFirm.trim()} />
          {v.acctNoEditing ? (
            <TextField label="Account number there" value={v.acctNo} onChange={(x) => f.set("acctNo", x.toUpperCase())} onBlur={() => f.touch("acctNo")} error={e("acctNo")} valid={acctNoProvided && !errors.acctNo} mono maxLength={24} />
          ) : (
            <OnFile label="Account number there" last4={a.funding!.fromAccountNumber!.last4} onChange={() => f.set("acctNoEditing", true)} />
          )}
          {v.method === "acat-transfer" && (
            <Segmented label="Transfer" value={v.transferType} onChange={(x) => f.set("transferType", x)} error={e("transferType")} options={[{ value: "full", label: "Everything" }, { value: "partial", label: "Part of it" }]} />
          )}
          <TextField label="Approximate value" optional prefix="$" inputMode="numeric" value={v.approx} mask={formatMoney} onChange={(x) => f.set("approx", x)} mono />
        </div>
      )}
      {transfer && (
        <div style={{ marginTop: 16 }}>
          <Notice kind="info">Have a recent statement from {v.fromFirm.trim() || "that firm"} handy. Your advisor will ask for a copy to make sure the transfer goes smoothly.</Notice>
        </div>
      )}
      {v.method === "ach" && (
        <div style={{ marginTop: 16 }}>
          <Notice kind="info">You'll link your bank securely with the custodian once the account is open. No bank details needed here.</Notice>
        </div>
      )}
    </StepFrame>
  );
}
