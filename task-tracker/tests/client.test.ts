import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { TaskClient, TaskNotFoundError } from "../src/client.js";

let dir: string;
let client: TaskClient;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "task-client-test-"));
  client = new TaskClient(dir);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("TaskClient.createTask", () => {
  it("creates a task with defaults", () => {
    const task = client.createTask({ title: "Hello" });
    expect(task.title).toBe("Hello");
    expect(task.status).toBe("pending");
    expect(task.priority).toBe("P2");
  });

  it("registers subtask on parent", () => {
    const parent = client.createTask({ title: "Parent" });
    const child = client.createTask({ title: "Child", parent_id: parent.id });
    const reloaded = client.getTask(parent.id);
    expect(reloaded.subtask_ids).toContain(child.id);
    expect(child.parent_id).toBe(parent.id);
  });
});

describe("TaskClient.updateTask", () => {
  it("updates metadata fields", () => {
    const task = client.createTask({ title: "Old title" });
    client.updateTask(task.id, { title: "New title", priority: "P1" });
    const t = client.getTask(task.id);
    expect(t.title).toBe("New title");
    expect(t.priority).toBe("P1");
  });
});

describe("TaskClient.changeStatus", () => {
  it("transitions status and records history", () => {
    const task = client.createTask({ title: "T" });
    client.changeStatus(task.id, "in_progress", { note: "go" });
    const t = client.getTask(task.id);
    expect(t.status).toBe("in_progress");
    expect(t.history).toHaveLength(1);
    expect(t.history![0].note).toBe("go");
  });

  it("rejects invalid transitions", () => {
    const task = client.createTask({ title: "T" });
    expect(() => client.changeStatus(task.id, "completed")).toThrow();
  });
});

describe("TaskClient.startTask / completeTask", () => {
  it("start sets assignee and transitions status", () => {
    const agentId = crypto.randomUUID();
    const task = client.createTask({ title: "T" });
    client.startTask(task.id, agentId);
    const t = client.getTask(task.id);
    expect(t.status).toBe("in_progress");
    expect(t.assignee?.agent_id).toBe(agentId);
  });

  it("complete sets result and transitions status", () => {
    const task = client.createTask({ title: "T" });
    client.startTask(task.id);
    client.completeTask(task.id, { summary: "Done", output_refs: ["a.ts"] });
    const t = client.getTask(task.id);
    expect(t.status).toBe("completed");
    expect(t.result?.summary).toBe("Done");
    expect(t.result?.output_refs).toContain("a.ts");
  });
});

describe("TaskClient.addNote", () => {
  it("adds a note without changing status", () => {
    const task = client.createTask({ title: "T" });
    client.addNote(task.id, "progress note");
    const t = client.getTask(task.id);
    expect(t.status).toBe("pending");
    expect(t.history?.some((h) => h.note === "progress note")).toBe(true);
  });
});

describe("TaskClient.deleteTask", () => {
  it("deletes task and cleans parent reference", () => {
    const parent = client.createTask({ title: "Parent" });
    const child = client.createTask({ title: "Child", parent_id: parent.id });
    client.deleteTask(child.id);
    expect(() => client.getTask(child.id)).toThrow(TaskNotFoundError);
    const p = client.getTask(parent.id);
    expect(p.subtask_ids ?? []).not.toContain(child.id);
  });
});

describe("TaskClient.linkDependency", () => {
  it("links dependency without duplicates", () => {
    const t1 = client.createTask({ title: "A" });
    const t2 = client.createTask({ title: "B" });
    client.linkDependency(t2.id, t1.id);
    client.linkDependency(t2.id, t1.id); // idempotent
    const t = client.getTask(t2.id);
    expect(t.dependencies?.filter((d) => d === t1.id)).toHaveLength(1);
  });

  it("throws when dependency task not found", () => {
    const t = client.createTask({ title: "T" });
    expect(() =>
      client.linkDependency(t.id, "00000000-0000-4000-8000-000000000000")
    ).toThrow();
  });
});

describe("TaskClient.linkContext", () => {
  it("links context ID", () => {
    const task = client.createTask({ title: "T" });
    const ctxId = crypto.randomUUID();
    client.linkContext(task.id, ctxId);
    expect(client.getTask(task.id).context_refs).toContain(ctxId);
  });
});

describe("TaskClient.linkParent", () => {
  it("sets parent and registers subtask", () => {
    const parent = client.createTask({ title: "P" });
    const child = client.createTask({ title: "C" });
    client.linkParent(child.id, parent.id);
    expect(client.getTask(child.id).parent_id).toBe(parent.id);
    expect(client.getTask(parent.id).subtask_ids).toContain(child.id);
  });

  it("moves child from old parent to new parent", () => {
    const p1 = client.createTask({ title: "P1" });
    const p2 = client.createTask({ title: "P2" });
    const child = client.createTask({ title: "C", parent_id: p1.id });
    client.linkParent(child.id, p2.id);
    expect(client.getTask(p1.id).subtask_ids ?? []).not.toContain(child.id);
    expect(client.getTask(p2.id).subtask_ids).toContain(child.id);
    expect(client.getTask(child.id).parent_id).toBe(p2.id);
  });
});

describe("TaskClient.handoff", () => {
  it("updates assignee, context_refs, and history", () => {
    const task = client.createTask({ title: "T" });
    const fromId = crypto.randomUUID();
    const toId = crypto.randomUUID();
    const ctxId = crypto.randomUUID();

    client.handoff(task.id, {
      from_agent_id: fromId,
      to_agent_id: toId,
      context_id: ctxId,
      note: "finished frontend",
    });

    const t = client.getTask(task.id);
    expect(t.assignee?.agent_id).toBe(toId);
    expect(t.context_refs).toContain(ctxId);
    expect(t.history?.some((h) => h.note?.includes("finished frontend"))).toBe(
      true
    );
    expect(t.history?.some((h) => h.agent_id === fromId)).toBe(true);
  });

  it("does not duplicate context_ref on repeated handoff", () => {
    const task = client.createTask({ title: "T" });
    const ctxId = crypto.randomUUID();
    const agentA = crypto.randomUUID();
    const agentB = crypto.randomUUID();

    client.handoff(task.id, { from_agent_id: agentA, to_agent_id: agentB, context_id: ctxId });
    client.handoff(task.id, { from_agent_id: agentB, to_agent_id: agentA, context_id: ctxId });

    const t = client.getTask(task.id);
    expect(t.context_refs?.filter((c) => c === ctxId)).toHaveLength(1);
  });
});
