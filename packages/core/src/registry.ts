import type { ModuleConfig, RiaosConfig } from "./config.js";
import { portId, type RiaModule } from "./module.js";

export interface ProviderSelection {
  port: string; // full id: "crm.contacts"
  moduleId: string;
  portName: string;
  provider: string;
  options: Record<string, unknown>;
}

export interface ModulePlan {
  module: RiaModule;
  settings: unknown;
  providers: ProviderSelection[];
}

export interface BootPlan {
  /** Enabled modules in dependency order (dependencies first). */
  modules: ModulePlan[];
  disabled: string[];
}

export class ConfigError extends Error {
  constructor(public problems: string[]) {
    super(`Invalid RIAos configuration:\n  - ${problems.join("\n  - ")}`);
  }
}

/**
 * Turns config + available modules into an ordered boot plan.
 * Collects every problem (not just the first) so a misconfigured firm sees the full list.
 */
export function resolvePlan(config: RiaosConfig, available: RiaModule[]): BootPlan {
  const problems: string[] = [];
  const byId = new Map<string, RiaModule>();
  for (const m of available) {
    if (byId.has(m.manifest.id)) problems.push(`Duplicate module id "${m.manifest.id}"`);
    byId.set(m.manifest.id, m);
  }

  for (const id of Object.keys(config.modules)) {
    if (!byId.has(id)) problems.push(`Config references unknown module "${id}"`);
  }

  const cfg = (id: string): ModuleConfig | undefined => config.modules[id];
  const enabled = new Set([...byId.keys()].filter((id) => cfg(id)?.enabled === true));

  const plans = new Map<string, ModulePlan>();
  for (const id of enabled) {
    const mod = byId.get(id)!;
    const mc = cfg(id)!;

    if (mod.manifest.status === "planned") {
      problems.push(`"${id}" is planned but not implemented yet — set enabled: false`);
    }

    for (const dep of mod.manifest.dependsOn ?? []) {
      if (!byId.has(dep)) problems.push(`"${id}" depends on unknown module "${dep}"`);
      else if (!enabled.has(dep)) problems.push(`"${id}" requires "${dep}" — enable "${dep}" or disable "${id}"`);
    }

    let settings: unknown = mc.settings ?? {};
    if (mod.manifest.settings) {
      const parsed = mod.manifest.settings.safeParse(mc.settings ?? {});
      if (parsed.success) settings = parsed.data;
      else
        for (const issue of parsed.error.issues)
          problems.push(`"${id}" setting ${issue.path.join(".") || "(root)"}: ${issue.message}`);
    }

    const declaredPorts = new Set((mod.manifest.ports ?? []).map((p) => p.name));
    for (const name of Object.keys(mc.providers ?? {})) {
      if (!declaredPorts.has(name)) problems.push(`"${id}" has no port "${name}"`);
    }

    const providers: ProviderSelection[] = [];
    for (const port of mod.manifest.ports ?? []) {
      const choice = mc.providers?.[port.name];
      const provider = typeof choice === "string" ? choice : (choice?.use ?? port.defaultProvider);
      const options = typeof choice === "object" ? (choice.options ?? {}) : {};
      const available = Object.keys(mod.providers?.[port.name] ?? {});
      if (!available.includes(provider)) {
        problems.push(
          `"${id}.${port.name}" provider "${provider}" not found (available: ${available.join(", ") || "none"})`,
        );
        continue;
      }
      providers.push({ port: portId(id, port.name), moduleId: id, portName: port.name, provider, options });
    }

    plans.set(id, { module: mod, settings, providers });
  }

  const order = topoSort([...enabled], (id) => (byId.get(id)?.manifest.dependsOn ?? []).filter((d) => enabled.has(d)));
  if ("cycle" in order) problems.push(`Dependency cycle: ${order.cycle.join(" -> ")}`);

  if (problems.length > 0) throw new ConfigError(problems);

  return {
    modules: (order as { sorted: string[] }).sorted.map((id) => plans.get(id)!),
    disabled: [...byId.keys()].filter((id) => !enabled.has(id)).sort(),
  };
}

function topoSort(ids: string[], deps: (id: string) => string[]): { sorted: string[] } | { cycle: string[] } {
  const sorted: string[] = [];
  const state = new Map<string, "visiting" | "done">();
  const stack: string[] = [];

  const visit = (id: string): string[] | null => {
    const s = state.get(id);
    if (s === "done") return null;
    if (s === "visiting") return [...stack.slice(stack.indexOf(id)), id];
    state.set(id, "visiting");
    stack.push(id);
    for (const d of deps(id)) {
      const cycle = visit(d);
      if (cycle) return cycle;
    }
    stack.pop();
    state.set(id, "done");
    sorted.push(id);
    return null;
  };

  // Sort for deterministic boot order among independent modules.
  for (const id of [...ids].sort()) {
    const cycle = visit(id);
    if (cycle) return { cycle };
  }
  return { sorted };
}
