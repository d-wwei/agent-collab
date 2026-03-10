import { test, expect, beforeEach, afterEach } from "bun:test";
import { mkdirSync, rmSync, existsSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { SkillRegistry } from "../src/registry.ts";
import type { Agent } from "../../schema/src/types.js";
import { writeFileSync } from "fs";

// ─── Test fixtures ────────────────────────────────────────────────────────────

let testDir: string;
let skillsDir: string;
let agentsDir: string;
let registry: SkillRegistry;

beforeEach(() => {
  testDir = join(tmpdir(), `skill-registry-test-${Date.now()}`);
  skillsDir = join(testDir, "skills");
  agentsDir = join(testDir, "agents");
  mkdirSync(skillsDir, { recursive: true });
  mkdirSync(agentsDir, { recursive: true });
  registry = new SkillRegistry(skillsDir, agentsDir);
});

afterEach(() => {
  if (existsSync(testDir)) {
    rmSync(testDir, { recursive: true, force: true });
  }
});

// ─── Register ─────────────────────────────────────────────────────────────────

test("register a skill with required fields", async () => {
  const skill = await registry.register({
    name: "git-mcp",
    type: "mcp_server",
    version: "1.0.0",
  });

  expect(skill.skill_id).toBeTruthy();
  expect(skill.name).toBe("git-mcp");
  expect(skill.version).toBe("1.0.0");
  expect(skill.type).toBe("mcp_server");
  expect(skill.schema_version).toBe("1.0.0");
  expect(skill.created_at).toBeTruthy();
  expect(skill.updated_at).toBeTruthy();
});

test("register a skill with all optional fields", async () => {
  const skill = await registry.register({
    name: "code-review",
    type: "prompt_template",
    version: "2.1.0",
    description: "Automated code review assistant",
    compatible_agents: ["claude-code", "codex"],
    tags: ["code", "review"],
    source_path: "/tools/code-review",
    source_repo: "https://github.com/example/code-review",
    author: "eli",
    requirements: {
      requires_mcp: false,
      requires_tools: true,
      min_context_tokens: 8000,
      runtime: "node>=18",
    },
  });

  expect(skill.compatible_agents).toEqual(["claude-code", "codex"]);
  expect(skill.tags).toEqual(["code", "review"]);
  expect(skill.source?.path).toBe("/tools/code-review");
  expect(skill.source?.repo).toBe("https://github.com/example/code-review");
  expect(skill.requirements?.requires_tools).toBe(true);
  expect(skill.requirements?.min_context_tokens).toBe(8000);
  expect(skill.author).toBe("eli");
});

// ─── Get ──────────────────────────────────────────────────────────────────────

test("get an existing skill by id", async () => {
  const created = await registry.register({ name: "test-skill", type: "plugin", version: "1.0.0" });
  const found = registry.get(created.skill_id);
  expect(found.skill_id).toBe(created.skill_id);
  expect(found.name).toBe("test-skill");
});

test("get throws for unknown id", () => {
  expect(() => registry.get("00000000-0000-0000-0000-000000000000")).toThrow();
});

// ─── List ─────────────────────────────────────────────────────────────────────

test("list all skills", async () => {
  await registry.register({ name: "skill-a", type: "mcp_server", version: "1.0.0" });
  await registry.register({ name: "skill-b", type: "plugin", version: "1.0.0" });
  const all = registry.list();
  expect(all.length).toBe(2);
});

test("list filtered by type", async () => {
  await registry.register({ name: "skill-a", type: "mcp_server", version: "1.0.0" });
  await registry.register({ name: "skill-b", type: "plugin", version: "1.0.0" });
  const mcpOnly = registry.list({ type: "mcp_server" });
  expect(mcpOnly.length).toBe(1);
  expect(mcpOnly[0]!.name).toBe("skill-a");
});

test("list filtered by compatible_with", async () => {
  await registry.register({
    name: "claude-skill",
    type: "plugin",
    version: "1.0.0",
    compatible_agents: ["claude-code"],
  });
  await registry.register({
    name: "universal-skill",
    type: "plugin",
    version: "1.0.0",
    compatible_agents: [],
  });

  const claudeSkills = registry.list({ compatible_with: "claude-code" });
  expect(claudeSkills.length).toBe(2); // both: the explicit + the universal

  const codexSkills = registry.list({ compatible_with: "codex" });
  // only universal (empty compatible_agents)
  expect(codexSkills.length).toBe(1);
  expect(codexSkills[0]!.name).toBe("universal-skill");
});

test("list filtered by tags", async () => {
  await registry.register({
    name: "git-skill",
    type: "tool_script",
    version: "1.0.0",
    tags: ["git", "vcs"],
  });
  await registry.register({
    name: "other-skill",
    type: "tool_script",
    version: "1.0.0",
    tags: ["ci"],
  });

  const gitSkills = registry.list({ tags: ["git"] });
  expect(gitSkills.length).toBe(1);
  expect(gitSkills[0]!.name).toBe("git-skill");
});

// ─── Update ───────────────────────────────────────────────────────────────────

test("update skill version", async () => {
  const skill = await registry.register({ name: "my-tool", type: "plugin", version: "1.0.0" });
  await Bun.sleep(2);
  const updated = await registry.update(skill.skill_id, { version: "1.1.0" });
  expect(updated.version).toBe("1.1.0");
  expect(updated.skill_id).toBe(skill.skill_id);
  expect(new Date(updated.updated_at!).getTime()).toBeGreaterThan(
    new Date(skill.updated_at!).getTime()
  );
});

test("update skill description", async () => {
  const skill = await registry.register({ name: "my-tool", type: "plugin", version: "1.0.0" });
  const updated = await registry.update(skill.skill_id, { description: "New description" });
  expect(updated.description).toBe("New description");
});

// ─── Remove ───────────────────────────────────────────────────────────────────

test("remove a skill", async () => {
  const skill = await registry.register({ name: "temp-skill", type: "plugin", version: "1.0.0" });
  await registry.remove(skill.skill_id);
  expect(registry.list().length).toBe(0);
  expect(() => registry.get(skill.skill_id)).toThrow();
});

test("remove throws for unknown id", async () => {
  await expect(registry.remove("00000000-0000-0000-0000-000000000000")).rejects.toThrow();
});

// ─── Version history ──────────────────────────────────────────────────────────

test("version history is recorded on register", async () => {
  const skill = await registry.register({ name: "versioned", type: "plugin", version: "1.0.0" });
  const history = registry.getVersionHistory(skill.skill_id);
  expect(history.length).toBe(1);
  expect(history[0]!.version).toBe("1.0.0");
});

test("version history accumulates on update", async () => {
  const skill = await registry.register({ name: "versioned", type: "plugin", version: "1.0.0" });
  await registry.update(skill.skill_id, { version: "1.1.0" });
  const history = registry.getVersionHistory(skill.skill_id);
  expect(history.length).toBe(2);
  const versions = history.map((h) => h.version);
  expect(versions).toContain("1.0.0");
  expect(versions).toContain("1.1.0");
});

test("check-updates returns outdated skills", async () => {
  const skill = await registry.register({ name: "versioned", type: "plugin", version: "1.0.0" });
  // Register a newer version as a second skill entry (simulating a newer registration)
  await registry.register({ name: "versioned", type: "plugin", version: "2.0.0" });

  const updates = registry.checkUpdates();
  expect(updates.length).toBeGreaterThan(0);
  const forOld = updates.find((u) => u.skill_id === skill.skill_id);
  expect(forOld).toBeTruthy();
  expect(forOld!.current).toBe("1.0.0");
  expect(forOld!.latest).toBe("2.0.0");
});

// ─── Agent matching ───────────────────────────────────────────────────────────

function makeAgent(overrides: Partial<Agent> = {}): Agent {
  return {
    schema_version: "1.0.0",
    agent_id: "test-agent-001",
    agent_type: "claude-code",
    device_id: "test-device",
    status: "online",
    capabilities: {
      supports_mcp: true,
      supports_tools: true,
      max_context_tokens: 200000,
    },
    ...overrides,
  };
}

test("findSkillsForAgent returns matching skills", async () => {
  const { findSkillsForAgent } = await import("../src/matcher.ts");

  const skill = await registry.register({
    name: "mcp-skill",
    type: "mcp_server",
    version: "1.0.0",
    compatible_agents: ["claude-code"],
    requirements: { requires_mcp: true },
  });

  const agent = makeAgent();
  const results = findSkillsForAgent([registry.get(skill.skill_id)], agent);
  expect(results[0]!.matched).toBe(true);
  expect(results[0]!.skill_id).toBe(skill.skill_id);
});

test("findSkillsForAgent fails if agent lacks MCP support", async () => {
  const { findSkillsForAgent } = await import("../src/matcher.ts");

  const skill = await registry.register({
    name: "mcp-only",
    type: "mcp_server",
    version: "1.0.0",
    requirements: { requires_mcp: true },
  });

  const agent = makeAgent({ capabilities: { supports_mcp: false, supports_tools: true } });
  const results = findSkillsForAgent([registry.get(skill.skill_id)], agent);
  expect(results[0]!.matched).toBe(false);
  expect(results[0]!.mismatches.some((m) => m.includes("MCP"))).toBe(true);
});

test("findSkillsForAgent fails if agent_type not in whitelist", async () => {
  const { findSkillsForAgent } = await import("../src/matcher.ts");

  const skill = await registry.register({
    name: "claude-only",
    type: "plugin",
    version: "1.0.0",
    compatible_agents: ["claude-code"],
  });

  const agent = makeAgent({ agent_type: "codex" });
  const results = findSkillsForAgent([registry.get(skill.skill_id)], agent);
  expect(results[0]!.matched).toBe(false);
});

test("agent-agnostic skill matches any agent", async () => {
  const { findSkillsForAgent } = await import("../src/matcher.ts");

  const skill = await registry.register({
    name: "universal",
    type: "prompt_template",
    version: "1.0.0",
    compatible_agents: [],
  });

  const agent = makeAgent({ agent_type: "gemini" });
  const results = findSkillsForAgent([registry.get(skill.skill_id)], agent);
  expect(results[0]!.matched).toBe(true);
});

// ─── Index persistence ────────────────────────────────────────────────────────

test("index is updated after register", async () => {
  await registry.register({ name: "indexed", type: "plugin", version: "1.0.0" });
  // Re-instantiate registry to verify persistence
  const newRegistry = new SkillRegistry(skillsDir, agentsDir);
  const skills = newRegistry.list();
  expect(skills.length).toBe(1);
  expect(skills[0]!.name).toBe("indexed");
});

test("index is cleaned up after remove", async () => {
  const skill = await registry.register({ name: "to-remove", type: "plugin", version: "1.0.0" });
  await registry.remove(skill.skill_id);
  const newRegistry = new SkillRegistry(skillsDir, agentsDir);
  expect(newRegistry.list().length).toBe(0);
});

// ─── Agent loading ────────────────────────────────────────────────────────────

test("listAgents returns agents from agents dir", () => {
  const agent = makeAgent();
  writeFileSync(
    join(agentsDir, `${agent.agent_id}.json`),
    JSON.stringify(agent),
    "utf-8"
  );
  const agents = registry.listAgents();
  expect(agents.length).toBe(1);
  expect(agents[0]!.agent_id).toBe(agent.agent_id);
});
