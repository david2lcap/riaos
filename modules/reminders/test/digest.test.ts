import { MemoryTaskStore } from "@riaos/module-tasks";
import { describe, expect, it } from "vitest";
import { addDays, buildDigest, todayIn } from "../src/index.js";

describe("reminders", () => {
  it("computes today in the firm's time zone", () => {
    const lateEvening = new Date("2026-12-04T03:30:00Z"); // 10:30pm Dec 3 in New York
    expect(todayIn("America/New_York", lateEvening)).toBe("2026-12-03");
    expect(todayIn("UTC", lateEvening)).toBe("2026-12-04");
  });

  it("adds days across month and year boundaries", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });

  it("excludes done tasks, undated tasks and other assignees", async () => {
    const store = new MemoryTaskStore();
    await store.create({ title: "mine", dueDate: "2026-12-03", assigneeId: "a", createdBy: "a" });
    await store.create({ title: "theirs", dueDate: "2026-12-03", assigneeId: "b", createdBy: "a" });
    await store.create({ title: "undated", assigneeId: "a", createdBy: "a" });
    const done = await store.create({ title: "done", dueDate: "2026-12-02", assigneeId: "a", createdBy: "a" });
    await store.update(done.id, { status: "done" });
    const d = await buildDigest(store, { date: "2026-12-03", userId: "a", lookAheadDays: 3 });
    expect([...d.overdue, ...d.dueToday, ...d.upcoming].map((t) => t.title)).toEqual(["mine"]);
  });
});
