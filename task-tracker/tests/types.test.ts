import { describe, it, expect } from "bun:test";
import {
  createTask,
  validateTask,
  transitionTask,
  STATUS_TRANSITIONS,
  VALID_STATUSES,
  VALID_PRIORITIES,
} from "../src/types.js";

describe("createTask", () => {
  it("sets required defaults", () => {
    const task = createTask({ title: "Hello" });
    expect(task.title).toBe("Hello");
    expect(task.status).toBe("pending");
    expect(task.priority).toBe("P2");
    expect(task.schema_version).toBe("1.0.0");
    expect(task.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );
    expect(task.created_at).toBeTruthy();
    expect(task.updated_at).toBeTruthy();
  });

  it("applies custom fields", () => {
    const task = createTask({
      title: "T",
      priority: "P0",
      project: "web-app",
      tags: ["auth"],
    });
    expect(task.priority).toBe("P0");
    expect(task.project).toBe("web-app");
    expect(task.tags).toEqual(["auth"]);
  });
});

describe("validateTask", () => {
  it("returns empty array for valid task", () => {
    const task = createTask({ title: "Valid task" });
    expect(validateTask(task)).toEqual([]);
  });

  it("catches missing title", () => {
    const task = createTask({ title: "" });
    expect(validateTask(task)).toContain("title is required");
  });

  it("catches title over 200 chars", () => {
    const task = createTask({ title: "x".repeat(201) });
    expect(validateTask(task)).toContain("title exceeds 200 characters");
  });

  it("catches invalid status", () => {
    const task = createTask({ title: "T" });
    (task as any).status = "unknown";
    expect(validateTask(task)).toContain("invalid status: unknown");
  });

  it("catches invalid priority", () => {
    const task = createTask({ title: "T" });
    (task as any).priority = "P9";
    expect(validateTask(task)).toContain("invalid priority: P9");
  });
});

describe("transitionTask", () => {
  it("transitions pending → in_progress", () => {
    const task = createTask({ title: "T" });
    transitionTask(task, "in_progress", { note: "started" });
    expect(task.status).toBe("in_progress");
    expect(task.history).toHaveLength(1);
    expect(task.history![0].from_status).toBe("pending");
    expect(task.history![0].to_status).toBe("in_progress");
    expect(task.history![0].note).toBe("started");
  });

  it("throws on invalid transition", () => {
    const task = createTask({ title: "T" });
    expect(() => transitionTask(task, "completed")).toThrow();
  });

  it("throws from terminal state", () => {
    const task = createTask({ title: "T" });
    transitionTask(task, "in_progress");
    transitionTask(task, "completed");
    expect(() => transitionTask(task, "in_progress")).toThrow();
  });

  it("records agent_id in history", () => {
    const task = createTask({ title: "T" });
    const agentId = crypto.randomUUID();
    transitionTask(task, "in_progress", { agent_id: agentId });
    expect(task.history![0].agent_id).toBe(agentId);
  });

  it("all valid transitions succeed", () => {
    for (const [from, targets] of Object.entries(STATUS_TRANSITIONS)) {
      for (const to of targets) {
        const task = createTask({ title: "T" });
        (task as any).status = from;
        expect(() => transitionTask(task, to as any)).not.toThrow();
      }
    }
  });
});
