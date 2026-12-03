import { createHash } from "node:crypto";

/**
 * Books-and-records audit trail (SEC Rule 204-2 oriented).
 * Every state change in every module is appended here. Entries are hash-chained:
 * each entry's hash covers the previous hash, so any edit or deletion of history
 * is detectable with verify().
 */
export interface AuditEntryInput {
  actor: string;
  module: string;
  action: string;
  /** What was touched, e.g. "task:123" or "household:abc". */
  subject: string;
  data?: unknown;
}

export interface AuditEntry extends AuditEntryInput {
  seq: number;
  at: string;
  prevHash: string;
  hash: string;
}

export interface AuditQuery {
  module?: string;
  subject?: string;
  actor?: string;
}

export interface AuditLog {
  append(entry: AuditEntryInput): Promise<AuditEntry>;
  list(query?: AuditQuery): Promise<AuditEntry[]>;
  /** Returns the seq of the first broken entry, or null if the chain is intact. */
  verify(): Promise<number | null>;
}

const GENESIS = "0".repeat(64);

export function hashEntry(e: Omit<AuditEntry, "hash">): string {
  const body = JSON.stringify([e.seq, e.at, e.prevHash, e.actor, e.module, e.action, e.subject, e.data ?? null]);
  return createHash("sha256").update(body).digest("hex");
}

/** In-memory implementation for development and tests. Production uses an append-only DB table. */
export class InMemoryAuditLog implements AuditLog {
  private entries: AuditEntry[] = [];

  constructor(private now: () => Date = () => new Date()) {}

  async append(input: AuditEntryInput): Promise<AuditEntry> {
    const prev = this.entries.at(-1);
    const base = {
      ...input,
      seq: (prev?.seq ?? 0) + 1,
      at: this.now().toISOString(),
      prevHash: prev?.hash ?? GENESIS,
    };
    const entry: AuditEntry = { ...base, hash: hashEntry(base) };
    this.entries.push(entry);
    return structuredClone(entry);
  }

  async list(query: AuditQuery = {}): Promise<AuditEntry[]> {
    return this.entries
      .filter(
        (e) =>
          (!query.module || e.module === query.module) &&
          (!query.subject || e.subject === query.subject) &&
          (!query.actor || e.actor === query.actor),
      )
      .map((e) => structuredClone(e));
  }

  async verify(): Promise<number | null> {
    let prevHash = GENESIS;
    for (const e of this.entries) {
      const { hash, ...rest } = e;
      if (e.prevHash !== prevHash || hashEntry(rest) !== hash) return e.seq;
      prevHash = hash;
    }
    return null;
  }

  /** Test hook: exposes raw storage so tamper detection can be exercised. */
  _unsafeEntries(): AuditEntry[] {
    return this.entries;
  }
}
