/**
 * TypeScript types aligned with task.schema.json v1.0.0
 * Schema types imported from @agent-collab/schema; module-specific types defined here.
 */

// Re-export schema types for backwards compatibility within this module
export type {
  Task,
  TaskStatus,
  TaskPriority,
  TaskAssignee as Assignee,
  TaskCreator as Creator,
  TaskHistoryEntry as HistoryEntry,
  TaskResult,
  TaskEffort,
} from "@agent-collab/schema";

export const SCHEMA_VERSION = "1.0.0";

import type { TaskStatus, TaskPriority } from "@agent-collab/schema";

export const VALID_STATUSES: TaskStatus[] = [
  "pending",
  "in_progress",
  "completed",
  "blocked",
  "cancelled",
  "paused",
];

export const VALID_PRIORITIES: TaskPriority[] = ["P0", "P1", "P2", "P3"];

/** Allowed status transitions: from → allowed targets */
export const STATUS_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  pending: ["in_progress", "blocked", "cancelled"],
  in_progress: ["completed", "blocked", "paused", "cancelled"],
  blocked: ["pending", "in_progress", "cancelled"],
  paused: ["in_progress", "cancelled"],
  completed: [],
  cancelled: [],
};

/** Lightweight index entry stored in _index.json */
export interface IndexEntry {
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  project?: string;
  updated_at: string;
}

export type TaskIndex = Record<string, IndexEntry>;

// ── Helpers ──────────────────────────────────────────────────────────────────

import type { Task } from "@agent-collab/schema";

export function nowIso(): string {
  return new Date().toISOString();
}

export function newUuid(): string {
  return crypto.randomUUID();
}

export function createTask(fields: Partial<Task> & { title: string }): Task {
  const now = nowIso();
  return {
    schema_version: SCHEMA_VERSION as "1.0.0",
    id: newUuid(),
    title: fields.title,
    description: fields.description,
    status: fields.status ?? "pending",
    priority: fields.priority ?? "P2",
    project: fields.project,
    tags: fields.tags ?? [],
    assignee: fields.assignee,
    creator: fields.creator,
    parent_id: fields.parent_id ?? null,
    subtask_ids: fields.subtask_ids ?? [],
    dependencies: fields.dependencies ?? [],
    context_refs: fields.context_refs ?? [],
    history: fields.history ?? [],
    result: fields.result,
    effort: fields.effort,
    due_date: fields.due_date ?? null,
    created_at: fields.created_at ?? now,
    updated_at: fields.updated_at ?? now,
  };
}

export function validateTask(task: Task): string[] {
  const errors: string[] = [];
  if (!task.title) errors.push("title is required");
  if (task.title.length > 200) errors.push("title exceeds 200 characters");
  if (!VALID_STATUSES.includes(task.status))
    errors.push(`invalid status: ${task.status}`);
  if (!VALID_PRIORITIES.includes(task.priority))
    errors.push(`invalid priority: ${task.priority}`);
  return errors;
}

export function transitionTask(
  task: Task,
  newStatus: TaskStatus,
  opts: { agent_id?: string; note?: string } = {}
): void {
  const allowed = STATUS_TRANSITIONS[task.status] ?? [];
  if (!allowed.includes(newStatus)) {
    const allowedStr = allowed.length ? allowed.join(", ") : "none (terminal)";
    throw new Error(
      `Cannot transition from '${task.status}' to '${newStatus}'. Allowed: ${allowedStr}`
    );
  }
  const oldStatus = task.status;
  task.status = newStatus;
  task.updated_at = nowIso();
  (task.history ??= []).push({
    timestamp: task.updated_at,
    from_status: oldStatus,
    to_status: newStatus,
    ...(opts.agent_id ? { agent_id: opts.agent_id } : {}),
    ...(opts.note ? { note: opts.note } : {}),
  });
}
