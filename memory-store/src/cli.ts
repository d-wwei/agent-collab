#!/usr/bin/env bun
import { Command } from "commander";
import { homedir } from "os";
import { join } from "path";
import { MemoryClient } from "./client.ts";
import type { MemoryType, MemoryScope } from "./types.ts";

const program = new Command();

function getClient(opts: { storage?: string }): MemoryClient {
  const path = opts.storage ?? join(homedir(), ".agent-collab", "memories");
  return new MemoryClient(path);
}

program
  .name("memory")
  .description("Distributed AI Agent memory store CLI")
  .version("1.0.0")
  .option("--storage <path>", "Override storage directory");

// memory add
program
  .command("add")
  .description("Add a new memory")
  .requiredOption("--type <type>", "Memory type: fact|decision|preference|pattern|solution|lesson_learned")
  .requiredOption("--scope <scope>", "Scope: global|project|agent")
  .requiredOption("--content <content>", "Memory content")
  .option("--project <project>", "Project name (required for scope=project)")
  .option("--agent-id <agentId>", "Agent ID (required for scope=agent)")
  .option("--tags <tags>", "Comma-separated tags")
  .option("--confidence <confidence>", "Confidence 0-1 (default: 0.8)")
  .action(async (opts, cmd) => {
    const globalOpts = cmd.parent?.opts() ?? {};
    const client = getClient(globalOpts);
    const memory = await client.remember({
      type: opts.type as MemoryType,
      scope: opts.scope as MemoryScope,
      content: opts.content,
      project: opts.project ?? null,
      agent_id: opts.agentId ?? null,
      tags: opts.tags ? opts.tags.split(",").map((t: string) => t.trim()) : [],
      confidence: opts.confidence ? parseFloat(opts.confidence) : 0.8,
      source: { created_by: "human" },
    });
    console.log(`✓ Memory added: ${memory.memory_id}`);
    console.log(`  type: ${memory.type} | scope: ${memory.scope} | confidence: ${memory.confidence}`);
  });

// memory search
program
  .command("search [query]")
  .description("Search memories")
  .option("--type <type>", "Filter by type")
  .option("--scope <scope>", "Filter by scope")
  .option("--project <project>", "Filter by project")
  .option("--tags <tags>", "Filter by tags (comma-separated, all must match)")
  .option("--limit <n>", "Max results (default: 10)")
  .option("--min-confidence <n>", "Minimum confidence")
  .action(async (query, opts, cmd) => {
    const globalOpts = cmd.parent?.opts() ?? {};
    const client = getClient(globalOpts);
    const results = await client.recall({
      query,
      type: opts.type as MemoryType | undefined,
      scope: opts.scope as MemoryScope | undefined,
      project: opts.project,
      tags: opts.tags ? opts.tags.split(",").map((t: string) => t.trim()) : undefined,
      limit: opts.limit ? parseInt(opts.limit) : 10,
      min_confidence: opts.minConfidence ? parseFloat(opts.minConfidence) : undefined,
    });

    if (results.length === 0) {
      console.log("No memories found.");
      return;
    }
    console.log(`Found ${results.length} memory(ies):\n`);
    for (const m of results) {
      console.log(`[${m.memory_id.slice(0, 8)}] [${m.type}] [${m.scope}] conf:${m.confidence.toFixed(2)}`);
      if (m.project) console.log(`  project: ${m.project}`);
      if (m.tags.length) console.log(`  tags: ${m.tags.join(", ")}`);
      console.log(`  ${m.content}`);
      console.log();
    }
  });

// memory show
program
  .command("show <memory_id>")
  .description("Show memory details")
  .action(async (memory_id, opts, cmd) => {
    const globalOpts = cmd.parent?.opts() ?? {};
    const client = getClient(globalOpts);
    const memory = await client.get(memory_id);
    if (!memory) {
      console.error(`Memory not found: ${memory_id}`);
      process.exit(1);
    }
    console.log(JSON.stringify(memory, null, 2));
  });

// memory update
program
  .command("update <memory_id>")
  .description("Update a memory")
  .option("--content <content>", "New content")
  .option("--confidence <confidence>", "New confidence 0-1")
  .option("--tags <tags>", "New tags (comma-separated)")
  .option("--type <type>", "New type")
  .action(async (memory_id, opts, cmd) => {
    const globalOpts = cmd.parent?.opts() ?? {};
    const client = getClient(globalOpts);
    const updated = await client.update(memory_id, {
      content: opts.content,
      confidence: opts.confidence ? parseFloat(opts.confidence) : undefined,
      tags: opts.tags ? opts.tags.split(",").map((t: string) => t.trim()) : undefined,
      type: opts.type as MemoryType | undefined,
    });
    if (!updated) {
      console.error(`Memory not found: ${memory_id}`);
      process.exit(1);
    }
    console.log(`✓ Memory updated: ${updated.memory_id}`);
  });

// memory expire
program
  .command("expire <memory_id>")
  .description("Mark a memory as expired")
  .action(async (memory_id, opts, cmd) => {
    const globalOpts = cmd.parent?.opts() ?? {};
    const client = getClient(globalOpts);
    const ok = await client.expire(memory_id);
    if (!ok) {
      console.error(`Memory not found: ${memory_id}`);
      process.exit(1);
    }
    console.log(`✓ Memory marked as expired: ${memory_id}`);
  });

// memory delete
program
  .command("delete <memory_id>")
  .description("Permanently delete a memory")
  .action(async (memory_id, opts, cmd) => {
    const globalOpts = cmd.parent?.opts() ?? {};
    const client = getClient(globalOpts);
    const ok = await client.delete(memory_id);
    if (!ok) {
      console.error(`Memory not found: ${memory_id}`);
      process.exit(1);
    }
    console.log(`✓ Memory deleted: ${memory_id}`);
  });

// memory review
program
  .command("review")
  .description("List low-confidence memories for human review")
  .option("--max-confidence <n>", "Max confidence threshold (default: 0.4)")
  .action(async (opts, cmd) => {
    const globalOpts = cmd.parent?.opts() ?? {};
    const client = getClient(globalOpts);
    const candidates = await client.getReviewCandidates({
      max_confidence: opts.maxConfidence ? parseFloat(opts.maxConfidence) : 0.4,
    });

    if (candidates.length === 0) {
      console.log("No memories need review.");
      return;
    }
    console.log(`${candidates.length} memory(ies) need review:\n`);
    for (const m of candidates) {
      console.log(`[${m.memory_id.slice(0, 8)}] conf:${m.confidence.toFixed(2)} access:${m.access_count}`);
      console.log(`  [${m.type}] ${m.content}`);
      console.log(`  Commands: memory update ${m.memory_id} --confidence 0.9`);
      console.log(`            memory expire ${m.memory_id}`);
      console.log();
    }
  });

// memory gc
program
  .command("gc")
  .description("Garbage collect expired and low-value memories")
  .option("--dry-run", "Show what would be removed without deleting")
  .action(async (opts, cmd) => {
    const globalOpts = cmd.parent?.opts() ?? {};
    const client = getClient(globalOpts);
    const { removed, reason } = await client.gc(opts.dryRun ?? false);

    if (removed.length === 0) {
      console.log("Nothing to clean up.");
      return;
    }
    const prefix = opts.dryRun ? "[DRY RUN] Would remove" : "Removed";
    console.log(`${prefix} ${removed.length} memory(ies):`);
    for (const id of removed) {
      console.log(`  ${id.slice(0, 8)} (${reason[id]})`);
    }
  });

// memory stats
program
  .command("stats")
  .description("Show memory statistics")
  .action(async (opts, cmd) => {
    const globalOpts = cmd.parent?.opts() ?? {};
    const client = getClient(globalOpts);
    const stats = await client.stats();

    console.log(`Memory Statistics`);
    console.log(`─────────────────`);
    console.log(`Total:           ${stats.total}`);
    console.log(`Expired:         ${stats.expired}`);
    console.log(`Avg Confidence:  ${stats.avg_confidence.toFixed(3)}`);
    console.log();
    console.log(`By Type:`);
    for (const [k, v] of Object.entries(stats.by_type)) {
      console.log(`  ${k.padEnd(16)} ${v}`);
    }
    console.log();
    console.log(`By Scope:`);
    for (const [k, v] of Object.entries(stats.by_scope)) {
      console.log(`  ${k.padEnd(16)} ${v}`);
    }
  });

program.parseAsync(process.argv).catch((err) => {
  console.error(err.message);
  process.exit(1);
});
