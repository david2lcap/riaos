import { defineModule, HttpError } from "@riaos/core";
import type { Task, TaskStore } from "@riaos/module-tasks";
import { z } from "zod";

export interface DailyDigest {
  date: string;
  userId?: string;
  overdue: Task[];
  dueToday: Task[];
  /** Due within the look-ahead window, after today. */
  upcoming: Task[];
}

const settingsSchema = z.object({
  /** How many days past today to include as "upcoming". */
  lookAheadDays: z.number().int().min(0).max(30).default(3),
});

/** Today's date (YYYY-MM-DD) in the firm's time zone. */
export function todayIn(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function buildDigest(
  store: TaskStore,
  opts: { date: string; userId?: string; lookAheadDays: number },
): Promise<DailyDigest> {
  const horizon = addDays(opts.date, opts.lookAheadDays);
  const open = await store.list({ status: "open", assigneeId: opts.userId, dueOnOrBefore: horizon });
  return {
    date: opts.date,
    userId: opts.userId,
    overdue: open.filter((t) => t.dueDate! < opts.date),
    dueToday: open.filter((t) => t.dueDate === opts.date),
    upcoming: open.filter((t) => t.dueDate! > opts.date),
  };
}

export const remindersModule = defineModule<z.infer<typeof settingsSchema>>({
  manifest: {
    id: "reminders",
    name: "Daily Reminders",
    version: "0.1.0",
    status: "preview",
    category: "operations",
    description: "Daily digest of overdue, due-today and upcoming work for each advisor.",
    dependsOn: ["tasks"],
    integratesWith: ["crm", "email"],
    settings: settingsSchema,
  },
  register(ctx) {
    const store = ctx.port<TaskStore>("tasks.store");

    ctx.route({
      method: "GET",
      path: "/daily",
      handler: async ({ query }) => {
        const date = query.date ?? todayIn(ctx.firm.timeZone);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, "date must be YYYY-MM-DD");
        return {
          body: await buildDigest(store, { date, userId: query.userId, lookAheadDays: ctx.settings.lookAheadDays }),
        };
      },
    });
  },
});
