import type { Checklist } from "@riaos/module-onboarding/requirements";
import type { OpeningPacket } from "@riaos/module-onboarding/ports";
import { IRA_TYPES, type AccountType, type CaseStatus } from "@riaos/module-onboarding/types";
import { Fragment, useCallback, useEffect, useState } from "react";
import { Alert, Back, Check, Doc, Info, Plus, Trash } from "../components/icons";
import { Chips, Notice, SelectField, Spinner, TextField } from "../components/ui";
import { ApiError } from "../lib/api";
import { formatPhone, fromIsoDate } from "../lib/format";
import { ACCOUNT_TYPE_LABEL } from "../lib/options";
import { fullName } from "../lib/steps";
import type { AdvisorApi, AdvisorCase, AuditEntry, User } from "./api";
import { CopyLink } from "./CopyLink";
import { actionLabel, actorLabel, dateTime, relativeTime, STATUS } from "./format";
import { PacketModal } from "./PacketModal";
import { linkProps, navigate } from "./router";

const EDITABLE: CaseStatus[] = ["collecting", "in-review", "agreement-out", "ready-to-open"];
const STAGES: { label: string; statuses: CaseStatus[] }[] = [
  { label: "Collecting", statuses: ["collecting"] },
  { label: "Review", statuses: ["in-review"] },
  { label: "Agreement", statuses: ["agreement-out"] },
  { label: "Ready to open", statuses: ["ready-to-open"] },
  { label: "At Schwab", statuses: ["submitted"] },
  { label: "Complete", statuses: ["complete"] },
];

export function CaseDetail({ api, id, user }: { api: AdvisorApi; id: string; user: User }) {
  const [c, setC] = useState<AdvisorCase | null>(null);
  const [checklist, setChecklist] = useState<Checklist | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [selfie, setSelfie] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; details?: string[] } | null>(null);
  const [newLink, setNewLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [packet, setPacket] = useState<OpeningPacket | null>(null);

  const refresh = useCallback(async () => {
    const [cc, cl, au] = await Promise.all([api.get(id), api.checklist(id), api.audit(id)]);
    setC(cc);
    setChecklist(cl);
    setAudit(au.reverse());
    if (cc.selfie) api.selfie(id).then((s) => setSelfie(s.dataUrl)).catch(() => setSelfie(null));
    else setSelfie(null);
  }, [api, id]);

  useEffect(() => {
    refresh().catch((e) => setLoadError(e instanceof ApiError && e.status === 404 ? "This case doesn't exist." : e.message));
    const t = setInterval(() => void refresh().catch(() => {}), 15_000);
    return () => clearInterval(t);
  }, [refresh]);

  const run = async (name: string, fn: () => Promise<unknown>) => {
    setBusy(name);
    setError(null);
    try {
      await fn();
      await refresh();
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, "Something went wrong.");
      const details = Array.isArray(err.details) ? err.details.map((d: { message?: string }) => d.message ?? "").filter(Boolean) : undefined;
      setError({ message: err.message, details });
    } finally {
      setBusy(null);
    }
  };

  if (loadError) return <div className="empty"><h2>{loadError}</h2><a {...linkProps("/advisor")}>Back to onboarding</a></div>;
  if (!c || !checklist) return <div className="stack" style={{ maxWidth: 500 }}><div className="skeleton" /><div className="skeleton" style={{ width: "60%" }} /></div>;

  const s = STATUS[c.status];
  const editable = EDITABLE.includes(c.status);
  const stageIndex = STAGES.findIndex((st) => st.statuses.includes(c.status));
  const initials = c.householdName.replace(/household|family/gi, "").trim().split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

  return (
    <>
      <a className="back-link" {...linkProps("/advisor")}><Back /> Onboarding</a>
      <div className="case-head">
        <span className="avatar lg">{selfie ? <img src={selfie} alt={`${c.householdName} selfie`} /> : initials}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1>{c.householdName}</h1>
          <div className="meta">
            <span className={`pill ${s.tone}`}>{s.label}</span>
            <span>Opened {relativeTime(c.createdAt)}</span>
            <span>Advisor: {c.advisorId === user.id ? "You" : c.advisorId}</span>
          </div>
        </div>
      </div>

      {c.status !== "cancelled" && (
        <ol className="stages" aria-label="Stage">
          {STAGES.map((st, i) => (
            <li key={st.label} className={i < stageIndex || c.status === "complete" ? "done" : i === stageIndex ? "current" : ""}>
              <span className="dot">{(i < stageIndex || c.status === "complete") && <Check width={12} height={12} />}</span>
              {st.label}
            </li>
          ))}
        </ol>
      )}

      {error && (
        <Notice kind="error" title={error.message}>
          {error.details && error.details.length > 0 && <ul>{error.details.map((d, i) => <li key={i}>{d}</li>)}</ul>}
        </Notice>
      )}

      <ActionCard c={c} checklist={checklist} busy={busy} run={run} api={api} newLink={newLink} setNewLink={setNewLink} onPacket={setPacket} />

      <div className="two-col">
        <div>
          <PeoplePanel c={c} editable={editable} run={run} api={api} busy={busy} />
          <AccountsPanel c={c} editable={editable} run={run} api={api} busy={busy} />
          {editable && (
            <div className="action-row no-print" style={{ marginTop: 4 }}>
              <button type="button" className="btn btn-danger btn-sm" onClick={() => confirm(`Cancel the onboarding for ${c.householdName}? The client link will stop working.`) && run("cancel", () => api.cancel(c.id))}>
                Cancel this onboarding
              </button>
            </div>
          )}
        </div>
        <div>
          <ChecklistPanel c={c} checklist={checklist} />
          <section className="panel">
            <div className="panel-head"><h2>Activity</h2></div>
            <div className="panel-body">
              <ul className="activity">
                {groupActivity(audit).slice(0, 25).map(({ e, count }) => (
                  <li key={e.seq}>
                    <span className={`a-dot ${e.actor.startsWith("client:") ? "client" : ""}`} />
                    <span>
                      <strong>{actorLabel(e.actor, user.id)}</strong> {actionLabel(e.action).replace(/^./, (ch) => ch.toLowerCase())}
                      {count > 1 && <span className="tag">×{count}</span>}
                      <div className="a-when">{dateTime(e.at)}</div>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="field-hint" style={{ marginTop: 10 }}>From the tamper-evident audit log. Values like SSNs are never logged.</p>
            </div>
          </section>
        </div>
      </div>

      {packet && <PacketModal packet={packet} onClose={() => setPacket(null)} />}
    </>
  );
}

/** Collapse runs of the same person doing the same thing (newest first). */
function groupActivity(entries: AuditEntry[]) {
  const out: { e: AuditEntry; count: number }[] = [];
  for (const e of entries) {
    const last = out.at(-1);
    if (last && last.e.actor === e.actor && last.e.action === e.action) last.count++;
    else out.push({ e, count: 1 });
  }
  return out;
}

// ------------------------------------------------------------------ next-step card

function ActionCard(props: {
  c: AdvisorCase;
  checklist: Checklist;
  busy: string | null;
  run: (name: string, fn: () => Promise<unknown>) => Promise<void>;
  api: AdvisorApi;
  newLink: { url: string; expiresAt: string } | null;
  setNewLink: (l: { url: string; expiresAt: string } | null) => void;
  onPacket: (p: OpeningPacket) => void;
}) {
  const { c, checklist, busy, run, api } = props;
  const [fee, setFee] = useState(c.agreement.feeSchedule ?? "");
  const [numbers, setNumbers] = useState<Record<string, string>>({});
  const B = ({ name, children, kind = "primary", onClick, disabled }: { name: string; children: React.ReactNode; kind?: string; onClick: () => void; disabled?: boolean }) => (
    <button type="button" className={`btn btn-${kind} btn-sm`} disabled={!!busy || disabled} onClick={onClick}>
      {busy === name && <Spinner />} {children}
    </button>
  );
  const editLink = <B name="edit" kind="outline" onClick={() => navigate(`/advisor/cases/${c.id}/edit`)}>Fill in for client</B>;
  const createLink = (name: string) =>
    run(name, async () => {
      const inv = await api.invite(c.id);
      props.setNewLink({ url: inv.url ?? `${window.location.origin}/onboard/${inv.token}`, expiresAt: inv.expiresAt });
    });
  const agreementForm = (
    <div style={{ maxWidth: 360, marginBottom: 14 }}>
      <TextField label="Fee schedule for the agreement" optional placeholder="e.g. Standard tiered, 1.00% first $1M" value={fee} onChange={setFee} />
    </div>
  );

  switch (c.status) {
    case "collecting": {
      const active = c.invite?.active;
      return (
        <section className="action-card">
          <h2>{checklist.informationComplete ? "Everything's in. Ready when you are." : "Waiting on the client"}</h2>
          <p>
            {checklist.informationComplete
              ? "All required information is complete. You can send the agreement now, or wait for the client to submit."
              : active
                ? `Their secure link is active until ${dateTime(c.invite!.expiresAt)}. You'll see their progress here as they go.`
                : "Create a secure link and email it to the client, or fill the form in with them."}
          </p>
          {props.newLink && <CopyLink url={props.newLink.url} expiresAt={props.newLink.expiresAt} />}
          {checklist.informationComplete && agreementForm}
          <div className="action-row">
            {checklist.informationComplete && <B name="agreement" onClick={() => run("agreement", () => api.sendAgreement(c.id, fee.trim() || undefined))}>Send agreement</B>}
            {!props.newLink && (active
              ? <B name="link" kind="outline" onClick={() => confirm("Create a new link? The current one will stop working.") && createLink("link")}>New client link</B>
              : <B name="link" kind={checklist.informationComplete ? "outline" : "primary"} onClick={() => createLink("link")}>Create client link</B>)}
            {editLink}
            {active && <B name="revoke" kind="ghost" onClick={() => run("revoke", async () => { await api.revokeInvite(c.id); props.setNewLink(null); })}>Revoke link</B>}
          </div>
        </section>
      );
    }
    case "in-review":
      return (
        <section className="action-card">
          <h2>Review and send the agreement</h2>
          <p>Submitted {c.submittedAt ? relativeTime(c.submittedAt) : ""}. Look over the details below, then send the investment management agreement to sign.</p>
          {agreementForm}
          <div className="action-row">
            <B name="agreement" onClick={() => run("agreement", () => api.sendAgreement(c.id, fee.trim() || undefined))}>Send agreement</B>
            {editLink}
            <B name="return" kind="ghost" onClick={() => run("return", () => api.returnToClient(c.id))}>Send back to client</B>
          </div>
        </section>
      );
    case "agreement-out":
      return (
        <section className="action-card">
          <h2>Agreement out for signature</h2>
          <p>
            Sent {c.agreement.sentAt ? relativeTime(c.agreement.sentAt) : ""}{c.agreement.feeSchedule ? ` · ${c.agreement.feeSchedule}` : ""}.
            {c.agreement.provider === "manual" ? " It's being signed outside RIAos. Record it here once you have the signed copy." : ""}
          </p>
          <div className="action-row">
            {c.agreement.provider === "manual" && <B name="signed" onClick={() => confirm("Confirm you have the fully signed agreement on file?") && run("signed", () => api.markSigned(c.id))}>Mark as signed</B>}
            <B name="refresh" kind="outline" onClick={() => run("refresh", () => api.refreshAgreement(c.id))}>Refresh status</B>
          </div>
        </section>
      );
    case "ready-to-open":
      return (
        <section className="action-card">
          <h2>Ready to open at Schwab</h2>
          <p>Agreement signed {c.agreement.signedAt ? relativeTime(c.agreement.signedAt) : ""}. Generate the opening packet for ops. It includes full SSNs and account numbers, and generating it is logged.</p>
          <div className="action-row">
            <B name="packet" onClick={() => run("packet", async () => props.onPacket(await api.packet(c.id)))}><Doc width={18} height={18} /> Generate opening packet</B>
          </div>
        </section>
      );
    case "submitted": {
      const allFilled = c.accounts.every((a) => (numbers[a.id] ?? "").trim().length >= 4);
      return (
        <section className="action-card">
          <h2>Opening at Schwab</h2>
          <p>Enter the Schwab account numbers once the accounts are open. That closes the case and the client link.</p>
          <div className="grid grid-2" style={{ marginBottom: 14 }}>
            {c.accounts.map((a) => (
              <TextField key={a.id} label={a.nickname ?? ACCOUNT_TYPE_LABEL[a.type] ?? a.type} placeholder="Schwab account number" value={numbers[a.id] ?? ""} onChange={(v) => setNumbers({ ...numbers, [a.id]: v })} mono />
            ))}
          </div>
          <div className="action-row">
            <B name="opened" disabled={!allFilled} onClick={() => run("opened", () => api.opened(c.id, Object.fromEntries(c.accounts.map((a) => [a.id, numbers[a.id]!.trim()]))))}>Mark accounts open</B>
            <B name="packet" kind="outline" onClick={() => run("packet", async () => props.onPacket(await api.packet(c.id)))}>View opening packet</B>
          </div>
        </section>
      );
    }
    case "complete":
      return (
        <section className="action-card" style={{ borderColor: "var(--success)", background: "linear-gradient(160deg, var(--success-soft), var(--surface) 75%)" }}>
          <h2>All done 🎉</h2>
          <p>Accounts are open at Schwab.</p>
          <dl className="kv-compact">
            {c.accounts.map((a) => (<Fragment key={a.id}><dt>{a.nickname ?? ACCOUNT_TYPE_LABEL[a.type]}</dt><dd className="mono">{c.custodianAccountNumbers?.[a.id]}</dd></Fragment>))}
          </dl>
        </section>
      );
    case "cancelled":
      return <Notice kind="warn" title="This onboarding was cancelled">The client link no longer works.</Notice>;
  }
}

// ------------------------------------------------------------------ panels

function PeoplePanel({ c, editable, run, api, busy }: { c: AdvisorCase; editable: boolean; run: (n: string, f: () => Promise<unknown>) => Promise<void>; api: AdvisorApi; busy: string | null }) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ firstName: "", lastName: "", email: "" });
  const roles = (pid: string) => {
    const r: string[] = [];
    for (const a of c.accounts) {
      if (a.ownerIds.includes(pid)) r.push(a.type === "joint" ? "Joint owner" : "Owner");
      if (a.trust?.trusteeIds.includes(pid)) r.push("Trustee");
    }
    return [...new Set(r)];
  };
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>People</h2>
        {editable && !adding && <button type="button" className="btn-link" onClick={() => setAdding(true)}><Plus width={14} height={14} /> Add person</button>}
      </div>
      <div className="panel-body">
        {c.people.length === 0 && <p className="field-hint">No one added yet.</p>}
        {c.people.map((p) => {
          const r = roles(p.id);
          const name = fullName(p) || "Unnamed";
          return (
            <div className="person" key={p.id}>
              <span className="avatar">{name.split(" ").map((w) => w[0]).join("").slice(0, 2)}</span>
              <div className="person-main">
                <div className="person-name">{name} {r.map((x) => <span className="tag" key={x}>{x}</span>)}</div>
                <dl className="kv-compact">
                  <dt>Email</dt><dd>{p.email ?? <span className="missing">Missing</span>}</dd>
                  {r.length > 0 && (
                    <>
                      <dt>Phone</dt><dd>{p.phone ? formatPhone(p.phone) : <span className="missing">Missing</span>}</dd>
                      <dt>Born</dt><dd>{p.dateOfBirth ? fromIsoDate(p.dateOfBirth) : <span className="missing">Missing</span>}</dd>
                      <dt>SSN</dt><dd className="mono">{p.ssn ? `•••-••-${p.ssn.last4}` : <span className="missing">Missing</span>}</dd>
                      <dt>Address</dt><dd>{p.residentialAddress ? `${p.residentialAddress.city}, ${p.residentialAddress.state}` : <span className="missing">Missing</span>}</dd>
                      <dt>Work</dt><dd>{p.employment ? [p.employment.occupation, p.employment.employer].filter(Boolean).join(" at ") || p.employment.status : <span className="missing">Missing</span>}</dd>
                      <dt>ID</dt><dd>{p.governmentId ? `${p.governmentId.type.replace(/-/g, " ")} •••• ${p.governmentId.number.last4} · exp ${fromIsoDate(p.governmentId.expirationDate)}` : <span className="missing">Missing</span>}</dd>
                      {p.affiliations && (p.affiliations.finraOrExchange || p.affiliations.publicCompanyOfficer || p.affiliations.politicallyExposed) && (
                        <><dt>Flags</dt><dd style={{ color: "var(--warn)" }}>{[p.affiliations.finraOrExchange && `FINRA/exchange (${p.affiliations.finraFirmName})`, p.affiliations.publicCompanyOfficer && `Officer of ${p.affiliations.publicCompanySymbols?.join(", ")}`, p.affiliations.politicallyExposed && "Politically exposed"].filter(Boolean).join(" · ")}</dd></>
                      )}
                    </>
                  )}
                </dl>
              </div>
              {editable && r.length === 0 && (
                <button type="button" className="icon-btn" aria-label={`Remove ${name}`} disabled={!!busy} onClick={() => run("rmperson", () => api.removePerson(c.id, p.id))}><Trash /></button>
              )}
            </div>
          );
        })}
        {adding && (
          <form className="inline-form" onSubmit={(e) => {
            e.preventDefault();
            if (!draft.firstName.trim() || !draft.lastName.trim()) return;
            void run("addperson", async () => { await api.addPerson(c.id, { firstName: draft.firstName.trim(), lastName: draft.lastName.trim(), ...(draft.email.trim() ? { email: draft.email.trim() } : {}) }); setDraft({ firstName: "", lastName: "", email: "" }); setAdding(false); });
          }}>
            <div className="grid grid-3" style={{ gridTemplateColumns: "1fr 1fr 1.4fr" }}>
              <TextField label="First name" value={draft.firstName} onChange={(v) => setDraft({ ...draft, firstName: v })} />
              <TextField label="Last name" value={draft.lastName} onChange={(v) => setDraft({ ...draft, lastName: v })} />
              <TextField label="Email" type="email" value={draft.email} onChange={(v) => setDraft({ ...draft, email: v })} />
            </div>
            <div className="action-row"><button type="submit" className="btn btn-primary btn-sm" disabled={!!busy}>Add</button><button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdding(false)}>Cancel</button></div>
          </form>
        )}
      </div>
    </section>
  );
}

function AccountsPanel({ c, editable, run, api, busy }: { c: AdvisorCase; editable: boolean; run: (n: string, f: () => Promise<unknown>) => Promise<void>; api: AdvisorApi; busy: string | null }) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<{ type: AccountType | ""; nickname: string; people: string[] }>({ type: "", nickname: "", people: [] });
  const name = (pid: string) => fullName(c.people.find((p) => p.id === pid) ?? {}) || "?";
  const funding = (a: AdvisorCase["accounts"][number]) => {
    const f = a.funding;
    if (!f) return <span className="missing">Not chosen</span>;
    if (f.method === "acat-transfer" || f.method === "rollover") return `${f.method === "rollover" ? "Rollover" : "ACAT"} from ${f.fromFirm ?? "?"}${f.fromAccountNumber ? ` •••• ${f.fromAccountNumber.last4}` : ""}${f.transferType ? ` (${f.transferType})` : ""}${f.approximateValue ? ` · ~$${f.approximateValue.toLocaleString()}` : ""}`;
    return { ach: "Bank link (ACH)", check: "Check", wire: "Wire", "none-yet": "Not sure yet" }[f.method];
  };
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Accounts</h2>
        {editable && !adding && <button type="button" className="btn-link" onClick={() => setAdding(true)}><Plus width={14} height={14} /> Add account</button>}
      </div>
      <div className="panel-body">
        {c.accounts.map((a) => (
          <div className="person" key={a.id}>
            <span className="avatar" style={{ borderRadius: 10 }}><Doc width={18} height={18} /></span>
            <div className="person-main">
              <div className="person-name">{a.nickname ?? ACCOUNT_TYPE_LABEL[a.type]} {a.nickname && <span className="tag">{ACCOUNT_TYPE_LABEL[a.type]}</span>}</div>
              <dl className="kv-compact">
                {a.type === "trust" ? <><dt>Trustees</dt><dd>{a.trust?.trusteeIds.map(name).join(", ") || <span className="missing">None</span>}</dd><dt>Trust</dt><dd>{a.trust?.name ?? <span className="missing">Missing</span>}</dd></> : <><dt>Owners</dt><dd>{a.ownerIds.map(name).join(" & ")}</dd></>}
                {a.type === "joint" && <><dt>Tenancy</dt><dd>{a.jointTenancy?.toUpperCase().replace(/-/g, " ") ?? <span className="missing">Missing</span>}</dd></>}
                {IRA_TYPES.includes(a.type as AccountType) && (
                  <><dt>Beneficiaries</dt><dd>{a.beneficiaries.length ? a.beneficiaries.map((b) => `${b.name} ${b.percentage}%${b.designation === "contingent" ? " (cont.)" : ""}`).join(", ") : <span className="missing">None named</span>}</dd></>
                )}
                <dt>Funding</dt><dd>{funding(a)}</dd>
                {c.custodianAccountNumbers?.[a.id] && <><dt>Schwab #</dt><dd className="mono">{c.custodianAccountNumbers[a.id]}</dd></>}
              </dl>
            </div>
            {editable && (
              <button type="button" className="icon-btn" aria-label="Remove account" disabled={!!busy} onClick={() => confirm("Remove this account from the onboarding?") && run("rmacct", () => api.removeAccount(c.id, a.id))}><Trash /></button>
            )}
          </div>
        ))}
        {adding && (
          <form className="inline-form" onSubmit={(e) => {
            e.preventDefault();
            if (!draft.type || draft.people.length === 0) return;
            void run("addacct", async () => {
              await api.addAccount(c.id, { type: draft.type, ...(draft.nickname.trim() ? { nickname: draft.nickname.trim() } : {}), ...(draft.type === "trust" ? { trust: { trusteeIds: draft.people } } : { ownerIds: draft.people }) });
              setDraft({ type: "", nickname: "", people: [] });
              setAdding(false);
            });
          }}>
            <div className="grid grid-2">
              <SelectField label="Type" value={draft.type} onChange={(v) => setDraft({ ...draft, type: v as AccountType })} options={Object.entries(ACCOUNT_TYPE_LABEL).map(([value, label]) => ({ value, label }))} />
              <TextField label="Nickname" optional value={draft.nickname} onChange={(v) => setDraft({ ...draft, nickname: v })} />
            </div>
            <Chips label={draft.type === "trust" ? "Trustees" : "Owners"} values={draft.people} onChange={(v) => setDraft({ ...draft, people: draft.type === "joint" || draft.type === "trust" ? v : v.slice(-1) })} options={c.people.map((p) => ({ value: p.id, label: fullName(p) || "Unnamed" }))} />
            <div className="action-row"><button type="submit" className="btn btn-primary btn-sm" disabled={!!busy || !draft.type || !draft.people.length}>Add account</button><button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdding(false)}>Cancel</button></div>
          </form>
        )}
      </div>
    </section>
  );
}

function ChecklistPanel({ c, checklist }: { c: AdvisorCase; checklist: Checklist }) {
  const items = checklist.items.filter((i) => i.section !== "agreement");
  const required = items.filter((i) => i.severity === "required");
  const recommended = items.filter((i) => i.severity === "recommended");
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Checklist</h2>
        <span className={`pill ${required.length ? "warn" : "ok"}`}>{required.length ? `${required.length} required` : "Info complete"}</span>
      </div>
      <div className="panel-body">
        {items.length === 0 && <p className="field-hint" style={{ display: "flex", gap: 8 }}><Check width={16} height={16} /> Nothing outstanding.</p>}
        {required.map((i, n) => (
          <div className="check-item required" key={`r${n}`}><Alert className="ic" width={16} height={16} /><span>{i.message}</span></div>
        ))}
        {recommended.length > 0 && <p className="field-label" style={{ marginTop: required.length ? 16 : 0, marginBottom: 4 }}>Recommended</p>}
        {recommended.map((i, n) => (
          <div className="check-item recommended" key={`o${n}`}><Info className="ic" width={16} height={16} /><span>{i.message}</span></div>
        ))}
        {c.status === "collecting" && required.length > 0 && <p className="field-hint" style={{ marginTop: 12 }}>The client sees the same list and can't submit until the required items are done.</p>}
      </div>
    </section>
  );
}
