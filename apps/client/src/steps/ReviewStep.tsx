import type { ChecklistItem } from "@riaos/module-onboarding/requirements";
import { IRA_TYPES, type AccountType } from "@riaos/module-onboarding/types";
import { useState } from "react";
import { Check } from "../components/icons";
import { Notice } from "../components/ui";
import { formatPhone, fromIsoDate } from "../lib/format";
import { ACCOUNT_TYPE_LABEL } from "../lib/options";
import { fullName, itemsForStep, shortMessage, type Step } from "../lib/steps";
import { StepFrame, type StepCtx } from "./StepFrame";

const ADVISOR_FIELDS = new Set(["accounts", "ownerIds", "trust.trusteeIds", "agreement"]);
const money = (n: number | undefined) => (n === undefined ? "—" : `$${n.toLocaleString("en-US")}`);
const label = (s: string | undefined) => (s ? s.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()) : "—");

export function stepFor(steps: Step[], item: ChecklistItem): Step | undefined {
  return steps.find((s) => itemsForStep(s, [item]).length > 0);
}

export function ReviewStep({ ctx }: { ctx: StepCtx }) {
  const [confirmed, setConfirmed] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const c = ctx.case;
  const required = ctx.checklist.items.filter((i) => i.severity === "required");
  const clientTodo = required.filter((i) => !ADVISOR_FIELDS.has(i.field) && i.section !== "agreement");
  const advisorTodo = required.filter((i) => ADVISOR_FIELDS.has(i.field) && i.section !== "agreement");
  const stepsByKind = (kind: Step["kind"]) => ctx.steps.filter((s) => s.kind === kind);

  const sectionOk = (steps: Step[]) => steps.every((s) => itemsForStep(s, required).length === 0);
  const Head = ({ title, steps, editTo }: { title: string; steps: Step[]; editTo?: string }) => (
    <div className="review-head">
      <h3>
        {title}
        <span className={`status-pill ${sectionOk(steps) ? "ok" : "todo"}`}>{sectionOk(steps) ? "Complete" : "Needs info"}</span>
      </h3>
      {editTo && <button type="button" className="btn-link" onClick={() => ctx.goTo(editTo)}>Edit</button>}
    </div>
  );

  const kycSteps = ctx.steps.filter((s) => s.personId);
  const personIds = [...new Set(kycSteps.map((s) => s.personId!))];

  return (
    <StepFrame
      ctx={ctx}
      eyebrow="Almost done"
      title="Review & submit"
      lede="Take a quick look. You can edit anything before you submit."
      continueLabel={ctx.mode === "advisor" ? "Back to case" : "Submit to my advisor"}
      onContinue={async () => {
        if (ctx.mode === "advisor") {
          ctx.exit();
          return false;
        }
        setAttempted(true);
        if (clientTodo.length || !confirmed) return false;
        await ctx.save((api) => api.submit());
        return false; // App switches to the done screen when the case status changes.
      }}
    >
      {clientTodo.length > 0 ? (
        <Notice kind="warn" title={`${clientTodo.length} thing${clientTodo.length > 1 ? "s" : ""} still needed`}>
          <ul>
            {clientTodo.map((i, n) => {
              const s = stepFor(ctx.steps, i);
              return (
                <li key={n}>
                  {i.message}{" "}
                  {s && <button type="button" className="btn-link" onClick={() => ctx.goTo(s.id)}>Fix</button>}
                </li>
              );
            })}
          </ul>
        </Notice>
      ) : (
        <Notice kind="success" title="Everything we need is here">Confirm below and submit. Your advisor will take it from there.</Notice>
      )}
      {advisorTodo.length > 0 && <Notice kind="info">Your advisor will finish a couple of details on their side: {advisorTodo.map(shortMessage).join("; ").toLowerCase()}.</Notice>}

      {personIds.map((pid) => {
        const p = c.people.find((x) => x.id === pid)!;
        const steps = kycSteps.filter((s) => s.personId === pid);
        return (
          <section className="review-section" key={pid}>
            <Head title={fullName(p) || "Account holder"} steps={steps} editTo={steps[0]?.id} />
            <dl className="kv">
              <dt>Date of birth</dt><dd>{fromIsoDate(p.dateOfBirth) || "—"}</dd>
              <dt>SSN</dt><dd className="mono">{p.ssn ? `•••-••-${p.ssn.last4}` : "—"}</dd>
              <dt>Email</dt><dd>{p.email ?? "—"}</dd>
              <dt>Phone</dt><dd>{p.phone ? formatPhone(p.phone) : "—"}</dd>
              <dt>Home</dt><dd>{p.residentialAddress ? `${p.residentialAddress.line1}${p.residentialAddress.line2 ? `, ${p.residentialAddress.line2}` : ""}, ${p.residentialAddress.city}, ${p.residentialAddress.state} ${p.residentialAddress.postalCode}` : "—"}</dd>
              <dt>Work</dt><dd>{p.employment ? [label(p.employment.status), p.employment.occupation, p.employment.employer].filter(Boolean).join(" · ") : "—"}</dd>
              <dt>Photo ID</dt><dd>{p.governmentId ? `${label(p.governmentId.type)} •••• ${p.governmentId.number.last4}, expires ${fromIsoDate(p.governmentId.expirationDate)}` : "—"}</dd>
            </dl>
          </section>
        );
      })}

      {c.accounts.map((a) => {
        const s = ctx.steps.find((x) => x.accountId === a.id)!;
        const primaries = a.beneficiaries.filter((b) => b.designation === "primary");
        const contingents = a.beneficiaries.filter((b) => b.designation === "contingent");
        return (
          <section className="review-section" key={a.id}>
            <Head title={a.nickname ?? ACCOUNT_TYPE_LABEL[a.type] ?? a.type} steps={[s]} editTo={s.id} />
            <dl className="kv">
              <dt>Type</dt><dd>{ACCOUNT_TYPE_LABEL[a.type]}</dd>
              {a.type === "joint" && (<><dt>Ownership</dt><dd>{a.jointTenancy === "jtwros" ? "Joint with right of survivorship" : label(a.jointTenancy)}</dd></>)}
              {a.trust && (<><dt>Trust</dt><dd>{a.trust.name ?? "—"}{a.trust.dateEstablished ? `, dated ${fromIsoDate(a.trust.dateEstablished)}` : ""}</dd></>)}
              {IRA_TYPES.includes(a.type as AccountType) && (
                <>
                  <dt>Beneficiaries</dt>
                  <dd>
                    {primaries.length ? primaries.map((b) => `${b.name} (${b.percentage}%)`).join(", ") : "None named"}
                    {contingents.length > 0 && <div style={{ color: "var(--muted)" }}>Contingent: {contingents.map((b) => `${b.name} (${b.percentage}%)`).join(", ")}</div>}
                  </dd>
                </>
              )}
              <dt>Funding</dt>
              <dd>
                {a.funding
                  ? a.funding.method === "acat-transfer" || a.funding.method === "rollover"
                    ? `${a.funding.method === "rollover" ? "Rollover" : "Transfer"} from ${a.funding.fromFirm ?? "—"}${a.funding.fromAccountNumber ? ` •••• ${a.funding.fromAccountNumber.last4}` : ""}`
                    : label(a.funding.method === "ach" ? "bank-transfer" : a.funding.method)
                  : "—"}
              </dd>
            </dl>
          </section>
        );
      })}

      <section className="review-section">
        <Head title="Investment profile" steps={stepsByKind("profile")} editTo="profile" />
        <dl className="kv">
          <dt>Goal</dt><dd>{label(c.profile.objective)}</dd>
          <dt>Risk tolerance</dt><dd>{label(c.profile.riskTolerance)}</dd>
          <dt>Time horizon</dt><dd>{label(c.profile.timeHorizon)}</dd>
          <dt>Income</dt><dd>{money(c.profile.annualIncome)}</dd>
          <dt>Net worth</dt><dd>{money(c.profile.netWorth)} <span style={{ color: "var(--muted)" }}>({money(c.profile.liquidNetWorth)} liquid)</span></dd>
        </dl>
      </section>

      <section className="review-section">
        <Head title="Trusted contact" steps={stepsByKind("trusted-contact")} editTo="trusted-contact" />
        <dl className="kv">
          <dt>Contact</dt>
          <dd>{!c.trustedContact ? "—" : c.trustedContact.declined ? "Declined" : `${c.trustedContact.name}${c.trustedContact.relationship ? ` (${c.trustedContact.relationship})` : ""}`}</dd>
        </dl>
      </section>

      {ctx.mode === "client" && <label className="confirm" data-error={attempted && !confirmed ? "true" : undefined}>
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        <span>
          I confirm this information is true and complete to the best of my knowledge.
          {attempted && !confirmed && <span className="field-error" style={{ marginTop: 4 }}>Please confirm to submit</span>}
        </span>
      </label>}
      {ctx.mode === "client" && confirmed && clientTodo.length === 0 && (
        <p className="saved" style={{ marginTop: 12 }}><Check width={14} height={14} /> Ready to submit</p>
      )}
    </StepFrame>
  );
}
