#!/usr/bin/env bun
/**
 * task-tracker CLI
 * Commands: create | list | show | update | delete | link | handoff | board
 */

import { Command } from "commander";
import { TaskClient } from "./client.js";
import { StorageError, TaskNotFoundError } from "./storage.js";
import { VALID_STATUSES, VALID_PRIORITIES, type Task } from "./types.js";

const STORAGE_PATH = process.env.TASK_TRACKER_STORAGE ?? "~/.agent-collab/tasks";

function client(): TaskClient {
  return new TaskClient(STORAGE_PATH);
}

function shortId(id: string): string {
  return id.slice(0, 8);
}

// ANSI colours
const c = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
};

function statusColor(status: string): string {
  const map: Record<string, string> = {
    pending: c.yellow,
    in_progress: c.blue,
    completed: c.green,
    blocked: c.red,
    cancelled: c.dim,
    paused: c.magenta,
  };
  return map[status] ?? c.reset;
}

function colored(text: string, color: string): string {
  return `${color}${text}${c.reset}`;
}

function err(msg: string): never {
  console.error(colored(`Error: ${msg}`, c.red));
  process.exit(1);
}

/** Resolve task by full ID or unique prefix */
function resolveTask(tc: TaskClient, idOrPrefix: string): Task {
  try {
    return tc.getTask(idOrPrefix);
  } catch (e) {
    if (!(e instanceof TaskNotFoundError)) throw e;
  }
  const all = tc.listTasks();
  const matches = all.filter((t) => t.id.startsWith(idOrPrefix));
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) {
    console.error(colored(`Ambiguous prefix '${idOrPrefix}':`, c.yellow));
    matches.forEach((m) => console.error(`  ${m.id}  ${m.title}`));
    process.exit(1);
  }
  err(`Task not found: ${idOrPrefix}`);
}

// ── Program ───────────────────────────────────────────────────────────────────

const program = new Command("task")
  .description("Task tracker for AI Agent collaboration")
  .version("1.0.0");

// ── create ────────────────────────────────────────────────────────────────────

program
  .command("create")
  .description("Create a new task")
  .requiredOption("-t, --title <title>", "Task title")
  .option("-p, --project <project>", "Project name")
  .option("--priority <priority>", "Priority: P0-P3", "P2")
  .option("-d, --desc <description>", "Task description")
  .option("--tags <tags>", "Comma-separated tags")
  .option("--parent <id>", "Parent task ID")
  .option("--assignee <agentId>", "Assignee agent ID")
  .option("--due <date>", "Due date (ISO format)")
  .action((opts) => {
    if (!VALID_PRIORITIES.includes(opts.priority)) {
      err(`Invalid priority '${opts.priority}'. Use: ${VALID_PRIORITIES.join(", ")}`);
    }
    try {
      const task = client().createTask({
        title: opts.title,
        project: opts.project,
        priority: opts.priority,
        description: opts.desc,
        tags: opts.tags ? opts.tags.split(",").map((t: string) => t.trim()) : [],
        parent_id: opts.parent,
        assignee: opts.assignee ? { agent_id: opts.assignee } : undefined,
        due_date: opts.due,
      });
      console.log(
        colored("Created", c.green) +
          ` task ${colored(shortId(task.id), c.bold)} — ${task.title}`
      );
      console.log(`  ID: ${task.id}`);
    } catch (e) {
      err(String(e instanceof Error ? e.message : e));
    }
  });

// ── list ──────────────────────────────────────────────────────────────────────

program
  .command("list")
  .description("List tasks with optional filters")
  .option("-p, --project <project>", "Filter by project")
  .option("-s, --status <status>", "Filter by status")
  .option("--priority <priority>", "Filter by priority")
  .option("--tag <tag>", "Filter by tag")
  .action((opts) => {
    const tasks = client().listTasks({
      project: opts.project,
      status: opts.status,
      priority: opts.priority,
      tag: opts.tag,
    });

    if (!tasks.length) {
      console.log(colored("No tasks found.", c.dim));
      return;
    }

    // Header
    const hId = "ID".padEnd(10);
    const hPri = "Pri".padEnd(4);
    const hStatus = "Status".padEnd(13);
    const hProj = "Project".padEnd(15);
    const hTitle = "Title";
    console.log(
      colored(`${hId} ${hPri} ${hStatus} ${hProj} ${hTitle}`, c.bold)
    );
    console.log("─".repeat(70));

    for (const t of tasks) {
      const id = shortId(t.id).padEnd(10);
      const pri = t.priority.padEnd(4);
      const sc = statusColor(t.status);
      const status = colored(t.status.padEnd(13), sc);
      const proj = (t.project ?? "").padEnd(15).slice(0, 15);
      const title = t.title.slice(0, 40);
      console.log(`${id} ${pri} ${status} ${proj} ${title}`);
    }
  });

// ── show ──────────────────────────────────────────────────────────────────────

program
  .command("show <taskId>")
  .description("Show task details")
  .action((taskId) => {
    const task = resolveTask(client(), taskId);

    console.log(colored("─".repeat(60), c.cyan));
    console.log(colored(task.title, c.bold));
    console.log(colored("─".repeat(60), c.cyan));
    console.log(`ID:       ${task.id}`);
    console.log(
      `Status:   ${colored(task.status, statusColor(task.status))}`
    );
    console.log(`Priority: ${task.priority}`);
    if (task.project) console.log(`Project:  ${task.project}`);
    if (task.description) console.log(`Desc:     ${task.description}`);
    if (task.tags?.length) console.log(`Tags:     ${task.tags.join(", ")}`);
    if (task.assignee) console.log(`Assignee: ${task.assignee.agent_id}`);
    if (task.parent_id) console.log(`Parent:   ${shortId(task.parent_id)}`);
    if (task.subtask_ids?.length)
      console.log(`Subtasks: ${task.subtask_ids.map(shortId).join(", ")}`);
    if (task.dependencies?.length)
      console.log(`Depends:  ${task.dependencies.map(shortId).join(", ")}`);
    if (task.context_refs?.length)
      console.log(`Contexts: ${task.context_refs.map(shortId).join(", ")}`);
    if (task.due_date) console.log(`Due:      ${task.due_date}`);
    if (task.result?.summary) console.log(`Result:   ${task.result.summary}`);
    console.log(`Created:  ${task.created_at}`);
    console.log(`Updated:  ${task.updated_at}`);

    if (task.history?.length) {
      console.log(colored("\nHistory:", c.bold));
      for (const h of task.history) {
        let line = `  ${h.timestamp}  ${h.from_status} → ${h.to_status}`;
        if (h.note) line += `  (${h.note})`;
        console.log(line);
      }
    }
    console.log(colored("─".repeat(60), c.cyan));
  });

// ── update ────────────────────────────────────────────────────────────────────

program
  .command("update <taskId>")
  .description("Update a task's fields and/or status")
  .option("-t, --title <title>")
  .option("-s, --status <status>")
  .option("--priority <priority>")
  .option("-p, --project <project>")
  .option("-d, --desc <description>")
  .option("--tags <tags>")
  .option("--assignee <agentId>")
  .option("-n, --note <note>")
  .option("--due <date>")
  .action((taskId, opts) => {
    const tc = client();
    const task = resolveTask(tc, taskId);

    try {
      const tagList = opts.tags
        ? opts.tags.split(",").map((t: string) => t.trim())
        : undefined;

      tc.updateTask(task.id, {
        title: opts.title,
        description: opts.desc,
        priority: opts.priority,
        project: opts.project,
        tags: tagList,
        due_date: opts.due,
      });

      if (opts.assignee) {
        const t2 = tc.getTask(task.id);
        t2.assignee = { agent_id: opts.assignee };
        // @ts-ignore: direct store access for assignee-only update
        (tc as any).store.save(t2);
      }

      if (opts.status) {
        if (!VALID_STATUSES.includes(opts.status)) {
          err(`Invalid status '${opts.status}'. Use: ${VALID_STATUSES.join(", ")}`);
        }
        tc.changeStatus(task.id, opts.status, { note: opts.note });
      } else if (opts.note) {
        tc.addNote(task.id, opts.note);
      }

      console.log(
        colored("Updated", c.green) + ` task ${colored(shortId(task.id), c.bold)}`
      );
    } catch (e) {
      err(String(e instanceof Error ? e.message : e));
    }
  });

// ── delete ────────────────────────────────────────────────────────────────────

program
  .command("delete <taskId>")
  .description("Delete a task")
  .action((taskId) => {
    const tc = client();
    const task = resolveTask(tc, taskId);
    try {
      tc.deleteTask(task.id);
      console.log(
        colored("Deleted", c.red) + ` task ${colored(shortId(task.id), c.bold)}`
      );
    } catch (e) {
      err(String(e instanceof Error ? e.message : e));
    }
  });

// ── link ──────────────────────────────────────────────────────────────────────

program
  .command("link <taskId>")
  .description("Link a task to dependencies, contexts, or a parent")
  .option("--depends-on <id>", "Dependency task ID")
  .option("--context <id>", "Context ID to link")
  .option("--parent <id>", "Parent task ID")
  .action((taskId, opts) => {
    const tc = client();
    const task = resolveTask(tc, taskId);

    try {
      if (opts.dependsOn) {
        const dep = resolveTask(tc, opts.dependsOn);
        tc.linkDependency(task.id, dep.id);
        console.log(
          colored("Linked", c.green) +
            ` dependency ${shortId(dep.id)} → ${shortId(task.id)}`
        );
      }
      if (opts.context) {
        tc.linkContext(task.id, opts.context);
        console.log(
          colored("Linked", c.green) +
            ` context ${shortId(opts.context)} to ${shortId(task.id)}`
        );
      }
      if (opts.parent) {
        const par = resolveTask(tc, opts.parent);
        tc.linkParent(task.id, par.id);
        console.log(
          colored("Linked", c.green) +
            ` parent ${shortId(par.id)} ← ${shortId(task.id)}`
        );
      }
    } catch (e) {
      err(String(e instanceof Error ? e.message : e));
    }
  });

// ── handoff ───────────────────────────────────────────────────────────────────

program
  .command("handoff <taskId>")
  .description("Hand off a task from one agent to another")
  .requiredOption("--from <agentId>", "Source agent ID")
  .requiredOption("--to <agentId>", "Target agent ID")
  .option("--context <id>", "Context ID")
  .option("-n, --note <note>", "Handoff note")
  .action((taskId, opts) => {
    const tc = client();
    const task = resolveTask(tc, taskId);
    try {
      tc.handoff(task.id, {
        from_agent_id: opts.from,
        to_agent_id: opts.to,
        context_id: opts.context,
        note: opts.note,
      });
      console.log(
        colored("Handoff", c.green) +
          ` task ${colored(shortId(task.id), c.bold)}` +
          ` from ${shortId(opts.from)} → ${shortId(opts.to)}`
      );
    } catch (e) {
      err(String(e instanceof Error ? e.message : e));
    }
  });

// ── board ─────────────────────────────────────────────────────────────────────

program
  .command("board")
  .description("Show kanban-style board view")
  .option("-p, --project <project>", "Filter by project")
  .action((opts) => {
    const tasks = client().listTasks({ project: opts.project });
    if (!tasks.length) {
      console.log(colored("No tasks found.", c.dim));
      return;
    }

    const order = [
      "pending",
      "in_progress",
      "blocked",
      "paused",
      "completed",
      "cancelled",
    ];
    const groups: Record<string, Task[]> = {};
    for (const s of order) groups[s] = [];
    for (const t of tasks) {
      if (t.status in groups) groups[t.status].push(t);
    }

    const title = opts.project ? `Board: ${opts.project}` : "Board: all tasks";
    console.log(colored(`\n${title}`, c.bold));

    for (const status of order) {
      const items = groups[status];
      if (!items.length) continue;
      const sc = statusColor(status);
      console.log(colored(`\n── ${status} (${items.length}) ──`, sc));
      for (const t of items) {
        const pri =
          t.priority === "P0" || t.priority === "P1"
            ? colored(t.priority + " ", c.red)
            : "   ";
        console.log(`  ${pri}${colored(shortId(t.id), c.bold)} ${t.title}`);
      }
    }
    console.log();
  });

program.parse(process.argv);
