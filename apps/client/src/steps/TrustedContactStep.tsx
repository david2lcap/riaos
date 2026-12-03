import { Choices, Notice, TextField } from "../components/ui";
import { formatPhone } from "../lib/format";
import { useForm } from "../lib/form";
import { StepFrame, type StepCtx } from "./StepFrame";

export function TrustedContactStep({ ctx }: { ctx: StepCtx }) {
  const t = ctx.case.trustedContact;
  const f = useForm(() => ({
    choice: t ? (t.declined ? "decline" : "add") : (undefined as "add" | "decline" | undefined),
    name: t && !t.declined ? t.name : "",
    relationship: t && !t.declined ? (t.relationship ?? "") : "",
    phone: t && !t.declined && t.phone ? formatPhone(t.phone) : "",
    email: t && !t.declined ? (t.email ?? "") : "",
  }));
  const v = f.values;

  const errors: Record<string, string> = {};
  if (!v.choice) errors.choice = "Please choose one";
  if (v.choice === "add") {
    if (!v.name.trim()) errors.name = "Required";
    if (v.phone && v.phone.replace(/\D/g, "").length !== 10) errors.phone = "Enter a 10-digit phone number";
    if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email.trim())) errors.email = "Enter a valid email address";
    if (!v.phone && !v.email) errors.phone = "Add a phone number or email";
  }
  const e = (k: string) => f.shown(errors, k);

  return (
    <StepFrame
      ctx={ctx}
      eyebrow="Investing"
      title="Add a trusted contact"
      lede="Someone we can reach if we can't get hold of you, or if we're ever worried about your wellbeing or possible fraud."
      onContinue={async () => {
        f.setAttempted(true);
        if (Object.keys(errors).length) return false;
        await ctx.save((api) =>
          api.setTrustedContact(
            v.choice === "decline"
              ? { declined: true }
              : { declined: false, name: v.name.trim(), relationship: v.relationship.trim() || undefined, phone: v.phone || undefined, email: v.email.trim() || undefined },
          ),
        );
        return true;
      }}
    >
      <Notice kind="info">A trusted contact <strong>can't</strong> see your accounts or make any changes. This is a safeguard recommended by FINRA.</Notice>
      <Choices
        legend="Trusted contact"
        hideLegend
        value={v.choice}
        onChange={(x) => f.set("choice", x)}
        columns={2}
        error={e("choice")}
        options={[
          { value: "add", label: "Add someone", description: "A family member or close friend" },
          { value: "decline", label: "I'd rather not", description: "You can add one later" },
        ]}
      />
      {v.choice === "add" && (
        <div className="grid grid-2" style={{ marginTop: 20 }}>
          <TextField label="Full name" value={v.name} onChange={(x) => f.set("name", x)} onBlur={() => f.touch("name")} error={e("name")} valid={!!v.name.trim()} />
          <TextField label="Relationship" optional placeholder="e.g. Sister" value={v.relationship} onChange={(x) => f.set("relationship", x)} />
          <TextField label="Phone" inputMode="tel" mask={formatPhone} placeholder="(555) 555-0100" value={v.phone} onChange={(x) => f.set("phone", x)} onBlur={() => f.touch("phone")} error={e("phone")} mono />
          <TextField label="Email" optional type="email" inputMode="email" value={v.email} onChange={(x) => f.set("email", x)} onBlur={() => f.touch("email")} error={e("email")} />
        </div>
      )}
    </StepFrame>
  );
}
