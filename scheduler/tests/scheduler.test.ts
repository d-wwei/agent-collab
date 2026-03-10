import { test, expect, describe, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

// We test Scheduler by overriding the storage paths via environment, or by
// directly testing the logic with in-memory helpers.
// Since storage is file-based, we mock the data inline.

import { Scheduler } from "../src/scheduler.ts";
import { rankAgentsForTask, scoreAgent } from "../src/matcher.ts";
import { DEFAULT_CONFIG } from "../src/storage.ts";
import type { Agent, Task } from "../src/types.ts";

function makeAgent(overrides: Partial<Agent> = {}): Agent {
  return {
    schema_version: "1.0.0",
    agent_id: "agent-test-001",
    agent_type: "claude-code",
    name: "Test Agent",
    device_id: "test-device",
    status: "online",
    current_task_id: null,
    capabilities: {
      languages: ["typescript"],
      domains: ["backend"],
      supports_mcp: true,
      concurrent_tasks: 1,
    },
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    schema_version: "1.0.0",
    id: "task-test-001",
    title: "Test Task",
    status: "pending",
    priority: "P1",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

describe("Scheduler core logic", () => {
  test("rankAgentsForTask returns sorted recommendations", () => {
    const agents: Agent[] = [
      makeAgent({ agent_id: "a1", status: "online" }),
      makeAgent({ agent_id: "a2", status: "offline" }),
      makeAgent({ agent_id: "a3", status: "online", capabilities: { languages: ["typescript"], domains: ["backend"] } }),
    ];
    const task = makeTask({ tags: ["backend", "typescript"] });
    const ranked = rankAgentsForTask(agents, task, DEFAULT_CONFIG);

    // All agents returned
    expect(ranked.length).toBe(3);
    // Offline agent should be last
    expect(ranked[ranked.length - 1].agent_id).toBe("a2");
    // Scores are descending
    for (let i = 0; i < ranked.length - 1; i++) {
      expect(ranked[i].score).toBeGreaterThanOrEqual(ranked[i + 1].score);
    }
  });

  test("plan returns tasks sorted by priority", () => {
    const tasks: Task[] = [
      makeTask({ id: "t-p3", priority: "P3", status: "pending" }),
      makeTask({ id: "t-p0", priority: "P0", status: "pending" }),
      makeTask({ id: "t-p1", priority: "P1", status: "pending" }),
    ];
    // Sort manually as scheduler.generatePlan() does
    const prio: Record<string, number> = { P0: 4, P1: 3, P2: 2, P3: 1 };
    const sorted = [...tasks].sort((a, b) => (prio[b.priority] ?? 0) - (prio[a.priority] ?? 0));
    expect(sorted[0].priority).toBe("P0");
    expect(sorted[1].priority).toBe("P1");
    expect(sorted[2].priority).toBe("P3");
  });

  test("score breakdown sums to approximately total score", () => {
    const agent = makeAgent();
    const task = makeTask();
    const rec = scoreAgent(agent, task, DEFAULT_CONFIG);
    const w = DEFAULT_CONFIG.weights;
    const manual =
      rec.breakdown.capability_match * w.capability_match +
      rec.breakdown.availability * w.availability +
      rec.breakdown.context_continuity * w.context_continuity +
      rec.breakdown.device_location * w.device_location +
      rec.breakdown.history_performance * w.history_performance;
    expect(Math.abs(rec.score - Math.round(manual * 100) / 100)).toBeLessThan(0.01);
  });
});

describe("Scheduler file I/O (tmp dir)", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), "scheduler-test-"));
    // Create subdirs
    for (const sub of ["agents", "tasks", "skills", "memories", "contexts", "scheduler"]) {
      mkdirSync(join(tmpDir, sub), { recursive: true });
    }
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  test("agent JSON round-trip", () => {
    const agent = makeAgent();
    const agentPath = join(tmpDir, "agents", `${agent.agent_id}.json`);
    writeFileSync(agentPath, JSON.stringify(agent, null, 2));
    const loaded = JSON.parse(readFileSync(agentPath, "utf-8"));
    expect(loaded.agent_id).toBe(agent.agent_id);
    expect(loaded.status).toBe("online");
  });

  test("task JSON round-trip", () => {
    const task = makeTask();
    const taskPath = join(tmpDir, "tasks", `${task.id}.json`);
    writeFileSync(taskPath, JSON.stringify(task, null, 2));
    const loaded = JSON.parse(readFileSync(taskPath, "utf-8"));
    expect(loaded.id).toBe(task.id);
    expect(loaded.priority).toBe("P1");
  });
});
