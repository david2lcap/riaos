import { defineModule, HttpError } from "@riaos/core";
import { z } from "zod";
import { MemoryTaskStore } from "./memory-store.js";
import type { TaskStore } from "./types.js";

export * from "./types.js";
export { MemoryTaskStore } from "./memory-store.js";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");

const newTaskSchema = z.object({
  title: z.string().min(1),
  notes: z.string().optional(),
  priority: z.enum(["low", "normal", "high"]).optional(),
  dueDate: isoDate.optional(),
  assigneeId: z.string().optional(),
  householdId: z.string().optional(),
});
const patchSchema = newTaskSchema.partial();

const settingsSchema = z.object({
  /** Assignee used when a task is created without one. */
  defaultAssigneeId: z.string().optional(),
});

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = schema.safeParse(body ?? {});
  if (!r.success) throw new HttpError(400, "Invalid request body", r.error.issues);
  return r.data;
}

export const tasksModule = defineModule<z.infer<typeof settingsSchema>>({
  manifest: {
    id: "tasks",
    name: "Tasks",
    version: "0.1.0",
    status: "preview",
    category: "operations",
    description: "Tasks for advisors and staff, optionally linked to client households.",
    integratesWith: ["crm"],
    ports: [{ name: "store", description: "Where tasks are stored", defaultProvider: "memory" }],
    settings: settingsSchema,
    replaces: ["Wealthbox tasks"],
  },
  providers: {
    store: { memory: () => new MemoryTaskStore() },
  },
  register(ctx) {
    const store = ctx.port<TaskStore>("store");

    ctx.route({
      method: "GET",
      path: "/",
      handler: async ({ query }) => ({
        body: await store.list({
          status: query.status === "open" || query.status === "done" ? query.status : undefined,
          assigneeId: query.assigneeId,
          householdId: query.householdId,
          dueOnOrBefore: query.dueOnOrBefore,
        }),
      }),
    });

    ctx.route({
      method: "GET",
      path: "/:id",
      handler: async ({ params }) => {
        const task = await store.get(params.id!);
        if (!task) throw new HttpError(404, "Task not found");
        return { body: task };
      },
    });

    ctx.route({
      method: "POST",
      path: "/",
      handler: async ({ body, actor }) => {
        const input = parse(newTaskSchema, body);
        const task = await store.create({
          ...input,
          assigneeId: input.assigneeId ?? ctx.settings.defaultAssigneeId,
          createdBy: actor,
        });
        await ctx.audit({ actor, action: "task.created", subject: `task:${task.id}`, data: task });
        await ctx.events.publish("tasks.task.created", task, actor);
        return { status: 201, body: task };
      },
    });

    ctx.route({
      method: "PATCH",
      path: "/:id",
      handler: async ({ params, body, actor }) => {
        const patch = parse(patchSchema, body);
        const task = await store.update(params.id!, patch);
        if (!task) throw new HttpError(404, "Task not found");
        await ctx.audit({ actor, action: "task.updated", subject: `task:${task.id}`, data: patch });
        await ctx.events.publish("tasks.task.updated", task, actor);
        return { body: task };
      },
    });

    for (const [path, status] of [["/:id/complete", "done"], ["/:id/reopen", "open"]] as const) {
      ctx.route({
        method: "POST",
        path,
        handler: async ({ params, actor }) => {
          const task = await store.update(params.id!, {
            status,
            completedAt: status === "done" ? new Date().toISOString() : null,
          });
          if (!task) throw new HttpError(404, "Task not found");
          const action = status === "done" ? "task.completed" : "task.reopened";
          await ctx.audit({ actor, action, subject: `task:${task.id}` });
          await ctx.events.publish(`tasks.${action}`, task, actor);
          return { body: task };
        },
      });
    }
  },
});
