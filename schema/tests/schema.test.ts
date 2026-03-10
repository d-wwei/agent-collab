import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

import {
  createTask,
  createContext,
  createAgent,
  createSkill,
  createMemory,
} from "../src/factories.js";

import {
  validateTaskData,
  validateContextData,
  validateAgentData,
  validateSkillData,
  validateMemoryData,
} from "../src/validators.js";

import { EntityStore } from "../src/storage.js";
import type { Task, Context, Agent, Skill, Memory } from "../src/types.js";

// ─── Factories ────────────────────────────────────────────────────────────────

describe("createTask", () => {
  it("fills required fields with defaults", () => {
    const t = createTask({ title: "Test task" });
    expect(t.schema_version).toBe("1.0.0");
    expect(t.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(t.status).toBe("pending");
    expect(t.priority).toBe("P2");
    expect(t.created_at).toBeTruthy();
    expect(t.updated_at).toBe(t.created_at);
  });

  it("accepts optional fields", () => {
    const t = createTask({
      title: "Task with extras",
      priority: "P0",
      status: "in_progress",
      project: "my-project",
      tags: ["infra"],
    });
    expect(t.priority).toBe("P0");
    expect(t.project).toBe("my-project");
    expect(t.tags).toEqual(["infra"]);
  });
});

describe("createContext", () => {
  it("fills required fields", () => {
    const c = createContext({
      type: "task_handoff",
      summary: "Handoff summary",
      source: { agent_id: "b2c3d4e5-f6a7-8901-bcde-f12345678901" },
    });
    expect(c.schema_version).toBe("1.0.0");
    expect(c.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(c.type).toBe("task_handoff");
  });
});

describe("createAgent", () => {
  it("fills required fields", () => {
    const a = createAgent({
      agent_type: "claude-code",
      device_id: "my-machine",
    });
    expect(a.agent_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.status).toBe("offline");
    expect(a.capabilities).toEqual({});
  });
});

describe("createSkill", () => {
  it("fills required fields", () => {
    const s = createSkill({
      name: "git-mcp",
      version: "1.0.0",
      type: "mcp_server",
    });
    expect(s.skill_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(s.name).toBe("git-mcp");
  });
});

describe("createMemory", () => {
  it("fills required fields with access_count=0", () => {
    const m = createMemory({
      type: "fact",
      content: "This project uses PostgreSQL",
      scope: "project",
      project: "web-app",
    });
    expect(m.memory_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(m.access_count).toBe(0);
    expect(m.scope).toBe("project");
  });
});

// ─── Validators ───────────────────────────────────────────────────────────────

describe("validateTaskData", () => {
  it("passes for a valid factory-created task", () => {
    const t = createTask({ title: "Valid task", priority: "P1" });
    const result = validateTaskData(t);
    expect(result.valid).toBe(true);
  });

  it("fails when required field is missing", () => {
    const bad = { id: "abc", status: "pending" }; // missing title, created_at, etc
    const result = validateTaskData(bad);
    expect(result.valid).toBe(false);
    expect(result.errors?.length).toBeGreaterThan(0);
  });

  it("fails for invalid status enum", () => {
    const t = createTask({ title: "x" }) as Record<string, unknown>;
    t.status = "flying";
    const result = validateTaskData(t);
    expect(result.valid).toBe(false);
  });

  it("fails for invalid priority", () => {
    const t = createTask({ title: "x" }) as Record<string, unknown>;
    t.priority = "P9";
    const result = validateTaskData(t);
    expect(result.valid).toBe(false);
  });
});

describe("validateContextData", () => {
  it("passes for valid context", () => {
    const c = createContext({
      type: "session_summary",
      summary: "All done",
      source: { agent_id: "b2c3d4e5-f6a7-8901-bcde-f12345678901" },
    });
    expect(validateContextData(c).valid).toBe(true);
  });

  it("fails for invalid context type", () => {
    const c = createContext({
      type: "session_summary",
      summary: "s",
      source: { agent_id: "b2c3d4e5-f6a7-8901-bcde-f12345678901" },
    }) as Record<string, unknown>;
    c.type = "invalid_type";
    expect(validateContextData(c).valid).toBe(false);
  });
});

describe("validateAgentData", () => {
  it("passes for valid agent", () => {
    const a = createAgent({ agent_type: "codex", device_id: "cloud-1" });
    expect(validateAgentData(a).valid).toBe(true);
  });
});

describe("validateSkillData", () => {
  it("passes for valid skill", () => {
    const s = createSkill({ name: "x", version: "2.0.0", type: "plugin" });
    expect(validateSkillData(s).valid).toBe(true);
  });

  it("fails for invalid semver format", () => {
    const s = createSkill({
      name: "x",
      version: "not-semver",
      type: "plugin",
    });
    expect(validateSkillData(s).valid).toBe(false);
  });
});

describe("validateMemoryData", () => {
  it("passes for valid memory", () => {
    const m = createMemory({
      type: "decision",
      content: "Use Bun over Node",
      scope: "global",
    });
    expect(validateMemoryData(m).valid).toBe(true);
  });

  it("fails for confidence out of range", () => {
    const m = createMemory({
      type: "fact",
      content: "x",
      scope: "global",
    }) as Record<string, unknown>;
    m.confidence = 1.5;
    expect(validateMemoryData(m).valid).toBe(false);
  });
});

// ─── Storage ──────────────────────────────────────────────────────────────────

describe("EntityStore", () => {
  let tmpDir: string;
  let store: EntityStore<Task>;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), "agent-collab-test-"));
    store = new EntityStore<Task>(join(tmpDir, "tasks"), "id");
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it("saves and loads an entity", async () => {
    const t = createTask({ title: "Stored task", priority: "P0" });
    await store.save(t);
    const loaded = store.load(t.id);
    expect(loaded.id).toBe(t.id);
    expect(loaded.title).toBe("Stored task");
  });

  it("throws on load of missing entity", () => {
    expect(() => store.load("nonexistent-id")).toThrow();
  });

  it("exists returns true/false correctly", async () => {
    const t = createTask({ title: "Check exists" });
    expect(store.exists(t.id)).toBe(false);
    await store.save(t);
    expect(store.exists(t.id)).toBe(true);
  });

  it("delete removes the entity", async () => {
    const t = createTask({ title: "To delete" });
    await store.save(t);
    store.delete(t.id);
    expect(store.exists(t.id)).toBe(false);
  });

  it("listIds returns all saved entity IDs", async () => {
    const t1 = createTask({ title: "Task 1" });
    const t2 = createTask({ title: "Task 2" });
    await store.save(t1);
    await store.save(t2);
    const ids = store.listIds();
    expect(ids).toContain(t1.id);
    expect(ids).toContain(t2.id);
  });

  it("loadAll returns all entities", async () => {
    const tasks = [
      createTask({ title: "T1" }),
      createTask({ title: "T2" }),
      createTask({ title: "T3" }),
    ];
    await Promise.all(tasks.map((t) => store.save(t)));
    const all = store.loadAll();
    expect(all.length).toBe(3);
  });
});
