/** A domain event. `type` is namespaced by module: "tasks.task.completed". */
export interface DomainEvent<T = unknown> {
  type: string;
  payload: T;
  occurredAt: Date;
  /** Who caused it: a user id, "system", or "module:<id>". */
  actor: string;
}

export type EventHandler = (event: DomainEvent) => void | Promise<void>;

/**
 * In-process event bus. Modules talk to each other through events instead of
 * importing each other, so any module can be turned off without breaking others.
 * Subscribe with an exact type or a prefix wildcard ("crm.*", "*").
 */
export class EventBus {
  private handlers = new Map<string, Set<EventHandler>>();

  subscribe(pattern: string, handler: EventHandler): () => void {
    let set = this.handlers.get(pattern);
    if (!set) {
      set = new Set();
      this.handlers.set(pattern, set);
    }
    set.add(handler);
    return () => set.delete(handler);
  }

  async publish<T>(type: string, payload: T, actor: string): Promise<DomainEvent<T>> {
    const event: DomainEvent<T> = { type, payload, actor, occurredAt: new Date() };
    const matching: EventHandler[] = [];
    for (const [pattern, set] of this.handlers) {
      if (matches(pattern, type)) matching.push(...set);
    }
    // Handlers run sequentially so ordering is deterministic; one failing handler
    // must not stop the rest, so errors are collected and rethrown together.
    const errors: unknown[] = [];
    for (const h of matching) {
      try {
        await h(event as DomainEvent);
      } catch (err) {
        errors.push(err);
      }
    }
    if (errors.length > 0) {
      throw new AggregateError(errors, `${errors.length} handler(s) failed for event ${type}`);
    }
    return event;
  }
}

function matches(pattern: string, type: string): boolean {
  if (pattern === "*" || pattern === type) return true;
  if (pattern.endsWith(".*")) return type.startsWith(pattern.slice(0, -1));
  return false;
}
