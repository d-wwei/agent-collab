/**
 * End-to-end integration test
 *
 * Flow: 创建任务 → 注册 Agent → 调度推荐 → 工作记录 → 压缩上下文 → Agent 接力 → 记忆沉淀 → 完成
 *
 * The test uses:
 *   - @agent-collab/task-tracker  (TaskClient)
 *   - @agent-collab/scheduler     (Scheduler — shared ~/.agent-collab storage)
 *   - @agent-collab/context-compress (ContextEngine — shared ~/.agent-collab storage)
 *   - @agent-collab/memory-store  (MemoryClient — tmp dir to isolate)
 *   - @agent-collab/schema        (type assertions)
 */

import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { mkdtempSync, rmSync, mkdirSync, existsSync, unlinkSync } from "fs";
import { tmpdir, homedir } from "os";
import { join } from "path";

// ── Module imports ────────────────────────────────────────────────────────────
import { TaskClient } from "../../task-tracker/src/client.ts";
import { Scheduler } from "../../scheduler/src/scheduler.ts";
import { ContextEngine } from "../../context-compress/src/engine.ts";
import { MemoryClient } from "../../memory-store/src/client.ts";
import type { Task, Agent, Context, Memory } from "@agent-collab/schema";

// ── Test state ────────────────────────────────────────────────────────────────

const AGENT_COLLAB_DIR = join(homedir(), ".agent-collab");
const PROJECT = "integration-test";

// IDs created during the test (for cleanup)
const createdTaskIds: string[] = [];
const createdAgentIds: string[] = [];
const createdContextIds: string[] = [];
let memTmpDir: string;

// ── Setup / Teardown ──────────────────────────────────────────────────────────

beforeAll(() => {
  // Ensure storage dirs exist
  for (const sub of ["tasks", "agents", "contexts", "scheduler"]) {
    mkdirSync(join(AGENT_COLLAB_DIR, sub), { recursive: true });
  }
  // Memory-store gets a proper tmp dir so it doesn't pollute real memories
  memTmpDir = mkdtempSync(join(tmpdir(), "agent-collab-mem-"));
});

afterAll(() => {
  // Clean up tasks
  for (const id of createdTaskIds) {
    const p = join(AGENT_COLLAB_DIR, "tasks", `${id}.json`);
    if (existsSync(p)) unlinkSync(p);
  }
  // Clean up agents
  for (const id of createdAgentIds) {
    const p = join(AGENT_COLLAB_DIR, "agents", `${id}.json`);
    if (existsSync(p)) unlinkSync(p);
  }
  // Clean up contexts
  for (const id of createdContextIds) {
    const p = join(AGENT_COLLAB_DIR, "contexts", `${id}.json`);
    if (existsSync(p)) unlinkSync(p);
  }
  // Clean up memory tmp dir
  if (existsSync(memTmpDir)) rmSync(memTmpDir, { recursive: true, force: true });
});

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeTasks() {
  return new TaskClient(); // uses default ~/.agent-collab/tasks/
}

function makeScheduler() {
  return new Scheduler(); // uses default ~/.agent-collab/
}

function makeContextEngine() {
  return new ContextEngine(); // uses default ~/.agent-collab/contexts/
}

function makeMemoryClient() {
  return new MemoryClient(memTmpDir);
}

// ── The full flow ─────────────────────────────────────────────────────────────

describe("End-to-end: create → assign → work → handoff → complete → memorize", () => {
  let task: Task;
  let agentAlpha: Agent;
  let agentBeta: Agent;
  let ctx: Context;
  let memory: Memory;

  // ── Step 1: 创建任务 ─────────────────────────────────────────────────────────
  test("Step 1: create a task via TaskClient", () => {
    const client = makeTasks();
    task = client.createTask({
      title: "Implement distributed context protocol",
      description: "Design and implement the inter-agent context handoff protocol.",
      project: PROJECT,
      priority: "P1",
      tags: ["typescript", "backend", "protocol"],
    });

    createdTaskIds.push(task.id);

    expect(task.id).toBeTruthy();
    expect(task.title).toBe("Implement distributed context protocol");
    expect(task.status).toBe("pending");
    expect(task.priority).toBe("P1");
    expect(task.project).toBe(PROJECT);
  });

  // ── Step 2: 注册 Agents ──────────────────────────────────────────────────────
  test("Step 2: register two agents via Scheduler", () => {
    const scheduler = makeScheduler();

    agentAlpha = scheduler.registerAgent({
      type: "claude-code",
      deviceId: "mac-local-001",
      name: "Alpha (integration test)",
      capabilities: {
        languages: ["typescript", "javascript"],
        domains: ["backend", "protocol"],
        max_context_tokens: 200000,
        supports_tools: true,
        supports_mcp: true,
        concurrent_tasks: 2,
      },
    });

    agentBeta = scheduler.registerAgent({
      type: "codex",
      deviceId: "cloud-002",
      name: "Beta (integration test)",
      capabilities: {
        languages: ["typescript"],
        domains: ["backend"],
        max_context_tokens: 8000,
        supports_tools: false,
        concurrent_tasks: 1,
      },
    });

    createdAgentIds.push(agentAlpha.agent_id, agentBeta.agent_id);

    expect(agentAlpha.agent_id).toBeTruthy();
    expect(agentAlpha.agent_type).toBe("claude-code");
    expect(agentBeta.agent_id).toBeTruthy();
    expect(agentAlpha.agent_id).not.toBe(agentBeta.agent_id);
  });

  // ── Step 3: 调度推荐 ─────────────────────────────────────────────────────────
  test("Step 3: scheduler recommends agents for the task", () => {
    const scheduler = makeScheduler();

    // Write the task to shared storage so scheduler can see it
    const client = makeTasks();
    const loaded = client.getTask(task.id);
    expect(loaded.id).toBe(task.id);

    const recs = scheduler.recommendAgentsForTask(task.id);

    // Should get recommendations (at least our two agents)
    expect(recs.length).toBeGreaterThanOrEqual(2);

    // Alpha should rank higher (better capabilities match)
    const alphaRec = recs.find((r) => r.agent_id === agentAlpha.agent_id);
    const betaRec = recs.find((r) => r.agent_id === agentBeta.agent_id);
    expect(alphaRec).toBeDefined();
    expect(betaRec).toBeDefined();
    expect(alphaRec!.score).toBeGreaterThanOrEqual(betaRec!.score);

    // Scores are in 0–1 range
    for (const rec of recs) {
      expect(rec.score).toBeGreaterThanOrEqual(0);
      expect(rec.score).toBeLessThanOrEqual(1);
    }
  });

  // ── Step 4: 分配任务，开始工作 ────────────────────────────────────────────────
  test("Step 4: assign task to Alpha and start work", () => {
    const client = makeTasks();
    const scheduler = makeScheduler();

    // Assign and start
    task = client.startTask(task.id, agentAlpha.agent_id);
    expect(task.status).toBe("in_progress");
    expect(task.assignee?.agent_id).toBe(agentAlpha.agent_id);

    // Mark agent as busy
    scheduler.updateAgentStatus(agentAlpha.agent_id, "busy", task.id);
    const updatedAgent = scheduler.getAgent(agentAlpha.agent_id);
    expect(updatedAgent?.status).toBe("busy");
    expect(updatedAgent?.current_task_id).toBe(task.id);

    // Add progress notes
    client.addNote(task.id, "Designed the schema for context packets", agentAlpha.agent_id);
    client.addNote(task.id, "Implemented serialization logic", agentAlpha.agent_id);

    const reloaded = client.getTask(task.id);
    expect(reloaded.history?.length).toBeGreaterThanOrEqual(3); // started + 2 notes
  });

  // ── Step 5: 压缩上下文 ───────────────────────────────────────────────────────
  test("Step 5: compress work session into a Context object", async () => {
    const engine = makeContextEngine();

    ctx = await engine.compress({
      rawContent: `
        ## Session Summary — Alpha Agent

        Worked on the distributed context protocol implementation.

        ### What was done
        - Designed the context packet schema (JSON Schema v1.0.0)
        - Implemented TypeScript types for Context, ContextSource, KeyDecision
        - Built serialization/deserialization helpers with validation
        - Added file-based storage with optimistic locking
        - Wrote 34 unit tests, all passing

        ### Key decisions
        - Used JSON Schema for schema definition (not Zod) — portable, language-agnostic
        - Chose file-based storage over SQLite for simplicity at this stage
        - Lock files use PID + deadline for stale lock detection

        ### Files modified
        - src/types.ts — core TypeScript types
        - src/engine.ts — compression engine
        - src/storage.ts — file I/O with locking
        - tests/engine.test.ts — 34 tests

        ### Open questions
        - Should we add a compression ratio threshold before storing?
        - How to handle context expiry in distributed scenarios?

        ### Next steps
        - Beta agent to implement the MCP tool bridge
        - Need to add HTTP endpoint for remote context retrieval
      `,
      type: "task_handoff",
      taskId: task.id,
      agentId: agentAlpha.agent_id,
      agentType: "claude-code",
      project: PROJECT,
      sessionId: "session-alpha-001",
    });

    createdContextIds.push(ctx.id);

    expect(ctx.id).toBeTruthy();
    expect(ctx.type).toBe("task_handoff");
    expect(ctx.task_id).toBe(task.id);
    expect(ctx.source.agent_id).toBe(agentAlpha.agent_id);
    expect(ctx.summary.length).toBeGreaterThan(10);

    // Context should be loadable
    const loaded = engine.load(ctx.id);
    expect(loaded.id).toBe(ctx.id);
  });

  // ── Step 6: Agent 接力 (Handoff to Beta) ─────────────────────────────────────
  test("Step 6: handoff task from Alpha to Beta with context reference", () => {
    const client = makeTasks();
    const scheduler = makeScheduler();

    // Link context to task
    task = client.linkContext(task.id, ctx.id);
    expect(task.context_refs).toContain(ctx.id);

    // Perform handoff
    task = client.handoff(task.id, {
      from_agent_id: agentAlpha.agent_id,
      to_agent_id: agentBeta.agent_id,
      context_id: ctx.id,
      note: "Passing the MCP bridge implementation to Beta",
    });

    expect(task.assignee?.agent_id).toBe(agentBeta.agent_id);
    expect(task.context_refs).toContain(ctx.id);

    // Update agent statuses
    scheduler.updateAgentStatus(agentAlpha.agent_id, "online", null);
    scheduler.updateAgentStatus(agentBeta.agent_id, "busy", task.id);

    const alpha = scheduler.getAgent(agentAlpha.agent_id);
    const beta = scheduler.getAgent(agentBeta.agent_id);
    expect(alpha?.status).toBe("online");
    expect(beta?.status).toBe("busy");
    expect(beta?.current_task_id).toBe(task.id);

    // Verify context is in the context index
    const engine = makeContextEngine();
    const index = engine.list({ taskId: task.id });
    expect(Object.keys(index)).toContain(ctx.id);
  });

  // ── Step 7: 完成任务 ──────────────────────────────────────────────────────────
  test("Step 7: complete the task", () => {
    const client = makeTasks();

    task = client.completeTask(
      task.id,
      {
        summary: "Distributed context protocol implemented. Schema, engine, storage, and 34 tests done.",
        output_refs: ["context-compress/src/types.ts", "context-compress/src/engine.ts"],
        context_id: ctx.id,
      },
      agentBeta.agent_id
    );

    expect(task.status).toBe("completed");
    expect(task.result?.summary).toBeTruthy();
    expect(task.result?.context_id).toBe(ctx.id);

    // Update agent
    const scheduler = makeScheduler();
    scheduler.updateAgentStatus(agentBeta.agent_id, "online", null);
    const beta = scheduler.getAgent(agentBeta.agent_id);
    expect(beta?.status).toBe("online");
  });

  // ── Step 8: 记忆沉淀 ─────────────────────────────────────────────────────────
  test("Step 8: distill lessons into memory-store", async () => {
    const mem = makeMemoryClient();

    // Store the key lesson learned
    memory = await mem.remember({
      type: "lesson_learned",
      content:
        "File-based locking with PID + deadline is sufficient for local multi-agent coordination. " +
        "For distributed scenarios (multiple machines), consider Redis or a dedicated lock service.",
      scope: "project",
      project: PROJECT,
      agent_id: agentAlpha.agent_id,
      source: {
        agent_id: agentAlpha.agent_id,
        task_id: task.id,
        context_id: ctx.id,
        created_by: "agent",
      },
      tags: ["locking", "distributed", "architecture"],
      confidence: 0.9,
    });

    expect(memory.memory_id).toBeTruthy();
    expect(memory.type).toBe("lesson_learned");
    expect(memory.confidence).toBe(0.9);

    // Store an architecture decision
    const decision = await mem.remember({
      type: "decision",
      content: "Use JSON Schema for protocol definitions — language-agnostic and widely supported.",
      scope: "project",
      project: PROJECT,
      tags: ["schema", "architecture"],
      confidence: 0.95,
    });

    expect(decision.memory_id).toBeTruthy();

    // Can recall memories
    const recalled = await mem.recall({ project: PROJECT });
    expect(recalled.length).toBeGreaterThanOrEqual(2);

    // Recall by project + query works
    const taskMemories = await mem.recallForTask("locking distributed", { project: PROJECT });
    expect(taskMemories.length).toBeGreaterThanOrEqual(1);
  });

  // ── Step 9: 数据完整性验证 ────────────────────────────────────────────────────
  test("Step 9: verify cross-module data consistency", () => {
    const client = makeTasks();
    const engine = makeContextEngine();

    // Task has correct final state
    const finalTask = client.getTask(task.id);
    expect(finalTask.status).toBe("completed");
    expect(finalTask.context_refs).toContain(ctx.id);
    expect(finalTask.assignee?.agent_id).toBe(agentBeta.agent_id);
    expect(finalTask.history?.length).toBeGreaterThanOrEqual(4);

    // History shows the full journey
    const statuses = finalTask.history!.map((h) => h.to_status);
    expect(statuses).toContain("in_progress");
    expect(statuses).toContain("completed");

    // Context references the correct task
    const finalCtx = engine.load(ctx.id);
    expect(finalCtx.task_id).toBe(finalTask.id);
    expect(finalCtx.type).toBe("task_handoff");

    // Agents are back online
    const scheduler = makeScheduler();
    const alpha = scheduler.getAgent(agentAlpha.agent_id);
    const beta = scheduler.getAgent(agentBeta.agent_id);
    expect(alpha?.status).toBe("online");
    expect(beta?.status).toBe("online");
  });
});
