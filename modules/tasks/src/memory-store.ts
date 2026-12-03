import { randomUUID } from "node:crypto";
import type { NewTask, Task, TaskFilter, TaskStore } from "./types.js";

export class MemoryTaskStore implements TaskStore {
  private tasks = new Map<string, Task>();

  constructor(private now: () => Date = () => new Date()) {}

  async create(input: NewTask & { createdBy: string }): Promise<Task> {
    const task: Task = {
      priority: "normal",
      ...input,
      id: randomUUID(),
      status: "open",
      createdAt: this.now().toISOString(),
    };
    this.tasks.set(task.id, task);
    return { ...task };
  }

  async get(id: string): Promise<Task | undefined> {
    const t = this.tasks.get(id);
    return t && { ...t };
  }

  async list(f: TaskFilter = {}): Promise<Task[]> {
    return [...this.tasks.values()]
      .filter(
        (t) =>
          (!f.status || t.status === f.status) &&
          (!f.assigneeId || t.assigneeId === f.assigneeId) &&
          (!f.householdId || t.householdId === f.householdId) &&
          (!f.dueOnOrBefore || (t.dueDate !== undefined && t.dueDate <= f.dueOnOrBefore)),
      )
      .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.createdAt.localeCompare(b.createdAt))
      .map((t) => ({ ...t }));
  }

  async update(id: string, patch: Partial<Task> & { completedAt?: string | null }): Promise<Task | undefined> {
    const t = this.tasks.get(id);
    if (!t) return undefined;
    const { completedAt, ...rest } = patch;
    const next: Task = { ...t, ...rest };
    if (completedAt === null) delete next.completedAt;
    else if (completedAt !== undefined) next.completedAt = completedAt;
    this.tasks.set(id, next);
    return { ...next };
  }
}
