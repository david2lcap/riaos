export type TaskStatus = "open" | "done";
export type TaskPriority = "low" | "normal" | "high";

export interface Task {
  id: string;
  title: string;
  notes?: string;
  status: TaskStatus;
  priority: TaskPriority;
  /** ISO date (YYYY-MM-DD). */
  dueDate?: string;
  assigneeId?: string;
  /** Links the task to a CRM household when the CRM module is in use. */
  householdId?: string;
  createdBy: string;
  createdAt: string;
  completedAt?: string;
}

export interface TaskFilter {
  status?: TaskStatus;
  assigneeId?: string;
  householdId?: string;
  /** Inclusive ISO date. */
  dueOnOrBefore?: string;
}

export type NewTask = Pick<Task, "title"> & Partial<Pick<Task, "notes" | "priority" | "dueDate" | "assigneeId" | "householdId">>;
export type TaskPatch = Partial<Pick<Task, "title" | "notes" | "priority" | "dueDate" | "assigneeId" | "householdId">>;

/** The `tasks.store` port. Swap the provider to change where tasks live. */
export interface TaskStore {
  create(input: NewTask & { createdBy: string }): Promise<Task>;
  get(id: string): Promise<Task | undefined>;
  list(filter?: TaskFilter): Promise<Task[]>;
  update(id: string, patch: TaskPatch & { status?: TaskStatus; completedAt?: string | null }): Promise<Task | undefined>;
}
