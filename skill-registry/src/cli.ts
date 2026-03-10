#!/usr/bin/env bun
/**
 * skill-registry CLI
 * Commands: register, list, show, update, remove, match, compatibility, check-updates, versions
 */

import { Command } from "commander";
import { SkillRegistry } from "./registry.js";
import { findSkillsForAgent, findAgentsForSkill } from "./matcher.js";
import type { Skill } from "@agent-collab/schema";

const program = new Command();
const registry = new SkillRegistry();

// ─── Helpers ─────────────────────────────────────────────────────────────────

function printJson(data: unknown): void {
  console.log(JSON.stringify(data, null, 2));
}

function printSkill(skill: Skill): void {
  console.log(`\nSkill: ${skill.name} @ ${skill.version}`);
  console.log(`  ID         : ${skill.skill_id}`);
  console.log(`  Type       : ${skill.type}`);
  if (skill.description) console.log(`  Description: ${skill.description}`);
  console.log(`  Compatible : ${(skill.compatible_agents?.join(", ")) || "(all agents)"}`);
  console.log(`  Tags       : ${(skill.tags?.join(", ")) || "(none)"}`);
  if (skill.requirements) {
    const r = skill.requirements;
    const parts: string[] = [];
    if (r.requires_mcp) parts.push("mcp");
    if (r.requires_tools) parts.push("tools");
    if (r.runtime) parts.push(`runtime:${r.runtime}`);
    if (r.min_context_tokens) parts.push(`min_ctx:${r.min_context_tokens}`);
    if (parts.length) console.log(`  Requirements: ${parts.join(", ")}`);
  }
  if (skill.source?.path) console.log(`  Source path: ${skill.source.path}`);
  if (skill.source?.repo) console.log(`  Source repo: ${skill.source.repo}`);
  if (skill.author) console.log(`  Author     : ${skill.author}`);
  console.log(`  Created    : ${skill.created_at}`);
  console.log(`  Updated    : ${skill.updated_at}`);
}

// ─── register ────────────────────────────────────────────────────────────────

program
  .command("register")
  .description("Register a new skill")
  .requiredOption("--name <name>", "Skill name")
  .requiredOption(
    "--type <type>",
    "Skill type: mcp_server | prompt_template | tool_script | workflow | plugin"
  )
  .requiredOption("--version <version>", "Semantic version (e.g. 1.0.0)")
  .option("--description <desc>", "Skill description")
  .option("--compatible-agents <agents>", "Comma-separated agent types (e.g. claude-code,codex)")
  .option("--source-path <path>", "Local file path to skill")
  .option("--source-repo <repo>", "Git repo URL")
  .option("--tags <tags>", "Comma-separated tags")
  .option("--author <author>", "Author name")
  .option("--requires-mcp", "Requires MCP support")
  .option("--requires-tools", "Requires tool-call support")
  .option("--min-context <tokens>", "Minimum context window tokens")
  .option("--runtime <runtime>", "Required runtime (e.g. node>=18)")
  .option("--json", "Output as JSON")
  .action(async (opts) => {
    try {
      const skill = await registry.register({
        name: opts.name,
        type: opts.type,
        version: opts.version,
        description: opts.description,
        compatible_agents: opts.compatibleAgents
          ? opts.compatibleAgents.split(",").map((s: string) => s.trim())
          : [],
        tags: opts.tags ? opts.tags.split(",").map((s: string) => s.trim()) : [],
        source_path: opts.sourcePath,
        source_repo: opts.sourceRepo,
        author: opts.author,
        requirements: {
          requires_mcp: opts.requiresMcp ?? false,
          requires_tools: opts.requiresTools ?? false,
          min_context_tokens: opts.minContext ? Number(opts.minContext) : undefined,
          runtime: opts.runtime,
        },
      });
      if (opts.json) {
        printJson(skill);
      } else {
        console.log(`✓ Registered skill: ${skill.name} (${skill.skill_id})`);
        printSkill(skill);
      }
    } catch (e) {
      console.error("Error:", (e as Error).message);
      process.exit(1);
    }
  });

// ─── list ─────────────────────────────────────────────────────────────────────

program
  .command("list")
  .description("List registered skills")
  .option("--type <type>", "Filter by type")
  .option("--tags <tags>", "Filter by comma-separated tags")
  .option("--compatible-with <agent_type>", "Filter by compatible agent type")
  .option("--json", "Output as JSON")
  .action((opts) => {
    try {
      const skills = registry.list({
        type: opts.type,
        tags: opts.tags ? opts.tags.split(",").map((s: string) => s.trim()) : undefined,
        compatible_with: opts.compatibleWith,
      });
      if (opts.json) {
        printJson(skills);
        return;
      }
      if (skills.length === 0) {
        console.log("No skills found.");
        return;
      }
      console.log(`\nFound ${skills.length} skill(s):\n`);
      for (const s of skills) {
        const compat = s.compatible_agents?.length
          ? s.compatible_agents.join(", ")
          : "all agents";
        console.log(
          `  ${s.name.padEnd(24)} ${s.version.padEnd(10)} ${s.type.padEnd(18)} [${compat}]`
        );
        console.log(`  ${"".padEnd(24)} ${s.skill_id}`);
      }
    } catch (e) {
      console.error("Error:", (e as Error).message);
      process.exit(1);
    }
  });

// ─── show ─────────────────────────────────────────────────────────────────────

program
  .command("show <skill_id>")
  .description("Show skill details")
  .option("--json", "Output as JSON")
  .action((skillId, opts) => {
    try {
      const skill = registry.get(skillId);
      if (opts.json) {
        printJson(skill);
      } else {
        printSkill(skill);
      }
    } catch (e) {
      console.error("Error:", (e as Error).message);
      process.exit(1);
    }
  });

// ─── update ───────────────────────────────────────────────────────────────────

program
  .command("update <skill_id>")
  .description("Update skill metadata")
  .option("--version <version>", "New version")
  .option("--description <desc>", "New description")
  .option("--compatible-agents <agents>", "Comma-separated agent types")
  .option("--tags <tags>", "Comma-separated tags")
  .option("--source-path <path>", "New source path")
  .option("--source-repo <repo>", "New source repo URL")
  .option("--author <author>", "Author name")
  .option("--json", "Output as JSON")
  .action(async (skillId, opts) => {
    try {
      const updates: Partial<Skill> = {};
      if (opts.version) updates.version = opts.version;
      if (opts.description) updates.description = opts.description;
      if (opts.compatibleAgents)
        updates.compatible_agents = opts.compatibleAgents.split(",").map((s: string) => s.trim());
      if (opts.tags)
        updates.tags = opts.tags.split(",").map((s: string) => s.trim());
      if (opts.sourcePath || opts.sourceRepo) {
        updates.source = { path: opts.sourcePath, repo: opts.sourceRepo };
      }
      if (opts.author) updates.author = opts.author;

      const updated = await registry.update(skillId, updates);
      if (opts.json) {
        printJson(updated);
      } else {
        console.log(`✓ Updated skill: ${updated.name} (${updated.skill_id})`);
        printSkill(updated);
      }
    } catch (e) {
      console.error("Error:", (e as Error).message);
      process.exit(1);
    }
  });

// ─── remove ───────────────────────────────────────────────────────────────────

program
  .command("remove <skill_id>")
  .description("Remove a skill from the registry")
  .action(async (skillId) => {
    try {
      const skill = registry.get(skillId);
      await registry.remove(skillId);
      console.log(`✓ Removed skill: ${skill.name} (${skillId})`);
    } catch (e) {
      console.error("Error:", (e as Error).message);
      process.exit(1);
    }
  });

// ─── match ────────────────────────────────────────────────────────────────────

program
  .command("match <agent_id>")
  .description("Show skills compatible with the given agent")
  .option("--all", "Show all skills including incompatible ones")
  .option("--json", "Output as JSON")
  .action((agentId, opts) => {
    try {
      const agent = registry.getAgent(agentId);
      const skills = registry.list();
      const results = findSkillsForAgent(skills, agent);

      if (opts.json) {
        printJson(opts.all ? results : results.filter((r) => r.matched));
        return;
      }

      const toShow = opts.all ? results : results.filter((r) => r.matched);
      console.log(
        `\nSkills for agent: ${agent.name ?? agent.agent_id} (${agent.agent_type})\n`
      );
      if (toShow.length === 0) {
        console.log("No matching skills found.");
        return;
      }
      for (const r of toShow) {
        const status = r.matched ? "✓" : "✗";
        console.log(`  ${status} ${r.skill_name.padEnd(24)} v${r.version}  score=${r.score}`);
        if (r.mismatches.length) {
          for (const m of r.mismatches) console.log(`      ✗ ${m}`);
        }
        if (r.reasons.length && !r.matched) {
          for (const reason of r.reasons) console.log(`      ✓ ${reason}`);
        }
      }
    } catch (e) {
      console.error("Error:", (e as Error).message);
      process.exit(1);
    }
  });

// ─── compatibility ────────────────────────────────────────────────────────────

program
  .command("compatibility <skill_id>")
  .description("Show which agents are compatible with a skill")
  .option("--json", "Output as JSON")
  .action((skillId, opts) => {
    try {
      const skill = registry.get(skillId);
      const agents = registry.listAgents();

      if (agents.length === 0) {
        console.log("No agents registered in ~/.agent-collab/agents/");
        return;
      }

      const results = findAgentsForSkill(skill, agents);
      if (opts.json) {
        printJson(results);
        return;
      }

      console.log(`\nCompatibility for skill: ${skill.name} @ ${skill.version}\n`);
      for (const r of results) {
        const status = r.matched ? "✓" : "✗";
        const label = r.agent_name ? `${r.agent_name} (${r.agent_type})` : r.agent_type;
        console.log(`  ${status} ${label}`);
        if (r.mismatches.length) {
          for (const m of r.mismatches) console.log(`      ✗ ${m}`);
        }
      }
    } catch (e) {
      console.error("Error:", (e as Error).message);
      process.exit(1);
    }
  });

// ─── check-updates ────────────────────────────────────────────────────────────

program
  .command("check-updates")
  .description("Check if any registered skills have newer versions available")
  .option("--json", "Output as JSON")
  .action((opts) => {
    try {
      const updates = registry.checkUpdates();
      if (opts.json) {
        printJson(updates);
        return;
      }
      if (updates.length === 0) {
        console.log("All skills are up to date.");
        return;
      }
      console.log(`\n${updates.length} skill(s) with newer versions available:\n`);
      for (const u of updates) {
        console.log(`  ${u.name}: ${u.current} → ${u.latest}  (id: ${u.skill_id})`);
      }
    } catch (e) {
      console.error("Error:", (e as Error).message);
      process.exit(1);
    }
  });

// ─── versions ─────────────────────────────────────────────────────────────────

program
  .command("versions <skill_id>")
  .description("Show version history for a skill")
  .option("--json", "Output as JSON")
  .action((skillId, opts) => {
    try {
      const history = registry.getVersionHistory(skillId);
      if (opts.json) {
        printJson(history);
        return;
      }
      if (history.length === 0) {
        console.log("No version history found.");
        return;
      }
      const skill = registry.get(skillId);
      console.log(`\nVersion history for: ${skill.name}\n`);
      for (const v of history) {
        console.log(`  ${v.version.padEnd(12)} registered: ${v.registered_at}  id: ${v.skill_id}`);
      }
    } catch (e) {
      console.error("Error:", (e as Error).message);
      process.exit(1);
    }
  });

// ─── run ──────────────────────────────────────────────────────────────────────

program.name("skill").description("Skill Registry CLI").version("1.0.0", "-V, --release-version");
program.parse(process.argv);
