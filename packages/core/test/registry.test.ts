import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ConfigError, defineModule, resolvePlan, type RiaModule, type RiaosConfig } from "../src/index.js";

const firm = { name: "Test", timeZone: "UTC" };
const mod = (id: string, extra: Partial<RiaModule["manifest"]> = {}, providers?: RiaModule["providers"]): RiaModule =>
  defineModule({
    manifest: { id, name: id, version: "1.0.0", description: id, category: "operations", status: "stable", ...extra },
    providers,
  }) as RiaModule;

const cfg = (modules: RiaosConfig["modules"]): RiaosConfig => ({ firm, modules });

function problems(fn: () => unknown): string[] {
  try {
    fn();
  } catch (e) {
    if (e instanceof ConfigError) return e.problems;
    throw e;
  }
  throw new Error("expected ConfigError");
}

describe("resolvePlan", () => {
  it("orders enabled modules dependencies-first and lists disabled ones", () => {
    const mods = [mod("billing", { dependsOn: ["crm", "portfolio"] }), mod("crm"), mod("portfolio", { dependsOn: ["crm"] }), mod("planning")];
    const plan = resolvePlan(cfg({ billing: { enabled: true }, crm: { enabled: true }, portfolio: { enabled: true } }), mods);
    expect(plan.modules.map((p) => p.module.manifest.id)).toEqual(["crm", "portfolio", "billing"]);
    expect(plan.disabled).toEqual(["planning"]);
  });

  it("treats modules missing from config as disabled", () => {
    const plan = resolvePlan(cfg({}), [mod("crm")]);
    expect(plan.modules).toEqual([]);
    expect(plan.disabled).toEqual(["crm"]);
  });

  it("refuses to enable a module whose dependency is off", () => {
    const p = problems(() => resolvePlan(cfg({ billing: { enabled: true }, crm: { enabled: false } }), [mod("billing", { dependsOn: ["crm"] }), mod("crm")]));
    expect(p).toEqual([`"billing" requires "crm" — enable "crm" or disable "billing"`]);
  });

  it("reports every problem at once", () => {
    const p = problems(() =>
      resolvePlan(cfg({ ghost: { enabled: true }, a: { enabled: true }, b: { enabled: true } }), [mod("a", { dependsOn: ["b"] }), mod("b", { dependsOn: ["a"] })]),
    );
    expect(p).toContain(`Config references unknown module "ghost"`);
    expect(p.some((x) => x.startsWith("Dependency cycle:"))).toBe(true);
  });

  it("refuses to enable planned modules", () => {
    const p = problems(() => resolvePlan(cfg({ crm: { enabled: true } }), [mod("crm", { status: "planned" })]));
    expect(p[0]).toMatch(/planned but not implemented/);
  });

  it("validates settings and applies schema defaults", () => {
    const m = mod("rem", { settings: z.object({ days: z.number().int().default(3) }) });
    expect(resolvePlan(cfg({ rem: { enabled: true } }), [m]).modules[0]!.settings).toEqual({ days: 3 });
    expect(problems(() => resolvePlan(cfg({ rem: { enabled: true, settings: { days: "x" } } }), [m]))[0]).toMatch(/"rem" setting days/);
  });

  it("selects default or configured providers and rejects unknown ones", () => {
    const m = mod(
      "crm",
      { ports: [{ name: "records", description: "", defaultProvider: "native" }] },
      { records: { native: () => ({}), wealthbox: () => ({}) } },
    );
    expect(resolvePlan(cfg({ crm: { enabled: true } }), [m]).modules[0]!.providers[0]!.provider).toBe("native");
    const sel = resolvePlan(cfg({ crm: { enabled: true, providers: { records: { use: "wealthbox", options: { region: "us" } } } } }), [m])
      .modules[0]!.providers[0]!;
    expect(sel).toMatchObject({ port: "crm.records", provider: "wealthbox", options: { region: "us" } });
    expect(problems(() => resolvePlan(cfg({ crm: { enabled: true, providers: { records: "redtail" } } }), [m]))[0]).toBe(
      `"crm.records" provider "redtail" not found (available: native, wealthbox)`,
    );
    expect(problems(() => resolvePlan(cfg({ crm: { enabled: true, providers: { nope: "x" } } }), [m]))[0]).toBe(`"crm" has no port "nope"`);
  });
});
