import { test, expect, describe } from "bun:test";
import { scoreAgent, rankAgentsForTask, rankTasksForAgent, scoreTaskForAgent } from "../src/matcher.ts";
import type { Agent, Task, SchedulerConfig } from "../src/types.ts";
import { DEFAULT_CONFIG } from "../src/storage.ts";

const config: SchedulerConfig = DEFAULT_CONFIG;

function makeAgent(overrides: Partial<Agent> = {}): Agent {
  return {
    schema_version: "1.0.0",
    agent_id: "agent-001",
    agent_type: "claude-code",
    name: "Test Agent",
    device_id: "test-device",
    status: "online",
    current_task_id: null,
    capabilities: {
      languages: ["typescript", "python"],
      domains: ["backend", "devops"],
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
    id: "task-001",
    title: "Implement backend API",
    description: "Build a typescript backend API with authentication",
    status: "pending",
    priority: "P1",
    tags: ["backend", "typescript"],
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

describe("scoreAgent", () => {
  test("online agent with matching capabilities gets high score", () => {
    const agent = makeAgent();
    const task = makeTask();
    const rec = scoreAgent(agent, task, config);
    expect(rec.score).toBeGreaterThan(0.6);
    expect(rec.agent_id).toBe("agent-001");
  });

  test("offline agent gets low score", () => {
    const agent = makeAgent({ status: "offline" });
    const task = makeTask();
    const rec = scoreAgent(agent, task, config);
    expect(rec.score).toBeLessThan(0.5);
  });

  test("busy agent with concurrent_tasks=1 gets penalized", () => {
    const online = makeAgent({ status: "online" });
    const busy = makeAgent({ status: "busy" });
    const task = makeTask();
    const onlineRec = scoreAgent(online, task, config);
    const busyRec = scoreAgent(busy, task, config);
    expect(onlineRec.score).toBeGreaterThan(busyRec.score);
  });

  test("agent already assigned to task gets context continuity bonus", () => {
    const agent = makeAgent();
    const task = makeTask({ assignee: { agent_id: "agent-001" } });
    const rec = scoreAgent(agent, task, config);
    expect(rec.breakdown.context_continuity).toBe(1.0);
  });

  test("agent without context gets 0 context continuity", () => {
    const agent = makeAgent({ agent_id: "agent-002" });
    const task = makeTask({ assignee: { agent_id: "agent-001" } });
    const rec = scoreAgent(agent, task, config);
    expect(rec.breakdown.context_continuity).toBe(0.0);
  });

  test("local agent gets better device score for local tasks", () => {
    const localAgent = makeAgent({
      device_info: { location: "local" },
    });
    const cloudAgent = makeAgent({
      agent_id: "agent-002",
      device_info: { location: "cloud" },
    });
    const task = makeTask({ tags: ["local-only"] });
    const localRec = scoreAgent(localAgent, task, config);
    const cloudRec = scoreAgent(cloudAgent, task, config);
    expect(localRec.breakdown.device_location).toBeGreaterThan(cloudRec.breakdown.device_location);
  });

  test("reasons array is populated", () => {
    const agent = makeAgent();
    const task = makeTask();
    const rec = scoreAgent(agent, task, config);
    expect(rec.reasons.length).toBeGreaterThan(0);
  });
});

describe("rankAgentsForTask", () => {
  test("returns agents sorted by score descending", () => {
    const goodAgent = makeAgent({ agent_id: "good", status: "online" });
    const badAgent = makeAgent({ agent_id: "bad", status: "offline" });
    const task = makeTask();
    const ranked = rankAgentsForTask([goodAgent, badAgent], task, config);
    expect(ranked[0].agent_id).toBe("good");
    expect(ranked[1].agent_id).toBe("bad");
  });
});

describe("rankTasksForAgent", () => {
  test("filters out non-pending tasks", () => {
    const agent = makeAgent();
    const pending = makeTask({ id: "t1", status: "pending" });
    const completed = makeTask({ id: "t2", status: "completed" });
    const ranked = rankTasksForAgent(agent, [pending, completed]);
    expect(ranked.map(t => t.id)).not.toContain("t2");
    expect(ranked.map(t => t.id)).toContain("t1");
  });

  test("P0 tasks ranked before P3 tasks", () => {
    const agent = makeAgent();
    const p0 = makeTask({ id: "t-p0", priority: "P0", status: "pending" });
    const p3 = makeTask({ id: "t-p3", priority: "P3", status: "pending" });
    const ranked = rankTasksForAgent(agent, [p3, p0]);
    expect(ranked[0].id).toBe("t-p0");
  });
});

describe("scoreTaskForAgent", () => {
  test("pending task returns positive score", () => {
    const agent = makeAgent();
    const task = makeTask({ status: "pending" });
    expect(scoreTaskForAgent(agent, task)).toBeGreaterThan(0);
  });

  test("completed task returns 0", () => {
    const agent = makeAgent();
    const task = makeTask({ status: "completed" });
    expect(scoreTaskForAgent(agent, task)).toBe(0);
  });

  test("P0 scores higher than P3", () => {
    const agent = makeAgent();
    const p0 = makeTask({ priority: "P0", status: "pending" });
    const p3 = makeTask({ priority: "P3", status: "pending" });
    expect(scoreTaskForAgent(agent, p0)).toBeGreaterThan(scoreTaskForAgent(agent, p3));
  });
});
