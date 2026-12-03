export interface ModuleConfig {
  enabled: boolean;
  /** Module settings; validated against the module's settings schema. */
  settings?: Record<string, unknown>;
  /** Provider choice per port: { contacts: "wealthbox" } or { contacts: { use: "wealthbox", options: {...} } } */
  providers?: Record<string, string | { use: string; options?: Record<string, unknown> }>;
}

export interface RiaosConfig {
  firm: {
    name: string;
    /** IANA time zone used for reminders and billing cut-offs. */
    timeZone: string;
  };
  modules: Record<string, ModuleConfig>;
}

export function defineConfig(config: RiaosConfig): RiaosConfig {
  return config;
}
