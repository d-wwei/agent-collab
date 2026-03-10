import { describe, it, expect, afterEach } from "bun:test";
import { ContextEngine, formatBriefing } from "../src/engine.js";
import { loadContext } from "../src/storage.js";
import { mkdirSync, rmSync, existsSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";

// Use a temp dir for tests to avoid polluting ~/.agent-collab/
// We monkey-patch the storage path by setting an env var that storage.ts reads.
// Instead, we'll just use the engine and verify the stored context.

const engine = new ContextEngine();

const SAMPLE_TEXT = `
## Session Summary

We decided to use TypeScript instead of Python because the team is more familiar with it.
Chose Bun as the runtime because it is faster than Node.js.

Modified src/auth/handler.ts — implemented login endpoint.
Added tests/auth.test.ts — unit tests for login.

FIXME: token expiry is hardcoded to 1 hour.

Blocked by: waiting for SMTP credentials from DevOps.

## Next Steps
- Implement frontend login page at src/pages/login.tsx
- Integrate with /api/auth/login endpoint
- Write E2E tests
`;

describe("ContextEngine.compress", () => {
  it("creates and persists a context", async () => {
    const ctx = await engine.compress({
      rawContent: SAMPLE_TEXT,
      type: "task_handoff",
      agentId: "test-agent-001",
      project: "test-project",
    });

    expect(ctx.id).toBeTruthy();
    expect(ctx.type).toBe("task_handoff");
    expect(ctx.schema_version).toBe("1.0.0");
    expect(ctx.summary).toBeTruthy();
    expect(ctx.created_at).toBeTruthy();
    expect(ctx.source.agent_id).toBe("test-agent-001");
    expect(ctx.project).toBe("test-project");
  });

  it("extracts key decisions", async () => {
    const ctx = await engine.compress({
      rawContent: SAMPLE_TEXT,
      type: "decision_record",
      agentId: "test-agent-001",
    });

    expect(ctx.key_decisions).toBeDefined();
    expect(ctx.key_decisions!.length).toBeGreaterThan(0);
  });

  it("extracts next steps", async () => {
    const ctx = await engine.compress({
      rawContent: SAMPLE_TEXT,
      type: "task_handoff",
      agentId: "test-agent-001",
    });

    expect(ctx.next_steps).toBeDefined();
    expect(ctx.next_steps!.length).toBeGreaterThan(0);
  });

  it("includes metadata with quality_score", async () => {
    const ctx = await engine.compress({
      rawContent: SAMPLE_TEXT,
      type: "session_summary",
      agentId: "test-agent-001",
    });

    expect(ctx.metadata).toBeDefined();
    expect(ctx.metadata!.quality_score).toBeGreaterThan(0);
    expect(ctx.metadata!.compression_method).toBe("rule-based-extraction-v1");
  });
});

describe("ContextEngine.load", () => {
  it("loads a previously saved context", async () => {
    const ctx = await engine.compress({
      rawContent: "Decided to use Redis because of performance. Next: setup Redis cluster.",
      type: "decision_record",
      agentId: "test-agent-load",
    });

    const loaded = engine.load(ctx.id);
    expect(loaded.id).toBe(ctx.id);
    expect(loaded.type).toBe("decision_record");
  });

  it("throws for non-existent context", () => {
    expect(() => engine.load("00000000-0000-0000-0000-000000000000")).toThrow();
  });
});

describe("ContextEngine.list", () => {
  it("returns an index object", async () => {
    await engine.compress({
      rawContent: "Test context for listing.",
      type: "session_summary",
      agentId: "test-list-agent",
      project: "list-test-project",
    });

    const index = engine.list();
    expect(typeof index).toBe("object");
    expect(Object.keys(index).length).toBeGreaterThan(0);
  });

  it("filters by project", async () => {
    const ctx = await engine.compress({
      rawContent: "Project-specific context.",
      type: "session_summary",
      agentId: "test-list-agent",
      project: "unique-project-xyz-12345",
    });

    const index = engine.list({ project: "unique-project-xyz-12345" });
    expect(index[ctx.id]).toBeDefined();
  });
});

describe("ContextEngine.generateBriefing", () => {
  it("returns a formatted markdown briefing", async () => {
    const ctx = await engine.compress({
      rawContent: SAMPLE_TEXT,
      type: "task_handoff",
      agentId: "test-briefing-agent",
    });

    const briefing = engine.generateBriefing(ctx.id);
    expect(briefing).toContain("## 接力简报");
    expect(briefing).toContain("进展摘要");
  });
});

describe("ContextEngine.merge", () => {
  it("merges two contexts into one", async () => {
    const ctx1 = await engine.compress({
      rawContent: "Decided to use JWT. Next: implement login page. Blocked by: missing env vars.",
      type: "task_handoff",
      agentId: "agent-1",
      taskId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    });

    const ctx2 = await engine.compress({
      rawContent: "Decided to use bcrypt for passwords. Completed login page. Next: write tests.",
      type: "task_handoff",
      agentId: "agent-2",
      taskId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    });

    const merged = await engine.merge([ctx1.id, ctx2.id], "agent-merger");

    expect(merged.id).not.toBe(ctx1.id);
    expect(merged.id).not.toBe(ctx2.id);
    expect(merged.related_context_ids).toContain(ctx1.id);
    expect(merged.related_context_ids).toContain(ctx2.id);
    expect(merged.summary).toContain("合并");
  });

  it("returns single context for single-element array", async () => {
    const ctx = await engine.compress({
      rawContent: "Single context for merge test.",
      type: "session_summary",
      agentId: "test-agent",
    });

    const result = await engine.merge([ctx.id], "test-agent");
    expect(result.id).toBe(ctx.id);
  });

  it("throws for empty array", async () => {
    await expect(engine.merge([], "test-agent")).rejects.toThrow();
  });
});

describe("formatBriefing", () => {
  it("formats a context with all fields", () => {
    const ctx = {
      schema_version: "1.0.0" as const,
      id: "test-id",
      type: "task_handoff" as const,
      task_id: "task-123",
      project: "my-project",
      source: { agent_id: "agent-001", agent_type: "claude-code" },
      summary: "Implemented the login API.",
      key_decisions: [{ decision: "Use JWT", reasoning: "Mobile support" }],
      files_involved: [{ path: "src/auth.ts", role: "已完成", changes: "Added JWT handler" }],
      blockers: [],
      next_steps: ["Implement frontend"],
      metadata: { quality_score: 0.75 },
      created_at: new Date().toISOString(),
    };

    const briefing = formatBriefing(ctx);
    expect(briefing).toContain("## 接力简报");
    expect(briefing).toContain("task-123");
    expect(briefing).toContain("Use JWT");
    expect(briefing).toContain("src/auth.ts");
    expect(briefing).toContain("Implement frontend");
    expect(briefing).toContain("**阻塞项**：无");
    expect(briefing).toContain("75%");
  });
});
