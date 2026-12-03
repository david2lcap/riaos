import type { ChecklistItem } from "@riaos/module-onboarding/requirements";
import type { OnboardingCase } from "@riaos/module-onboarding/types";
import { isBlank } from "../lib/form";
import { checkDraft, itemsForStep, shortMessage } from "../lib/steps";
import type { StepCtx } from "./StepFrame";

/**
 * Runs the shared checklist on the draft and turns this step's required items
 * into per-field messages: "Required" for blank fields, the checklist's own
 * wording for rule problems (age, PO box, expired ID, shares not 100%...).
 */
export function checklistErrors(
  ctx: StepCtx,
  edit: (draft: OnboardingCase) => void,
  values: Record<string, unknown>,
  toKeys: (item: ChecklistItem) => string | string[] | undefined,
): { errors: Record<string, string>; items: ChecklistItem[] } {
  const items = itemsForStep(ctx.step, checkDraft(ctx.case, ctx.today, edit));
  const errors: Record<string, string> = {};
  for (const item of items) {
    if (item.severity !== "required") continue;
    const keys = toKeys(item);
    const list = keys === undefined ? [] : Array.isArray(keys) ? keys : [keys];
    const blanks = list.filter((k) => isBlank(values[k]));
    if (blanks.length) blanks.forEach((k) => (errors[k] ??= "Required"));
    else if (list[0]) errors[list[0]] ??= shortMessage(item);
  }
  return { errors, items };
}

/** Format errors win over checklist errors. */
export const merge = (format: Record<string, string>, checklist: Record<string, string>) => ({ ...checklist, ...format });
