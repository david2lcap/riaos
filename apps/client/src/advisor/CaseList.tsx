import { useEffect, useMemo, useState } from "react";
import { Plus, Users } from "../components/icons";
import { Notice, Segmented } from "../components/ui";
import { fullName } from "../lib/steps";
import type { AdvisorApi, CaseListItem, User } from "./api";
import { NEEDS_ACTION, relativeTime, STATUS } from "./format";
import { linkProps } from "./router";

type Filter = "active" | "action" | "client" | "complete";

export function CaseList({ api, user }: { api: AdvisorApi; user: User }) {
  const [cases, setCases] = useState<CaseListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [filter, setFilter] = useState<Filter>("active");
  const [q, setQ] = useState("");

  useEffect(() => {
    let live = true;
    const load = () =>
      api.list(scope === "mine" ? { advisorId: user.id } : {})
        .then((c) => live && (setCases(c), setError(null)))
        .catch((e) => live && setError(e.message));
    void load();
    const t = setInterval(load, 20_000); // pick up client progress without a manual refresh
    return () => { live = false; clearInterval(t); };
  }, [api, scope, user.id]);

  const groups = useMemo(() => {
    const all = cases ?? [];
    return {
      active: all.filter((c) => c.status !== "complete" && c.status !== "cancelled"),
      action: all.filter((c) => NEEDS_ACTION.includes(c.status)),
      client: all.filter((c) => c.status === "collecting"),
      complete: all.filter((c) => c.status === "complete"),
    };
  }, [cases]);

  const shown = groups[filter].filter((c) => {
    const needle = q.trim().toLowerCase();
    if (!needle) return true;
    return [c.householdName, ...c.people.map((p) => fullName(p))].some((s) => s.toLowerCase().includes(needle));
  });

  const tiles: { key: Filter; label: string }[] = [
    { key: "active", label: "Active" },
    { key: "action", label: "Needs your action" },
    { key: "client", label: "With the client" },
    { key: "complete", label: "Complete" },
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Onboarding</h1>
          <p>New clients and new accounts at Schwab.</p>
        </div>
        <a className="btn btn-primary" {...linkProps("/advisor/new")}><Plus /> New onboarding</a>
      </div>

      {error && <Notice kind="error" title="Couldn't load cases">{error}</Notice>}

      <div className="tiles">
        {tiles.map((t) => (
          <button key={t.key} type="button" className="tile" aria-pressed={filter === t.key} onClick={() => setFilter(t.key)}>
            <div className="tile-label">{t.label}</div>
            <div className="tile-value">{cases ? groups[t.key].length : "–"}</div>
          </button>
        ))}
      </div>

      <div className="toolbar">
        <input className="search" type="search" placeholder="Search households or people" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
        <div style={{ width: 220 }}>
          <Segmented label="Show" hideLabel value={scope} onChange={setScope} options={[{ value: "mine", label: "My cases" }, { value: "all", label: "Everyone" }]} />
        </div>
      </div>

      <div className="case-list">
        {cases === null ? (
          <div className="panel-body stack">
            <div className="skeleton" /><div className="skeleton" style={{ width: "70%" }} /><div className="skeleton" style={{ width: "85%" }} />
          </div>
        ) : shown.length === 0 ? (
          <div className="empty">
            <span className="prep-icon" style={{ margin: "0 auto", width: 48, height: 48 }}><Users /></span>
            <h2>{cases.length === 0 ? "No onboardings yet" : "Nothing here"}</h2>
            <p style={{ margin: "0 0 18px" }}>{cases.length === 0 ? "Start one to send a client their secure link." : "Try another filter or search."}</p>
            {cases.length === 0 && <a className="btn btn-primary btn-sm" {...linkProps("/advisor/new")}><Plus /> New onboarding</a>}
          </div>
        ) : (
          <>
            <div className="case-row head"><span>Household</span><span>Status</span><span>Progress</span><span style={{ textAlign: "right" }}>Updated</span></div>
            {shown.map((c) => <Row key={c.id} c={c} />)}
          </>
        )}
      </div>
    </>
  );
}

function Row({ c }: { c: CaseListItem }) {
  const s = STATUS[c.status];
  const owners = c.people.filter((p) => c.accounts.some((a) => a.ownerIds.includes(p.id) || a.trust?.trusteeIds.includes(p.id)));
  const initials = c.householdName.replace(/household|family/gi, "").trim().split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "?";
  // Rough completion: a fresh case has ~20+ required items per person; show the share that's done.
  const left = c.progress.outstanding.required - (c.agreement.status === "signed" ? 0 : 1);
  const budget = Math.max(12, owners.length * 14 + c.accounts.length * 3 + 10);
  const pct = c.progress.informationComplete ? 100 : Math.max(4, Math.round(((budget - left) / budget) * 100));

  return (
    <a className="case-row" {...linkProps(`/advisor/cases/${c.id}`)}>
      <span className="case-name">
        <span className="avatar">{c.selfie ? "📸" : initials}</span>
        <div>
          <div>{c.householdName}</div>
          <div className="case-sub">{owners.map((p) => fullName(p)).join(", ") || "No people yet"} · {c.accounts.length} account{c.accounts.length === 1 ? "" : "s"}</div>
        </div>
      </span>
      <span><span className={`pill ${s.tone}`}>{s.label}</span></span>
      <span className="mini-progress">
        {c.status === "collecting" || c.status === "in-review" ? (
          <>
            <span className="meter-bar"><span className={pct === 100 ? "ok" : ""} style={{ width: `${pct}%`, background: pct === 100 ? undefined : "var(--brand)" }} /></span>
            {c.progress.informationComplete ? "Info complete" : `${left} item${left === 1 ? "" : "s"} left`}
          </>
        ) : c.status === "complete" ? "Accounts open" : c.status === "cancelled" ? "—" : c.agreement.status === "sent" ? "Awaiting signature" : "Info complete"}
      </span>
      <span className="case-updated">{relativeTime(c.updatedAt)}</span>
    </a>
  );
}
