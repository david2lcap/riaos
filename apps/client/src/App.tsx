import type { Checklist } from "@riaos/module-onboarding/requirements";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Lock } from "./components/icons";
import { Notice } from "./components/ui";
import { ApiError, createApi, tokenFromPath, type Api, type ClientCase } from "./lib/api";
import { buildSteps, hasClientProgress, stepStatus, todayLocal, type Step } from "./lib/steps";
import { AccountStep } from "./steps/AccountStep";
import { DoneStep } from "./steps/DoneStep";
import { PersonContactStep, PersonIdentityStep, PersonIdStep, PersonWorkStep } from "./steps/PersonSteps";
import { ProfileStep } from "./steps/ProfileStep";
import { ReviewStep } from "./steps/ReviewStep";
import type { StepCtx } from "./steps/StepFrame";
import { TrustedContactStep } from "./steps/TrustedContactStep";
import { WelcomeStep } from "./steps/WelcomeStep";

type Load = { state: "loading" } | { state: "error"; message: string; expired: boolean } | { state: "ready"; c: ClientCase; checklist: Checklist };

export function App() {
  const token = useMemo(() => tokenFromPath(), []);
  const api = useMemo(() => (token ? createApi(token) : null), [token]);
  const [load, setLoad] = useState<Load>({ state: "loading" });

  useEffect(() => {
    if (!api) return setLoad({ state: "error", message: "This link isn't complete. Please use the full link from your advisor's email.", expired: true });
    Promise.all([api.get(), api.checklist()])
      .then(([c, checklist]) => setLoad({ state: "ready", c, checklist }))
      .catch((e) =>
        setLoad({ state: "error", message: e instanceof ApiError ? e.message : "Something went wrong loading your information.", expired: e instanceof ApiError && e.status === 404 }),
      );
  }, [api]);

  if (load.state === "loading") return <Loading />;
  if (load.state === "error") return <ErrorScreen message={load.message} expired={load.expired} />;
  return <Wizard api={api!} initial={load.c} initialChecklist={load.checklist} />;
}

export function Wizard({
  api,
  initial,
  initialChecklist,
  mode = "client",
  onExit = () => {},
  startAt,
}: {
  api: Api;
  initial: ClientCase;
  initialChecklist: Checklist;
  mode?: "client" | "advisor";
  onExit?: () => void;
  startAt?: string;
}) {
  const [c, setC] = useState(initial);
  const [checklist, setChecklist] = useState(initialChecklist);
  const steps = useMemo(() => {
    const all = buildSteps(c);
    return mode === "advisor" ? all.filter((s) => s.kind !== "welcome") : all;
  }, [c, mode]);
  const [currentId, setCurrentId] = useState(startAt ?? (mode === "advisor" ? steps[0]!.id : "welcome"));
  const [visited, setVisited] = useState<Set<string>>(() => new Set());
  const today = useMemo(todayLocal, []);

  const index = Math.max(0, steps.findIndex((s) => s.id === currentId));
  const step = steps[index]!;
  const resuming = useMemo(() => hasClientProgress(initial), [initial]);

  const goTo = useCallback((id: string) => {
    setVisited((v) => new Set(v).add(currentId));
    setCurrentId(id);
  }, [currentId]);

  const next = useCallback(() => {
    if (step.kind === "welcome" && resuming) {
      const firstOpen = steps.find((s) => s.kind !== "welcome" && stepStatus(s, checklist.items, new Set()) !== "done");
      return goTo(firstOpen?.id ?? "review");
    }
    const n = steps[index + 1];
    if (n) goTo(n.id);
  }, [step, steps, index, resuming, checklist, goTo]);

  const back = useCallback(() => {
    const p = steps[index - 1];
    if (p) setCurrentId(p.id);
  }, [steps, index]);

  const save = useCallback(
    async (fn: (api: Api) => Promise<ClientCase>) => {
      const updated = await fn(api);
      setC(updated);
      setChecklist(await api.checklist());
    },
    [api],
  );

  // Once submitted, the client sees the confirmation (and optional selfie).
  if (mode === "client" && c.status !== "collecting") {
    return (
      <Shell c={c} steps={null} current={null} onJump={() => {}} checklist={checklist} visited={visited}>
        <DoneStep c={c} api={api} onCase={setC} />
      </Shell>
    );
  }

  const ctx: StepCtx = { step, case: c, api, today, checklist, steps, save, next, back, goTo, isFirst: index === 0, mode, exit: onExit };

  return (
    <Shell c={c} steps={steps} current={step} onJump={goTo} checklist={checklist} visited={visited} advisor={mode === "advisor" ? onExit : undefined}>
      <StepView key={step.id} ctx={ctx} resuming={resuming} />
    </Shell>
  );
}

function StepView({ ctx, resuming }: { ctx: StepCtx; resuming: boolean }) {
  switch (ctx.step.kind) {
    case "welcome": return <WelcomeStep ctx={ctx} resuming={resuming} />;
    case "person-identity": return <PersonIdentityStep ctx={ctx} />;
    case "person-contact": return <PersonContactStep ctx={ctx} />;
    case "person-work": return <PersonWorkStep ctx={ctx} />;
    case "person-id": return <PersonIdStep ctx={ctx} />;
    case "account": return <AccountStep ctx={ctx} />;
    case "profile": return <ProfileStep ctx={ctx} />;
    case "trusted-contact": return <TrustedContactStep ctx={ctx} />;
    case "review": return <ReviewStep ctx={ctx} />;
  }
}

function Shell(props: {
  c: ClientCase;
  steps: Step[] | null;
  current: Step | null;
  onJump: (id: string) => void;
  checklist: Checklist;
  visited: Set<string>;
  /** In advisor mode: handler for the "Back to case" link. */
  advisor?: () => void;
  children: React.ReactNode;
}) {
  const { steps, current } = props;
  const groups = useMemo(() => {
    const g: { name: string; steps: Step[] }[] = [];
    for (const s of steps ?? []) {
      const last = g.at(-1);
      if (last && last.name === s.group) last.steps.push(s);
      else g.push({ name: s.group, steps: [s] });
    }
    return g;
  }, [steps]);
  const total = steps ? steps.length - 1 : 1;
  const done = steps ? steps.filter((s) => s.kind !== "review" && stepStatus(s, props.checklist.items, props.visited) === "done").length : total;
  const pct = Math.round((done / total) * 100);
  const initials = props.c.firm.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

  return (
    <div className="shell">
      <aside className="rail" aria-label="Progress">
        <div className="brand"><span className="brand-mark">{initials}</span>{props.c.firm.name}</div>
        {groups.map((g) => (
          <div className="rail-group" key={g.name}>
            <p className="rail-group-title">{g.name}</p>
            {g.steps.map((s) => {
              const status = stepStatus(s, props.checklist.items, props.visited);
              return (
                <button key={s.id} type="button" className="rail-step" aria-current={current?.id === s.id ? "step" : undefined} onClick={() => props.onJump(s.id)}>
                  <span className={`rail-dot ${status}`}>{status === "done" ? <Check width={11} height={11} /> : status === "attention" ? "!" : null}</span>
                  {s.label}
                </button>
              );
            })}
          </div>
        ))}
        <div className="rail-footer"><Lock width={14} height={14} /> Your information is encrypted and only shared with {props.c.firm.name} and the custodian.</div>
      </aside>

      <div>
        <header className="topbar">
          <div className="topbar-row">
            <span className="brand" style={{ fontSize: 15 }}><span className="brand-mark" style={{ width: 26, height: 26, fontSize: 12 }}>{initials}</span>{props.c.firm.name}</span>
            {steps && current && <span className="muted">{current.kind === "welcome" ? "Get started" : `${pct}% complete`}</span>}
          </div>
          <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progress">
            <span style={{ width: `${steps ? pct : 100}%` }} />
          </div>
        </header>
        <main className="main">
          <div className="content">
            {props.advisor && (
              <div className="notice notice-warn" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <span>You're filling this in on the client's behalf. Every change is logged under your name.</span>
                <button type="button" className="btn-link" onClick={props.advisor}>Back to case</button>
              </div>
            )}
            {props.children}
          </div>
        </main>
      </div>
    </div>
  );
}

function Loading() {
  return (
    <div className="center-screen" aria-busy="true">
      <div style={{ width: 280 }} className="stack">
        <div className="skeleton" style={{ width: "60%" }} />
        <div className="skeleton" />
        <div className="skeleton" style={{ width: "80%" }} />
      </div>
    </div>
  );
}

function ErrorScreen({ message, expired }: { message: string; expired: boolean }) {
  return (
    <div className="center-screen">
      <div className="card">
        <div className="prep-icon" style={{ margin: "0 auto 16px", width: 48, height: 48 }}><Lock /></div>
        <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>{expired ? "This link has expired" : "Something went wrong"}</h1>
        <p style={{ color: "var(--ink-2)", margin: "0 0 4px" }}>{message}</p>
        {!expired && <div style={{ marginTop: 16 }}><Notice kind="info">Refresh the page to try again.</Notice></div>}
      </div>
    </div>
  );
}
