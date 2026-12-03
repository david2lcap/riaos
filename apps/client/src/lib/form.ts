import { useCallback, useState } from "react";

/**
 * Per-step form state. Errors show for a field once it's been touched, or for
 * every field once the client tries to continue.
 */
export function useForm<T extends Record<string, unknown>>(initial: () => T) {
  const [values, setValues] = useState<T>(initial);
  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  const [attempted, setAttempted] = useState(false);

  const set = useCallback(<K extends keyof T>(key: K, value: T[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
  }, []);
  const touch = useCallback((key: string) => setTouched((t) => (t.has(key) ? t : new Set(t).add(key))), []);
  const shown = useCallback((errors: Record<string, string>, key: string) => (attempted || touched.has(key) ? errors[key] : undefined), [attempted, touched]);

  return { values, set, setValues, touch, attempted, setAttempted, shown };
}

/** Scrolls to and focuses the first visible error. */
export function focusFirstError() {
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLElement>('[aria-invalid="true"], [data-error="true"]');
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    const focusable = el.matches("input, select, button") ? el : el.querySelector<HTMLElement>("input, select, button");
    focusable?.focus({ preventScroll: true });
  });
}

export const isBlank = (v: unknown) => v === undefined || v === null || (typeof v === "string" && v.trim() === "");
