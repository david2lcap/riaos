import { useId, type ReactNode } from "react";
import * as I from "./icons";

// ---------------------------------------------------------------- Field

export function Field(props: {
  label: string;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  children: (a: { id: string; describedBy?: string; invalid: boolean }) => ReactNode;
}) {
  const id = useId();
  const hintId = props.hint ? `${id}-hint` : undefined;
  const errId = props.error ? `${id}-err` : undefined;
  const describedBy = [hintId, errId].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field" data-error={props.error ? "true" : undefined}>
      <label className="field-label" htmlFor={id}>
        <span>{props.label}</span>
        {props.optional && <span className="optional"><span className="sr-only">, </span>Optional</span>}
      </label>
      {props.hint && <div className="field-hint" id={hintId}>{props.hint}</div>}
      {props.children({ id, describedBy, invalid: !!props.error })}
      {props.error && (
        <div className="field-error" id={errId} role="alert">
          {props.error}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Inputs

export function TextField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  error?: string;
  hint?: ReactNode;
  optional?: boolean;
  /** Show a green check when the value is filled and valid. */
  valid?: boolean;
  mask?: (v: string) => string;
  placeholder?: string;
  type?: string;
  inputMode?: "text" | "numeric" | "tel" | "email" | "decimal";
  autoComplete?: string;
  prefix?: string;
  suffix?: string;
  mono?: boolean;
  maxLength?: number;
}) {
  return (
    <Field label={props.label} hint={props.hint} error={props.error} optional={props.optional}>
      {({ id, describedBy, invalid }) => (
        <div className="control">
          {props.prefix && <span className="prefix">{props.prefix}</span>}
          <input
            id={id}
            className={["input", props.valid && !invalid ? "has-check" : "", props.prefix ? "with-prefix" : "", props.suffix ? "with-suffix" : "", props.mono ? "mono" : ""].join(" ")}
            value={props.value}
            onChange={(e) => props.onChange(props.mask ? props.mask(e.target.value) : e.target.value)}
            onBlur={props.onBlur}
            placeholder={props.placeholder}
            type={props.type ?? "text"}
            inputMode={props.inputMode}
            autoComplete={props.autoComplete ?? "off"}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            maxLength={props.maxLength}
            spellCheck={false}
          />
          {props.suffix && <span className="suffix">{props.suffix}</span>}
          {props.valid && !invalid && !props.suffix && <I.Check className="check" />}
        </div>
      )}
    </Field>
  );
}

export function SelectField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  error?: string;
  hint?: ReactNode;
  optional?: boolean;
  autoComplete?: string;
}) {
  return (
    <Field label={props.label} hint={props.hint} error={props.error} optional={props.optional}>
      {({ id, describedBy, invalid }) => (
        <select
          id={id}
          className="select"
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          autoComplete={props.autoComplete}
        >
          <option value="" disabled>
            {props.placeholder ?? "Select…"}
          </option>
          {props.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** A sensitive value already stored. Shows the last 4 and lets the client replace it. */
export function OnFile(props: { label: string; last4: string; onChange: () => void; format?: (last4: string) => string }) {
  return (
    <div className="field">
      <span className="field-label">{props.label}</span>
      <div className="onfile">
        <span className="lock">
          <I.Lock width={18} height={18} />
          <span className="mono">{props.format ? props.format(props.last4) : `•••• ${props.last4}`}</span>
        </span>
        <button type="button" className="btn-link" onClick={props.onChange}>
          Change
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Choices

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  description?: string;
}

export function Choices<T extends string>(props: {
  legend: string;
  value: T | undefined;
  onChange: (v: T) => void;
  options: ChoiceOption<T>[];
  columns?: 1 | 2 | 3;
  error?: string;
  hint?: ReactNode;
  hideLegend?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }} data-error={props.error ? "true" : undefined}>
      <legend className={props.hideLegend ? "sr-only" : "field-label"} style={{ marginBottom: 6, padding: 0 }}>
        {props.legend}
      </legend>
      {props.hint && <div className="field-hint">{props.hint}</div>}
      <div className={`choices cols-${props.columns ?? 1}`} aria-invalid={props.error ? true : undefined} role="radiogroup">
        {props.options.map((o) => (
          <label key={o.value} className={`choice${props.value === o.value ? " selected" : ""}`}>
            <input type="radio" name={name} value={o.value} checked={props.value === o.value} onChange={() => props.onChange(o.value)} />
            <span className="choice-radio" />
            <span>
              <span className="choice-title">{o.label}</span>
              {o.description && <span className="choice-desc" style={{ display: "block" }}>{o.description}</span>}
            </span>
          </label>
        ))}
      </div>
      {props.error && <div className="field-error" role="alert">{props.error}</div>}
    </fieldset>
  );
}

export function Segmented<T extends string>(props: {
  label: string;
  value: T | undefined;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  error?: string;
  hideLabel?: boolean;
}) {
  return (
    <div className="field" data-error={props.error ? "true" : undefined}>
      <span className={props.hideLabel ? "sr-only" : "field-label"}>{props.label}</span>
      <div className="segmented" role="radiogroup" aria-label={props.label} aria-invalid={props.error ? true : undefined}>
        {props.options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={props.value === o.value} onClick={() => props.onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
      {props.error && <div className="field-error" role="alert">{props.error}</div>}
    </div>
  );
}

export function YesNo(props: { question: ReactNode; detail?: string; value: boolean | undefined; onChange: (v: boolean) => void; error?: string }) {
  return (
    <div className="question" data-error={props.error ? "true" : undefined}>
      <div className="question-text">
        {props.question}
        {props.detail && <small>{props.detail}</small>}
        {props.error && <div className="field-error" role="alert" style={{ marginTop: 4 }}>{props.error}</div>}
      </div>
      <div className="segmented" role="radiogroup" aria-invalid={props.error ? true : undefined}>
        <button type="button" role="radio" aria-checked={props.value === false} onClick={() => props.onChange(false)}>No</button>
        <button type="button" role="radio" aria-checked={props.value === true} onClick={() => props.onChange(true)}>Yes</button>
      </div>
    </div>
  );
}

export function Chips<T extends string>(props: { label: string; values: T[]; onChange: (v: T[]) => void; options: { value: T; label: string }[]; error?: string; hint?: string }) {
  const toggle = (v: T) => props.onChange(props.values.includes(v) ? props.values.filter((x) => x !== v) : [...props.values, v]);
  return (
    <div className="field" data-error={props.error ? "true" : undefined}>
      <span className="field-label">{props.label}</span>
      {props.hint && <div className="field-hint">{props.hint}</div>}
      <div className="chips" role="group" aria-label={props.label}>
        {props.options.map((o) => (
          <button key={o.value} type="button" className="chip" role="checkbox" aria-checked={props.values.includes(o.value)} onClick={() => toggle(o.value)}>
            {props.values.includes(o.value) && <I.Check width={14} height={14} />}
            {o.label}
          </button>
        ))}
      </div>
      {props.error && <div className="field-error" role="alert">{props.error}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- Feedback

export function Notice(props: { kind?: "info" | "warn" | "error" | "success"; title?: string; children?: ReactNode }) {
  const kind = props.kind ?? "info";
  const Icon = kind === "error" || kind === "warn" ? I.Alert : kind === "success" ? I.Check : I.Info;
  return (
    <div className={`notice notice-${kind}`} role={kind === "error" ? "alert" : undefined}>
      <Icon />
      <div>
        {props.title && <strong style={{ display: "block" }}>{props.title}</strong>}
        {props.children}
      </div>
    </div>
  );
}

export function Spinner() {
  return <span className="spinner" aria-hidden />;
}
