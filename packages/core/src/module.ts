import type { z } from "zod";
import type { ModuleContext } from "./context.js";

/** Broad grouping used for navigation and docs. */
export type ModuleCategory =
  | "platform"
  | "relationship"
  | "portfolio"
  | "planning"
  | "operations"
  | "finance"
  | "compliance";

/**
 * A port is a capability a module exposes behind a swappable provider.
 * Example: the CRM module's `contacts` port can be served by the native
 * RIAos store or by a Wealthbox adapter. Config picks which one.
 */
export interface PortDefinition {
  /** Local name within the module, e.g. "contacts". Full id is `${moduleId}.${name}`. */
  name: string;
  description: string;
  /** Provider used when config does not choose one. */
  defaultProvider: string;
}

/** Creates a provider instance for a port. */
export type ProviderFactory<T = unknown> = (ctx: ProviderContext) => T | Promise<T>;

export interface ProviderContext {
  /** The module's validated settings. */
  settings: unknown;
  /** Provider-specific options from config (API base URLs, account ids, ...). Never secrets in plain config. */
  options: Record<string, unknown>;
  /** Read a secret by name from the secret store (env in dev). */
  secret(name: string): string | undefined;
}

export interface ModuleManifest<TSettings = unknown> {
  /** Stable kebab-case id, e.g. "crm", "portfolio-accounting". */
  id: string;
  name: string;
  version: string;
  description: string;
  category: ModuleCategory;
  /**
   * stable: production-ready. preview: works, still changing.
   * planned: contract defined (ports, domain types) but not implemented; cannot be enabled.
   */
  status: "stable" | "preview" | "planned";
  /** Modules that must be enabled for this one to run. */
  dependsOn?: string[];
  /** Modules this one integrates with when they are enabled, but doesn't require. */
  integratesWith?: string[];
  /** Swappable capabilities this module exposes. */
  ports?: PortDefinition[];
  /** Zod schema for module settings. Defaults are applied from it. */
  settings?: z.ZodType<TSettings, z.ZodTypeDef, unknown>;
  /** External products whose role this module covers (documentation only). */
  replaces?: string[];
}

export interface RiaModule<TSettings = unknown> {
  manifest: ModuleManifest<TSettings>;
  /** providers[portName][providerId] = factory */
  providers?: Record<string, Record<string, ProviderFactory>>;
  /** Called once at boot, in dependency order. Register routes, subscribe to events. */
  register?(ctx: ModuleContext<TSettings>): void | Promise<void>;
  /** Called on shutdown, in reverse dependency order. */
  shutdown?(ctx: ModuleContext<TSettings>): void | Promise<void>;
}

/** Identity helper that preserves types when declaring a module. */
export function defineModule<TSettings = unknown>(mod: RiaModule<TSettings>): RiaModule<TSettings> {
  return mod;
}

export function portId(moduleId: string, portName: string): string {
  return `${moduleId}.${portName}`;
}
