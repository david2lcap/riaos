import { useEffect, useRef, useState, type ReactNode } from "react";
import { Back, Arrow } from "../components/icons";
import { Notice, Spinner } from "../components/ui";
import { ApiError, type Api, type ClientCase } from "../lib/api";
import { focusFirstError } from "../lib/form";
import type { Checklist } from "@riaos/module-onboarding/requirements";
import type { Step } from "../lib/steps";

export interface StepCtx {
  step: Step;
  case: ClientCase;
  api: Api;
  today: string;
  /** Latest checklist from the server. */
  checklist: Checklist;
  steps: Step[];
  /** Runs a save, updates the case and checklist. */
  save(fn: (api: Api) => Promise<ClientCase>): Promise<void>;
  next(): void;
  back(): void;
  goTo(stepId: string): void;
  isFirst: boolean;
  /** "advisor" when an advisor is filling in on the client's behalf. */
  mode: "client" | "advisor";
  /** Leave the wizard (advisor mode). */
  exit(): void;
}

/**
 * Layout and navigation for every step. `onContinue` returns false when the
 * step has client-side errors; otherwise it saves and moves on.
 */
export function StepFrame(props: {
  ctx: StepCtx;
  eyebrow?: string;
  title: string;
  lede?: ReactNode;
  children: ReactNode;
  continueLabel?: string;
  onContinue: () => Promise<boolean> | boolean;
  hideBack?: boolean;
}) {
  const h1 = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; details: string[] } | null>(null);

  useEffect(() => {
    h1.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [props.ctx.step.id]);

  const go = async () => {
    setError(null);
    setBusy(true);
    try {
      const ok = await props.onContinue();
      if (ok) props.ctx.next();
      else focusFirstError();
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, "Something went wrong. Please try again.");
      const details = Array.isArray(err.details)
        ? err.details.map((d: { message?: string; path?: string }) => (d.path ? `${humanPath(d.path)}: ${d.message}` : (d.message ?? ""))).filter(Boolean)
        : [];
      setError({ message: err.message, details });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="step"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void go();
      }}
    >
      {props.eyebrow && <p className="eyebrow">{props.eyebrow}</p>}
      <h1 ref={h1} tabIndex={-1}>{props.title}</h1>
      {props.lede && <p className="lede">{props.lede}</p>}
      {error && (
        <Notice kind="error" title={error.message}>
          {error.details.length > 0 && <ul>{error.details.map((d) => <li key={d}>{d}</li>)}</ul>}
        </Notice>
      )}
      {props.children}
      <div className="nav">
        {!props.hideBack && !props.ctx.isFirst ? (
          <button type="button" className="btn btn-ghost" onClick={props.ctx.back}>
            <Back /> Back
          </button>
        ) : (
          <span />
        )}
        <button type="submit" className="btn btn-primary btn-wide" disabled={busy}>
          {busy ? <Spinner /> : null}
          {props.continueLabel ?? "Save & continue"}
          {!busy && <Arrow />}
        </button>
      </div>
    </form>
  );
}

function humanPath(path: string): string {
  const last = path.split(".").pop() ?? path;
  return last.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
}
