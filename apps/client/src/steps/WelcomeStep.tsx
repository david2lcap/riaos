import { Clock, Doc, IdCard, Lock, Shield } from "../components/icons";
import { firstName } from "../lib/format";
import { ACCOUNT_TYPE_LABEL } from "../lib/options";
import { StepFrame, type StepCtx } from "./StepFrame";

export function WelcomeStep({ ctx, resuming }: { ctx: StepCtx; resuming: boolean }) {
  const c = ctx.case;
  const people = c.people.filter((p) => c.accounts.some((a) => a.ownerIds.includes(p.id) || a.trust?.trusteeIds.includes(p.id)));
  const transfers = c.accounts.some((a) => a.funding?.method === "acat-transfer" || a.funding?.method === "rollover");
  const names = people.map((p) => firstName(p.firstName, "")).filter(Boolean);
  const greeting = names.length ? `Welcome, ${names.join(" & ")}` : "Welcome";

  return (
    <StepFrame
      ctx={ctx}
      title={resuming ? "Welcome back" : greeting}
      lede={
        resuming
          ? "Your progress is saved. Pick up right where you left off."
          : `${c.firm.name} is setting up your new accounts. This takes about 10 minutes, and your progress saves as you go.`
      }
      continueLabel={resuming ? "Continue" : "Let's get started"}
      onContinue={() => true}
      hideBack
    >
      <div className="card" style={{ marginBottom: 24 }}>
        <p className="field-label" style={{ marginTop: 0 }}>We're opening</p>
        <ul style={{ margin: "4px 0 0", paddingLeft: 18, color: "var(--ink-2)" }}>
          {c.accounts.map((a) => (
            <li key={a.id}>{a.nickname ?? ACCOUNT_TYPE_LABEL[a.type]}</li>
          ))}
        </ul>
      </div>

      <p className="field-label">Have these handy</p>
      <ul className="checklist-prep">
        <li>
          <span className="prep-icon"><IdCard /></span>
          <span><div className="prep-title">Driver's license or passport</div><div className="prep-desc">{people.length > 1 ? "For each account owner" : "To verify your identity"}</div></span>
        </li>
        <li>
          <span className="prep-icon"><Lock /></span>
          <span><div className="prep-title">Social Security number{people.length > 1 ? "s" : ""}</div><div className="prep-desc">Encrypted as soon as you enter it</div></span>
        </li>
        <li>
          <span className="prep-icon"><Doc /></span>
          <span><div className="prep-title">{transfers ? "Statements for accounts you're transferring" : "Beneficiary details"}</div><div className="prep-desc">{transfers ? "The account number is on the first page" : "Names and dates of birth"}</div></span>
        </li>
      </ul>
      <div className="trust-row">
        <span><Shield width={16} height={16} /> Bank-level encryption</span>
        <span><Clock width={16} height={16} /> About 10 minutes</span>
      </div>
    </StepFrame>
  );
}
