import { describe, expect, it } from "vitest";
import { EventBus, InMemoryAuditLog } from "../src/index.js";

describe("InMemoryAuditLog", () => {
  it("chains entries and detects tampering", async () => {
    const log = new InMemoryAuditLog();
    await log.append({ actor: "u1", module: "tasks", action: "task.created", subject: "task:1", data: { title: "Call" } });
    await log.append({ actor: "u1", module: "tasks", action: "task.completed", subject: "task:1" });
    await log.append({ actor: "u2", module: "crm", action: "note.added", subject: "household:9" });
    expect(await log.verify()).toBeNull();
    expect((await log.list({ module: "tasks" })).map((e) => e.seq)).toEqual([1, 2]);

    log._unsafeEntries()[1]!.actor = "someone-else";
    expect(await log.verify()).toBe(2);
  });

  it("detects deleted entries", async () => {
    const log = new InMemoryAuditLog();
    for (let i = 0; i < 3; i++) await log.append({ actor: "u", module: "m", action: "a", subject: `s:${i}` });
    log._unsafeEntries().splice(1, 1);
    expect(await log.verify()).toBe(3);
  });

  it("returns copies so callers cannot rewrite history", async () => {
    const log = new InMemoryAuditLog();
    const e = await log.append({ actor: "u", module: "m", action: "a", subject: "s", data: { n: 1 } });
    (e.data as { n: number }).n = 2;
    (await log.list())[0]!.actor = "x";
    expect(await log.verify()).toBeNull();
  });
});

describe("EventBus", () => {
  it("delivers to exact, prefix and global subscribers", async () => {
    const bus = new EventBus();
    const seen: string[] = [];
    bus.subscribe("tasks.task.completed", () => void seen.push("exact"));
    bus.subscribe("tasks.*", () => void seen.push("prefix"));
    bus.subscribe("*", () => void seen.push("all"));
    bus.subscribe("crm.*", () => void seen.push("wrong"));
    await bus.publish("tasks.task.completed", {}, "u");
    expect(seen.sort()).toEqual(["all", "exact", "prefix"]);
  });

  it("runs all handlers even if one fails, then reports the failure", async () => {
    const bus = new EventBus();
    let ran = false;
    bus.subscribe("x", () => {
      throw new Error("boom");
    });
    bus.subscribe("x", () => void (ran = true));
    await expect(bus.publish("x", {}, "u")).rejects.toBeInstanceOf(AggregateError);
    expect(ran).toBe(true);
  });

  it("unsubscribes", async () => {
    const bus = new EventBus();
    let n = 0;
    const off = bus.subscribe("x", () => void n++);
    await bus.publish("x", {}, "u");
    off();
    await bus.publish("x", {}, "u");
    expect(n).toBe(1);
  });
});
