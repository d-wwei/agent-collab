import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { MemoryClient } from "../src/client.ts";

let tmpDir: string;
let client: MemoryClient;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "memory-store-test-"));
  client = new MemoryClient(tmpDir);
});

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

describe("MemoryClient.remember", () => {
  it("creates a memory with required fields", async () => {
    const m = await client.remember({
      type: "fact",
      scope: "global",
      content: "The sky is blue",
    });
    expect(m.memory_id).toBeDefined();
    expect(m.schema_version).toBe("1.0.0");
    expect(m.type).toBe("fact");
    expect(m.scope).toBe("global");
    expect(m.content).toBe("The sky is blue");
    expect(m.confidence).toBe(0.8);
    expect(m.access_count).toBe(0);
    expect(m.tags).toEqual([]);
  });

  it("stores and retrieves by ID", async () => {
    const m = await client.remember({
      type: "solution",
      scope: "project",
      content: "Use eslint-config-prettier to fix conflicts",
      project: "my-app",
      tags: ["eslint", "prettier"],
      confidence: 0.95,
    });

    const fetched = await client.get(m.memory_id);
    expect(fetched).not.toBeNull();
    expect(fetched!.content).toBe("Use eslint-config-prettier to fix conflicts");
    expect(fetched!.tags).toEqual(["eslint", "prettier"]);
    expect(fetched!.access_count).toBe(1); // incremented by get()
  });
});

describe("MemoryClient.recall (search)", () => {
  beforeEach(async () => {
    await client.remember({ type: "fact", scope: "global", content: "数据库用的是 PostgreSQL 14", tags: ["database", "infra"], confidence: 0.9 });
    await client.remember({ type: "decision", scope: "project", content: "选择 React 而非 Vue", project: "web-app", tags: ["frontend"], confidence: 0.8 });
    await client.remember({ type: "solution", scope: "global", content: "ESLint 和 Prettier 冲突时安装 eslint-config-prettier", tags: ["eslint", "prettier"], confidence: 0.95 });
    await client.remember({ type: "preference", scope: "agent", content: "代码风格用 2 空格缩进", agent_id: "agent-001", confidence: 0.7 });
  });

  it("keyword search returns relevant results", async () => {
    const results = await client.recall({ query: "数据库" });
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].content).toContain("数据库");
  });

  it("filter by type", async () => {
    const results = await client.recall({ type: "decision" });
    expect(results.every((m) => m.type === "decision")).toBe(true);
  });

  it("filter by scope", async () => {
    const results = await client.recall({ scope: "global" });
    expect(results.every((m) => m.scope === "global")).toBe(true);
  });

  it("filter by project", async () => {
    const results = await client.recall({ scope: "project", project: "web-app" });
    expect(results.length).toBe(1);
    expect(results[0].project).toBe("web-app");
  });

  it("filter by tags (all must match)", async () => {
    const results = await client.recall({ tags: ["eslint", "prettier"] });
    expect(results.length).toBe(1);
    expect(results[0].tags).toContain("eslint");
  });

  it("returns empty when no match", async () => {
    const results = await client.recall({ query: "量子计算不存在的内容xyz" });
    expect(results.length).toBe(0);
  });

  it("limit is respected", async () => {
    const results = await client.recall({ limit: 2 });
    expect(results.length).toBeLessThanOrEqual(2);
  });
});

describe("MemoryClient.update", () => {
  it("updates content and confidence", async () => {
    const m = await client.remember({ type: "fact", scope: "global", content: "v1 content", confidence: 0.5 });
    const updated = await client.update(m.memory_id, { content: "v2 content", confidence: 0.9 });
    expect(updated).not.toBeNull();
    expect(updated!.content).toBe("v2 content");
    expect(updated!.confidence).toBe(0.9);
  });

  it("returns null for unknown ID", async () => {
    const result = await client.update("00000000-0000-0000-0000-000000000000", { content: "x" });
    expect(result).toBeNull();
  });
});

describe("MemoryClient.expire", () => {
  it("marks memory as expired", async () => {
    const m = await client.remember({ type: "fact", scope: "global", content: "temp fact" });
    const ok = await client.expire(m.memory_id);
    expect(ok).toBe(true);

    const fetched = await client.get(m.memory_id);
    expect(fetched!.expires_at).not.toBeNull();
    expect(new Date(fetched!.expires_at!) <= new Date()).toBe(true);
  });

  it("expired memories excluded from search", async () => {
    const m = await client.remember({ type: "fact", scope: "global", content: "will expire soon" });
    await client.expire(m.memory_id);
    const results = await client.recall({ query: "will expire soon" });
    expect(results.find((r) => r.memory_id === m.memory_id)).toBeUndefined();
  });
});

describe("MemoryClient.gc", () => {
  it("dry-run does not delete anything", async () => {
    const m = await client.remember({ type: "fact", scope: "global", content: "low conf", confidence: 0.05 });
    const { removed } = await client.gc(true);
    expect(removed).toContain(m.memory_id);

    // Still exists
    const still = await client.get(m.memory_id);
    expect(still).not.toBeNull();
  });

  it("removes low-confidence memories with low access count", async () => {
    const m = await client.remember({ type: "fact", scope: "global", content: "garbage", confidence: 0.05 });
    const { removed } = await client.gc(false);
    expect(removed).toContain(m.memory_id);

    const deleted = await client.get(m.memory_id);
    expect(deleted).toBeNull();
  });

  it("does not remove healthy memories", async () => {
    const m = await client.remember({ type: "fact", scope: "global", content: "keep me", confidence: 0.9 });
    const { removed } = await client.gc(false);
    expect(removed).not.toContain(m.memory_id);
  });
});

describe("MemoryClient.stats", () => {
  it("returns correct totals", async () => {
    await client.remember({ type: "fact", scope: "global", content: "a" });
    await client.remember({ type: "decision", scope: "project", content: "b", project: "p" });
    const stats = await client.stats();
    expect(stats.total).toBe(2);
    expect(stats.by_type["fact"]).toBe(1);
    expect(stats.by_type["decision"]).toBe(1);
    expect(stats.by_scope["global"]).toBe(1);
    expect(stats.by_scope["project"]).toBe(1);
  });
});

describe("MemoryClient.getReviewCandidates", () => {
  it("returns memories below confidence threshold", async () => {
    await client.remember({ type: "fact", scope: "global", content: "uncertain", confidence: 0.2 });
    await client.remember({ type: "fact", scope: "global", content: "confident", confidence: 0.95 });
    const candidates = await client.getReviewCandidates({ max_confidence: 0.4 });
    expect(candidates.every((m) => m.confidence <= 0.4)).toBe(true);
    expect(candidates.some((m) => m.content === "uncertain")).toBe(true);
    expect(candidates.some((m) => m.content === "confident")).toBe(false);
  });
});

describe("MemoryClient.recallForTask", () => {
  it("aggregates across scopes", async () => {
    await client.remember({ type: "fact", scope: "global", content: "global postgres info", tags: ["db"] });
    await client.remember({ type: "decision", scope: "project", content: "project db choice", project: "proj1", tags: ["db"] });
    await client.remember({ type: "preference", scope: "agent", content: "agent db pref", agent_id: "agent-x", tags: ["db"] });

    const results = await client.recallForTask("db", {
      project: "proj1",
      agent_id: "agent-x",
      limit: 10,
    });
    expect(results.length).toBe(3);
  });
});
