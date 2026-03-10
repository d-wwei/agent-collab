#!/usr/bin/env bun
/**
 * agent-collab — unified CLI entry point
 *
 * Usage:
 *   agent-collab task <cmd> [args...]
 *   agent-collab memory <cmd> [args...]
 *   agent-collab skill <cmd> [args...]
 *   agent-collab context <cmd> [args...]
 *   agent-collab scheduler <cmd> [args...]
 *
 * Each sub-command delegates to the corresponding module's CLI.
 * Run `agent-collab <module> --help` to see available commands.
 */

import { resolve } from "path";
import { fileURLToPath } from "url";
import { spawnSync } from "child_process";

const ROOT = resolve(fileURLToPath(import.meta.url), "../..");

const SUB_CLI: Record<string, string> = {
  task:      resolve(ROOT, "task-tracker/src/cli.ts"),
  memory:    resolve(ROOT, "memory-store/src/cli.ts"),
  skill:     resolve(ROOT, "skill-registry/src/cli.ts"),
  context:   resolve(ROOT, "context-compress/src/cli.ts"),
  scheduler: resolve(ROOT, "scheduler/src/cli.ts"),
};

const DESCRIPTIONS: Record<string, string> = {
  task:      "Task lifecycle management (create, list, assign, complete, handoff…)",
  memory:    "Long-term memory store (remember, recall, forget, search…)",
  skill:     "Skill/MCP registry (register, list, match, compatibility…)",
  context:   "Context compression (compress, load, list, merge, briefing…)",
  scheduler: "Agent scheduler (plan, recommend, register-agent, preflight…)",
};

const VERSION = "1.0.0";

function printHelp(): void {
  console.log(`
agent-collab v${VERSION}
Distributed AI Agent collaboration system

Usage:
  agent-collab <module> [command] [options]
  agent-collab <module> --help

Modules:`);
  for (const [name, desc] of Object.entries(DESCRIPTIONS)) {
    console.log(`  ${name.padEnd(12)} ${desc}`);
  }
  console.log(`
Options:
  --version, -v   Show version
  --help,    -h   Show this help

Examples:
  agent-collab task create --title "Implement login" --priority P1
  agent-collab memory remember --type fact --content "Redis lock preferred for distributed"
  agent-collab skill list
  agent-collab context compress --file session.txt --type task_handoff --agent-id claude-001
  agent-collab scheduler plan
`);
}

function run(): void {
  const args = process.argv.slice(2);

  if (args.length === 0 || args[0] === "--help" || args[0] === "-h") {
    printHelp();
    process.exit(0);
  }

  if (args[0] === "--version" || args[0] === "-v") {
    console.log(`agent-collab/${VERSION}`);
    process.exit(0);
  }

  const [module, ...rest] = args;

  if (!SUB_CLI[module]) {
    console.error(`Unknown module: "${module}"`);
    console.error(`Valid modules: ${Object.keys(SUB_CLI).join(", ")}`);
    console.error(`Run "agent-collab --help" for usage.`);
    process.exit(1);
  }

  // Delegate to the module's CLI via bun
  const result = spawnSync("bun", [SUB_CLI[module], ...rest], {
    stdio: "inherit",
    env: process.env,
  });

  process.exit(result.status ?? 0);
}

run();
