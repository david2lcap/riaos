import { InMemoryAuditLog, type AuditLog } from "./audit.js";
import type { RiaosConfig } from "./config.js";
import type { Logger, ModuleContext } from "./context.js";
import { EventBus } from "./events.js";
import type { RouteDefinition } from "./http.js";
import type { RiaModule } from "./module.js";
import { resolvePlan, type BootPlan } from "./registry.js";

export interface MountedRoute extends RouteDefinition {
  moduleId: string;
  /** Full path: /api/<moduleId><path> */
  fullPath: string;
}

export interface KernelOptions {
  config: RiaosConfig;
  modules: RiaModule[];
  auditLog?: AuditLog;
  events?: EventBus;
  secrets?: (name: string) => string | undefined;
  logger?: Logger;
}

export interface ModuleStatus {
  id: string;
  name: string;
  version: string;
  category: string;
  status: string;
  description: string;
  enabled: boolean;
  dependsOn: string[];
  replaces: string[];
  providers: Record<string, string>;
}

const consoleLogger: Logger = {
  info: (m, d) => console.log(`[info] ${m}`, d ?? ""),
  warn: (m, d) => console.warn(`[warn] ${m}`, d ?? ""),
  error: (m, d) => console.error(`[error] ${m}`, d ?? ""),
};

export class Kernel {
  readonly events: EventBus;
  readonly auditLog: AuditLog;
  readonly routes: MountedRoute[] = [];
  private plan: BootPlan;
  private ports = new Map<string, unknown>();
  private contexts = new Map<string, ModuleContext>();
  private booted = false;

  constructor(private opts: KernelOptions) {
    this.plan = resolvePlan(opts.config, opts.modules);
    this.events = opts.events ?? new EventBus();
    this.auditLog = opts.auditLog ?? new InMemoryAuditLog();
  }

  isEnabled(moduleId: string): boolean {
    return this.plan.modules.some((p) => p.module.manifest.id === moduleId);
  }

  async boot(): Promise<void> {
    if (this.booted) throw new Error("Kernel already booted");
    const log = this.opts.logger ?? consoleLogger;
    const secret = this.opts.secrets ?? ((name: string) => process.env[name]);

    for (const plan of this.plan.modules) {
      const id = plan.module.manifest.id;
      for (const sel of plan.providers) {
        const factory = plan.module.providers![sel.portName]![sel.provider]!;
        this.ports.set(sel.port, await factory({ settings: plan.settings, options: sel.options, secret }));
      }

      const ctx: ModuleContext = {
        moduleId: id,
        settings: plan.settings,
        firm: this.opts.config.firm,
        events: this.events,
        auditLog: this.auditLog,
        audit: async (e) => {
          await this.auditLog.append({ ...e, module: id });
        },
        port: <T>(pid: string): T => {
          const full = pid.includes(".") ? pid : `${id}.${pid}`;
          if (!this.ports.has(full)) {
            throw new Error(`Port "${full}" is not available (is its module enabled and booted before "${id}"?)`);
          }
          return this.ports.get(full) as T;
        },
        isEnabled: (m) => this.isEnabled(m),
        providerFor: (name) => {
          const sel = plan.providers.find((p) => p.portName === name);
          if (!sel) throw new Error(`Module "${id}" has no port "${name}"`);
          return sel.provider;
        },
        secret,
        route: (def) => {
          const fullPath = `/api/${id}${def.path === "/" ? "" : def.path}`;
          this.routes.push({ ...def, moduleId: id, fullPath });
        },
        log: {
          info: (m, d) => log.info(`[${id}] ${m}`, d),
          warn: (m, d) => log.warn(`[${id}] ${m}`, d),
          error: (m, d) => log.error(`[${id}] ${m}`, d),
        },
      };
      this.contexts.set(id, ctx);
      await plan.module.register?.(ctx);
      log.info(`module ${id} booted`, { providers: plan.providers.map((p) => `${p.portName}=${p.provider}`) });
    }
    this.booted = true;
  }

  async shutdown(): Promise<void> {
    for (const plan of [...this.plan.modules].reverse()) {
      const ctx = this.contexts.get(plan.module.manifest.id);
      if (ctx) await plan.module.shutdown?.(ctx);
    }
  }

  status(): ModuleStatus[] {
    const enabled = new Map(this.plan.modules.map((p) => [p.module.manifest.id, p]));
    return this.opts.modules
      .map((m) => {
        const plan = enabled.get(m.manifest.id);
        return {
          id: m.manifest.id,
          name: m.manifest.name,
          version: m.manifest.version,
          category: m.manifest.category,
          status: m.manifest.status,
          description: m.manifest.description,
          enabled: !!plan,
          dependsOn: m.manifest.dependsOn ?? [],
          replaces: m.manifest.replaces ?? [],
          providers: Object.fromEntries((plan?.providers ?? []).map((p) => [p.portName, p.provider])),
        };
      })
      .sort((a, b) => a.id.localeCompare(b.id));
  }
}
