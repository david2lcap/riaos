import { defineConfig, type Logger } from "@riaos/core";
import { describe, expect, it } from "vitest";
import config from "../../../riaos.config.js";
import { allModules, buildServer } from "../src/index.js";

const quiet: Logger = { info() {}, warn() {}, error() {} };
const as = (user: string) => ({ "x-riaos-user": user });

describe("RIAos API (default config)", () => {
  it("boots the shipped config and reports module status", async () => {
    const { app } = await buildServer({ config, modules: allModules, logger: quiet });
    const mods = (await app.inject({ url: "/api/modules" })).json() as { id: string; enabled: boolean; status: string }[];
    expect(mods.filter((m) => m.enabled).map((m) => m.id)).toEqual(["onboarding", "reminders", "tasks"]);
    expect(mods.find((m) => m.id === "portfolio-accounting")).toMatchObject({ enabled: false, status: "planned" });
    await app.close();
  });

  it("runs the task lifecycle with audit trail and a daily digest", async () => {
    const { app } = await buildServer({ config, modules: allModules, logger: quiet });

    const mk = async (title: string, dueDate: string) =>
      (await app.inject({ method: "POST", url: "/api/tasks", headers: as("advisor-1"), payload: { title, dueDate, assigneeId: "advisor-1" } })).json();

    const overdue = await mk("Send IPS to Smiths", "2026-12-01");
    await mk("Q4 review prep: Jones", "2026-12-03");
    await mk("RMD check: Lee", "2026-12-05");
    await mk("Far future", "2027-03-01");

    const bad = await app.inject({ method: "POST", url: "/api/tasks", payload: { title: "", dueDate: "tomorrow" } });
    expect(bad.statusCode).toBe(400);

    const digest = (await app.inject({ url: "/api/reminders/daily?date=2026-12-03&userId=advisor-1" })).json();
    expect(digest.overdue.map((t: { title: string }) => t.title)).toEqual(["Send IPS to Smiths"]);
    expect(digest.dueToday.map((t: { title: string }) => t.title)).toEqual(["Q4 review prep: Jones"]);
    expect(digest.upcoming.map((t: { title: string }) => t.title)).toEqual(["RMD check: Lee"]);

    const done = await app.inject({ method: "POST", url: `/api/tasks/${overdue.id}/complete`, headers: as("advisor-1") });
    expect(done.json()).toMatchObject({ status: "done" });
    expect(done.json().completedAt).toBeTypeOf("string");
    expect((await app.inject({ url: "/api/reminders/daily?date=2026-12-03&userId=advisor-1" })).json().overdue).toEqual([]);

    expect((await app.inject({ url: "/api/tasks/nope" })).statusCode).toBe(404);

    const audit = (await app.inject({ url: `/api/audit?subject=task:${overdue.id}` })).json();
    expect(audit.map((e: { action: string; actor: string }) => [e.action, e.actor])).toEqual([
      ["task.created", "advisor-1"],
      ["task.completed", "advisor-1"],
    ]);
    expect((await app.inject({ url: "/api/audit/verify" })).json()).toEqual({ intact: true, brokenAt: null });
    await app.close();
  });

  it("turning tasks off while reminders is on is rejected with a clear message", async () => {
    const off = defineConfig({ ...config, modules: { ...config.modules, tasks: { enabled: false } } });
    await expect(buildServer({ config: off, modules: allModules, logger: quiet })).rejects.toThrow(
      /"reminders" requires "tasks"/,
    );
  });

  it("modules can be turned off entirely", async () => {
    const off = defineConfig({ ...config, modules: { ...config.modules, tasks: { enabled: false }, reminders: { enabled: false } } });
    const { app } = await buildServer({ config: off, modules: allModules, logger: quiet });
    expect((await app.inject({ url: "/api/tasks" })).statusCode).toBe(404);
    await app.close();
  });
});
