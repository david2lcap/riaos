import { useState } from "react";
import type { AccountType } from "@riaos/module-onboarding/types";
import { Arrow, Back, Check, Plus, Trash } from "../components/icons";
import { Chips, Notice, SelectField, Spinner, TextField } from "../components/ui";
import { ApiError } from "../lib/api";
import { focusFirstError } from "../lib/form";
import { ACCOUNT_TYPE_LABEL } from "../lib/options";
import type { AdvisorApi } from "./api";
import { CopyLink } from "./CopyLink";
import { linkProps, navigate } from "./router";

interface PersonDraft { key: string; firstName: string; lastName: string; email: string }
interface AccountDraft { key: string; type: AccountType | ""; nickname: string; people: string[] }

let seq = 0;
const k = () => `k${++seq}`;
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());

export function NewCase({ api }: { api: AdvisorApi }) {
  const [household, setHousehold] = useState("");
  const [people, setPeople] = useState<PersonDraft[]>([{ key: k(), firstName: "", lastName: "", email: "" }]);
  const [accounts, setAccounts] = useState<AccountDraft[]>([{ key: k(), type: "", nickname: "", people: [] }]);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ id: string; url: string; expiresAt: string } | null>(null);

  const label = (p: PersonDraft) => [p.firstName, p.lastName].filter(Boolean).join(" ") || "Unnamed";
  const errors: Record<string, string> = {};
  if (!household.trim()) errors.household = "Required";
  people.forEach((p) => {
    if (!p.firstName.trim()) errors[`${p.key}.first`] = "Required";
    if (!p.lastName.trim()) errors[`${p.key}.last`] = "Required";
    if (!p.email.trim()) errors[`${p.key}.email`] = "Needed to sign the agreement";
    else if (!emailOk(p.email)) errors[`${p.key}.email`] = "Enter a valid email";
  });
  accounts.forEach((a) => {
    if (!a.type) errors[`${a.key}.type`] = "Choose an account type";
    const n = a.people.filter((id) => people.some((p) => p.key === id)).length;
    if (a.type === "joint" && n < 2) errors[`${a.key}.people`] = "Joint accounts need at least two owners";
    else if (a.type === "trust" && n < 1) errors[`${a.key}.people`] = "Choose at least one trustee";
    else if (a.type && a.type !== "joint" && a.type !== "trust" && n !== 1) errors[`${a.key}.people`] = "Choose exactly one owner";
  });
  if (accounts.length === 0) errors.accounts = "Add at least one account";
  const e = (key: string) => (attempted ? errors[key] : undefined);

  const create = async () => {
    setAttempted(true);
    setError(null);
    if (Object.keys(errors).length) return focusFirstError();
    setBusy(true);
    try {
      const c = await api.create({ householdName: household.trim() });
      const ids: Record<string, string> = {};
      for (const p of people) {
        const updated = await api.addPerson(c.id, { firstName: p.firstName.trim(), lastName: p.lastName.trim(), email: p.email.trim() });
        ids[p.key] = updated.people.at(-1)!.id;
      }
      for (const a of accounts) {
        const mapped = a.people.map((key) => ids[key]).filter(Boolean) as string[];
        await api.addAccount(c.id, {
          type: a.type,
          ...(a.nickname.trim() ? { nickname: a.nickname.trim() } : {}),
          ...(a.type === "trust" ? { ownerIds: [], trust: { trusteeIds: mapped } } : { ownerIds: mapped }),
        });
      }
      const invite = await api.invite(c.id);
      setCreated({ id: c.id, url: invite.url ?? `${window.location.origin}/onboard/${invite.token}`, expiresAt: invite.expiresAt });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  if (created) {
    const first = people.map((p) => p.firstName.trim()).filter(Boolean).join(" & ");
    return (
      <div className="step" style={{ maxWidth: 640, margin: "0 auto" }}>
        <div className="done-mark" style={{ margin: "8px 0 20px" }}><Check width={34} height={34} /></div>
        <h1 style={{ fontSize: 28, margin: "0 0 8px", letterSpacing: "-0.02em" }}>Ready to send to {first || "your client"}</h1>
        <p className="lede">Copy this secure link into your email to the client. It's shown only once. If it gets lost, you can create a new one from the case page (the old link stops working).</p>
        <CopyLink url={created.url} expiresAt={created.expiresAt} />
        <div className="action-row" style={{ marginTop: 20 }}>
          <button type="button" className="btn btn-primary" onClick={() => navigate(`/advisor/cases/${created.id}`)}>Go to case <Arrow /></button>
          <button type="button" className="btn btn-outline" onClick={() => navigate(`/advisor/cases/${created.id}/edit`)}>Fill it in with them now</button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 820, margin: "0 auto" }}>
      <a className="back-link" {...linkProps("/advisor")}><Back /> Onboarding</a>
      <div className="page-head"><div><h1>New onboarding</h1><p>Tell us who's opening what. The client fills in the rest through their secure link.</p></div></div>
      {error && <Notice kind="error" title="Couldn't create the case">{error}</Notice>}

      <section className="panel">
        <div className="panel-head"><h2>Household</h2></div>
        <div className="panel-body">
          <TextField label="Household name" placeholder="e.g. Rivera Household" value={household} onChange={setHousehold} error={e("household")} />
        </div>
      </section>

      <section className="panel">
        <div className="panel-head"><h2>People</h2><span className="field-hint" style={{ margin: 0 }}>Account owners and trustees</span></div>
        <div className="panel-body">
          {people.map((p) => (
            <div className="builder-row" key={p.key}>
              <TextField label="First name" value={p.firstName} onChange={(v) => setPeople(people.map((x) => (x.key === p.key ? { ...x, firstName: v } : x)))} error={e(`${p.key}.first`)} />
              <TextField label="Last name" value={p.lastName} onChange={(v) => setPeople(people.map((x) => (x.key === p.key ? { ...x, lastName: v } : x)))} error={e(`${p.key}.last`)} />
              <TextField label="Email" type="email" inputMode="email" value={p.email} onChange={(v) => setPeople(people.map((x) => (x.key === p.key ? { ...x, email: v } : x)))} error={e(`${p.key}.email`)} />
              <button type="button" className="icon-btn" aria-label={`Remove ${label(p)}`} disabled={people.length === 1}
                onClick={() => { setPeople(people.filter((x) => x.key !== p.key)); setAccounts(accounts.map((a) => ({ ...a, people: a.people.filter((id) => id !== p.key) }))); }}>
                <Trash />
              </button>
            </div>
          ))}
          <button type="button" className="btn btn-outline btn-sm" style={{ marginTop: 12 }} onClick={() => setPeople([...people, { key: k(), firstName: "", lastName: people[0]?.lastName ?? "", email: "" }])}>
            <Plus /> Add a person
          </button>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head"><h2>Accounts to open at Schwab</h2></div>
        <div className="panel-body">
          {accounts.map((a) => (
            <div className="bene" key={a.key}>
              <div className="bene-head">
                <span>{a.nickname.trim() || (a.type ? ACCOUNT_TYPE_LABEL[a.type] : "New account")}</span>
                <button type="button" className="btn-link" style={{ color: "var(--muted)" }} aria-label="Remove account" onClick={() => setAccounts(accounts.filter((x) => x.key !== a.key))}><Trash /></button>
              </div>
              <div className="grid grid-2">
                <SelectField label="Account type" value={a.type} onChange={(v) => setAccounts(accounts.map((x) => (x.key === a.key ? { ...x, type: v as AccountType } : x)))}
                  options={Object.entries(ACCOUNT_TYPE_LABEL).map(([value, l]) => ({ value, label: l }))} error={e(`${a.key}.type`)} />
                <TextField label="Nickname" optional placeholder="e.g. Maria's Roth IRA" value={a.nickname} onChange={(v) => setAccounts(accounts.map((x) => (x.key === a.key ? { ...x, nickname: v } : x)))} />
              </div>
              <div style={{ marginTop: 14 }}>
                <Chips
                  label={a.type === "trust" ? "Trustees" : a.type === "joint" ? "Owners" : "Owner"}
                  values={a.people}
                  onChange={(v) => setAccounts(accounts.map((x) => (x.key === a.key ? { ...x, people: a.type === "joint" || a.type === "trust" ? v : v.slice(-1) } : x)))}
                  options={people.map((p) => ({ value: p.key, label: label(p) }))}
                  error={e(`${a.key}.people`)}
                />
              </div>
            </div>
          ))}
          {e("accounts") && <div className="field-error" data-error="true">{e("accounts")}</div>}
          <button type="button" className="btn btn-outline btn-sm" style={{ marginTop: 12 }} onClick={() => setAccounts([...accounts, { key: k(), type: "", nickname: "", people: [] }])}>
            <Plus /> Add an account
          </button>
        </div>
      </section>

      <div className="action-row" style={{ justifyContent: "flex-end" }}>
        <a className="btn btn-ghost" {...linkProps("/advisor")}>Cancel</a>
        <button type="button" className="btn btn-primary" onClick={create} disabled={busy}>
          {busy ? <Spinner /> : null} Create & get client link {!busy && <Arrow />}
        </button>
      </div>
    </div>
  );
}
