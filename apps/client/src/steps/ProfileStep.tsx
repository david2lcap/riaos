import type { InvestmentProfile } from "@riaos/module-onboarding/types";
import { Chips, Choices, Segmented, SelectField, TextField } from "../components/ui";
import { formatMoney, moneyFromNumber, parseMoney } from "../lib/format";
import { useForm } from "../lib/form";
import { checklistErrors, merge } from "./errors";
import { StepFrame, type StepCtx } from "./StepFrame";

type P = InvestmentProfile;

const RISK: { value: P["riskTolerance"]; label: string; desc: string }[] = [
  { value: "conservative", label: "Low", desc: "Protecting what I have matters most. I'm fine with lower returns to avoid losses." },
  { value: "moderately-conservative", label: "Low-mid", desc: "I can handle small dips, but I'd lose sleep over big ones." },
  { value: "moderate", label: "Medium", desc: "I want balance. I accept some ups and downs for steady growth." },
  { value: "moderately-aggressive", label: "Mid-high", desc: "I'm investing for growth and can ride out meaningful drops." },
  { value: "aggressive", label: "High", desc: "Maximum growth. A 30%+ drop wouldn't make me sell." },
];

const SOURCES: { value: P["sourceOfFunds"][number]; label: string }[] = [
  { value: "employment-income", label: "Salary or wages" },
  { value: "savings", label: "Savings" },
  { value: "investments", label: "Investment gains" },
  { value: "retirement-rollover", label: "Retirement plan" },
  { value: "inheritance", label: "Inheritance or gift" },
  { value: "business-sale", label: "Sale of a business" },
  { value: "other", label: "Other" },
];

export function ProfileStep({ ctx }: { ctx: StepCtx }) {
  const p = ctx.case.profile;
  const f = useForm(() => ({
    objective: p.objective,
    risk: p.riskTolerance,
    horizon: p.timeHorizon,
    liquidity: p.liquidityNeeds,
    experience: p.investmentExperience,
    income: moneyFromNumber(p.annualIncome),
    netWorth: moneyFromNumber(p.netWorth),
    liquid: moneyFromNumber(p.liquidNetWorth),
    bracket: p.federalTaxBracket === undefined ? "" : String(p.federalTaxBracket),
    sources: p.sourceOfFunds ?? [],
  }));
  const v = f.values;
  const income = parseMoney(v.income);
  const netWorth = parseMoney(v.netWorth);
  const liquid = parseMoney(v.liquid);

  const { errors: cl } = checklistErrors(
    ctx,
    (d) => {
      d.profile = {
        objective: v.objective, riskTolerance: v.risk, timeHorizon: v.horizon, liquidityNeeds: v.liquidity,
        investmentExperience: v.experience, annualIncome: income, netWorth, liquidNetWorth: liquid, sourceOfFunds: v.sources,
      };
    },
    { ...v, sources: v.sources.length ? "x" : "" },
    (i) =>
      ({
        objective: "objective", riskTolerance: "risk", timeHorizon: "horizon", liquidityNeeds: "liquidity", investmentExperience: "experience",
        annualIncome: "income", netWorth: "netWorth", liquidNetWorth: "liquid", sourceOfFunds: "sources",
      })[i.field],
  );
  const errors = merge({}, cl);
  if (errors.liquid && errors.liquid !== "Required") errors.liquid = "Can't be more than your total net worth";
  const e = (k: string) => f.shown(errors, k);
  const risk = RISK.find((r) => r.value === v.risk);
  const riskIndex = RISK.findIndex((r) => r.value === v.risk);

  return (
    <StepFrame
      ctx={ctx}
      eyebrow="Investing"
      title="Your investment profile"
      lede="This helps your advisor recommend investments that fit you. There are no wrong answers."
      onContinue={async () => {
        f.setAttempted(true);
        if (Object.keys(errors).length) return false;
        await ctx.save((api) =>
          api.setProfile({
            objective: v.objective, riskTolerance: v.risk, timeHorizon: v.horizon, liquidityNeeds: v.liquidity, investmentExperience: v.experience,
            annualIncome: income, netWorth, liquidNetWorth: liquid, sourceOfFunds: v.sources,
            ...(v.bracket ? { federalTaxBracket: Number(v.bracket) } : {}),
          }),
        );
        return true;
      }}
    >
      <Choices
        legend="What's your main goal for this money?"
        value={v.objective}
        onChange={(x) => f.set("objective", x)}
        columns={2}
        error={e("objective")}
        options={[
          { value: "capital-preservation", label: "Keep it safe", description: "Preserve what I have" },
          { value: "income", label: "Generate income", description: "Steady payouts to live on" },
          { value: "growth-and-income", label: "Balanced", description: "Some growth, some income" },
          { value: "growth", label: "Grow it", description: "Build wealth over time" },
          { value: "aggressive-growth", label: "Grow it fast", description: "Maximum long-term growth" },
        ]}
      />

      <div className="field" style={{ marginTop: 28 }} data-error={e("risk") ? "true" : undefined}>
        <span className="field-label">If your portfolio dropped 20% in a month, how comfortable would you be?</span>
        <div className="field-hint">Pick the level of risk you're comfortable taking.</div>
        <div className="scale" role="radiogroup" aria-label="Risk tolerance" aria-invalid={e("risk") ? true : undefined}>
          {RISK.map((r, i) => (
            <button key={r.value} type="button" role="radio" aria-checked={v.risk === r.value} onClick={() => f.set("risk", r.value)}>
              <span className="bars">{[0, 1, 2, 3, 4].map((b) => <i key={b} className={b <= i && i <= riskIndex ? "on" : ""} style={{ height: 4 + b * 3 }} />)}</span>
              {r.label}
            </button>
          ))}
        </div>
        <div className="scale-desc">{risk ? risk.desc : <span style={{ color: "var(--muted)" }}>Tap a level to see what it means.</span>}</div>
        {e("risk") && <div className="field-error">{e("risk")}</div>}
      </div>

      <div className="grid" style={{ marginTop: 20, gap: 20 }}>
        <Segmented label="When do you expect to need most of this money?" value={v.horizon} onChange={(x) => f.set("horizon", x)} error={e("horizon")}
          options={[{ value: "under-3-years", label: "< 3 yrs" }, { value: "3-5-years", label: "3–5 yrs" }, { value: "6-10-years", label: "6–10 yrs" }, { value: "over-10-years", label: "10+ yrs" }]} />
        <Segmented label="How likely are you to need cash from it unexpectedly?" value={v.liquidity} onChange={(x) => f.set("liquidity", x)} error={e("liquidity")}
          options={[{ value: "low", label: "Unlikely" }, { value: "medium", label: "Possibly" }, { value: "high", label: "Likely" }]} />
        <Segmented label="How much investing experience do you have?" value={v.experience} onChange={(x) => f.set("experience", x)} error={e("experience")}
          options={[{ value: "none", label: "None" }, { value: "limited", label: "Some" }, { value: "good", label: "Good" }, { value: "extensive", label: "Extensive" }]} />
      </div>

      <h2 className="section-title">Your finances</h2>
      <p className="section-hint">Household figures. Rough estimates are fine.</p>
      <div className="grid grid-2">
        <TextField label="Annual income" prefix="$" inputMode="numeric" mask={formatMoney} value={v.income} onChange={(x) => f.set("income", x)} onBlur={() => f.touch("income")} error={e("income")} valid={income !== undefined} mono />
        <SelectField label="Federal tax bracket" optional value={v.bracket} onChange={(x) => f.set("bracket", x)} placeholder="Not sure"
          options={[10, 12, 22, 24, 32, 35, 37].map((b) => ({ value: String(b), label: `${b}%` }))} />
        <TextField label="Total net worth" hint="Everything you own minus what you owe" prefix="$" inputMode="numeric" mask={formatMoney} value={v.netWorth} onChange={(x) => f.set("netWorth", x)} onBlur={() => f.touch("netWorth")} error={e("netWorth")} valid={netWorth !== undefined} mono />
        <TextField label="Liquid net worth" hint="Excluding your home and other hard-to-sell assets" prefix="$" inputMode="numeric" mask={formatMoney} value={v.liquid} onChange={(x) => f.set("liquid", x)} onBlur={() => f.touch("liquid")} error={e("liquid")} valid={liquid !== undefined && !errors.liquid} mono />
      </div>

      <div style={{ marginTop: 24 }}>
        <Chips label="Where is the money coming from?" hint="Choose all that apply." values={v.sources} onChange={(x) => f.set("sources", x)} options={SOURCES} error={e("sources")} />
      </div>
    </StepFrame>
  );
}
