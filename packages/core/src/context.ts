import type { AuditEntryInput, AuditLog } from "./audit.js";
import type { RiaosConfig } from "./config.js";
import type { EventBus } from "./events.js";
import type { RouteDefinition } from "./http.js";

export interface Logger {
  info(msg: string, data?: Record<string, unknown>): void;
  warn(msg: string, data?: Record<string, unknown>): void;
  error(msg: string, data?: Record<string, unknown>): void;
}

/** What a module gets at registration time. */
export interface ModuleContext<TSettings = unknown> {
  moduleId: string;
  settings: TSettings;
  firm: RiaosConfig["firm"];
  events: EventBus;
  /** Audit-log helper pre-scoped to this module. */
  audit(entry: Omit<AuditEntryInput, "module">): Promise<void>;
  auditLog: AuditLog;
  /** Get a provider instance for a port: own ports by local name ("contacts"), others by full id ("crm.contacts"). */
  port<T>(id: string): T;
  /** Which provider was configured for one of this module's ports. */
  providerFor(portName: string): string;
  /** Read a secret by name from the secret store (env in dev). */
  secret(name: string): string | undefined;
  /** True if the module with this id is enabled. Use before integrating with an optional module. */
  isEnabled(moduleId: string): boolean;
  /** Register an HTTP route mounted under /api/<moduleId>. */
  route(def: RouteDefinition): void;
  log: Logger;
}
