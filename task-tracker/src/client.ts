/**
 * TaskClient — high-level API for Agents to manage tasks programmatically.
 *
 * Usage:
 *   import { TaskClient } from "task-tracker";
 *   const client = new TaskClient();
 *   const task = await client.createTask({ title: "Implement login", project: "web-app", priority: "P1" });
 *   client.startTask(task.id, "my-agent-id");
 *   client.addNote(task.id, "Finished DB schema");
 *   client.completeTask(task.id, { summary: "Done", output_refs: ["src/auth.ts"] });
 */

import { TaskStore, TaskNotFoundError } from "./storage.js";
import {
  createTask,
  transitionTask,
  nowIso,
  type Task,
  type TaskStatus,
  type TaskPriority,
  type TaskResult,
  type Assignee,
  type Creator,
} from "./types.js";

export { TaskNotFoundError } from "./storage.js";
export { StorageError } from "./storage.js";

export interface CreateTaskOptions {
  title: string;
  description?: string;
  project?: string;
  priority?: TaskPriority;
  tags?: string[];
  parent_id?: string;
  dependencies?: string[];
  assignee?: Assignee;
  creator?: Creator;
  due_date?: string;
}

export interface UpdateTaskOptions {
  title?: string;
  description?: string;
  priority?: TaskPriority;
  project?: string;
  tags?: string[];
  due_date?: string;
}

export interface ListTaskOptions {
  project?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  tag?: string;
}

export class TaskClient {
  private store: TaskStore;

  constructor(storagePath?: string) {
    this.store = new TaskStore(storagePath);
  }

  // ── Create ────────────────────────────────────────────────────────────────

  createTask(opts: CreateTaskOptions): Task {
    const task = createTask({
      title: opts.title,
      description: opts.description,
      project: opts.project,
      priority: opts.priority,
      tags: opts.tags,
      parent_id: opts.parent_id,
      dependencies: opts.dependencies,
      assignee: opts.assignee,
      creator: opts.creator,
      due_date: opts.due_date,
    });

    // Register as subtask of parent
    if (opts.parent_id) {
      const parent = this.store.get(opts.parent_id);
      (parent.subtask_ids ??= []).push(task.id);
      parent.updated_at = nowIso();
      this.store.save(parent);
    }

    this.store.save(task);
    return task;
  }

  // ── Read ──────────────────────────────────────────────────────────────────

  getTask(taskId: string): Task {
    return this.store.get(taskId);
  }

  listTasks(opts: ListTaskOptions = {}): Task[] {
    return this.store.listTasks(opts);
  }

  // ── Update ────────────────────────────────────────────────────────────────

  updateTask(taskId: string, opts: UpdateTaskOptions): Task {
    const task = this.store.get(taskId);
    if (opts.title !== undefined) task.title = opts.title;
    if (opts.description !== undefined) task.description = opts.description;
    if (opts.priority !== undefined) task.priority = opts.priority;
    if (opts.project !== undefined) task.project = opts.project;
    if (opts.tags !== undefined) task.tags = opts.tags;
    if (opts.due_date !== undefined) task.due_date = opts.due_date;
    task.updated_at = nowIso();
    this.store.save(task);
    return task;
  }

  changeStatus(
    taskId: string,
    newStatus: TaskStatus,
    opts: { agent_id?: string; note?: string } = {}
  ): Task {
    const task = this.store.get(taskId);
    transitionTask(task, newStatus, opts);
    this.store.save(task);
    return task;
  }

  // ── Convenience shortcuts ─────────────────────────────────────────────────

  startTask(taskId: string, agentId?: string): Task {
    const task = this.store.get(taskId);
    if (agentId) task.assignee = { agent_id: agentId };
    transitionTask(task, "in_progress", { agent_id: agentId, note: "Task started" });
    this.store.save(task);
    return task;
  }

  completeTask(
    taskId: string,
    result?: Partial<TaskResult>,
    agentId?: string
  ): Task {
    const task = this.store.get(taskId);
    transitionTask(task, "completed", { agent_id: agentId, note: "Task completed" });
    if (result) task.result = result as TaskResult;
    this.store.save(task);
    return task;
  }

  addNote(taskId: string, note: string, agentId?: string): Task {
    const task = this.store.get(taskId);
    const now = nowIso();
    (task.history ??= []).push({
      timestamp: now,
      from_status: task.status,
      to_status: task.status,
      ...(agentId ? { agent_id: agentId } : {}),
      note,
    });
    task.updated_at = now;
    this.store.save(task);
    return task;
  }

  // ── Delete ────────────────────────────────────────────────────────────────

  deleteTask(taskId: string): void {
    const task = this.store.get(taskId);
    // Remove from parent's subtask list
    if (task.parent_id) {
      try {
        const parent = this.store.get(task.parent_id);
        parent.subtask_ids = (parent.subtask_ids ?? []).filter((id) => id !== taskId);
        parent.updated_at = nowIso();
        this.store.save(parent);
      } catch (e) {
        if (!(e instanceof TaskNotFoundError)) throw e;
      }
    }
    this.store.delete(taskId);
  }

  // ── Link operations ───────────────────────────────────────────────────────

  linkDependency(taskId: string, dependsOnId: string): Task {
    const task = this.store.get(taskId);
    this.store.get(dependsOnId); // verify exists
    if (!(task.dependencies ?? []).includes(dependsOnId)) {
      (task.dependencies ??= []).push(dependsOnId);
      task.updated_at = nowIso();
      this.store.save(task);
    }
    return task;
  }

  linkContext(taskId: string, contextId: string): Task {
    const task = this.store.get(taskId);
    if (!(task.context_refs ?? []).includes(contextId)) {
      (task.context_refs ??= []).push(contextId);
      task.updated_at = nowIso();
      this.store.save(task);
    }
    return task;
  }

  linkParent(taskId: string, parentId: string): Task {
    const task = this.store.get(taskId);
    const parent = this.store.get(parentId);

    // Detach from old parent
    if (task.parent_id && task.parent_id !== parentId) {
      try {
        const oldParent = this.store.get(task.parent_id);
        oldParent.subtask_ids = (oldParent.subtask_ids ?? []).filter(
          (id) => id !== taskId
        );
        oldParent.updated_at = nowIso();
        this.store.save(oldParent);
      } catch (e) {
        if (!(e instanceof TaskNotFoundError)) throw e;
      }
    }

    task.parent_id = parentId;
    task.updated_at = nowIso();
    this.store.save(task);

    if (!(parent.subtask_ids ?? []).includes(taskId)) {
      (parent.subtask_ids ??= []).push(taskId);
      parent.updated_at = nowIso();
      this.store.save(parent);
    }

    return task;
  }

  // ── Handoff ───────────────────────────────────────────────────────────────

  handoff(
    taskId: string,
    opts: {
      from_agent_id: string;
      to_agent_id: string;
      context_id?: string;
      note?: string;
    }
  ): Task {
    const task = this.store.get(taskId);
    task.assignee = { agent_id: opts.to_agent_id };

    if (opts.context_id && !(task.context_refs ?? []).includes(opts.context_id)) {
      (task.context_refs ??= []).push(opts.context_id);
    }

    const now = nowIso();
    task.updated_at = now;

    let handoffNote = `Handoff from ${opts.from_agent_id} to ${opts.to_agent_id}`;
    if (opts.note) handoffNote += `: ${opts.note}`;

    (task.history ??= []).push({
      timestamp: now,
      from_status: task.status,
      to_status: task.status,
      agent_id: opts.from_agent_id,
      note: handoffNote,
    });

    this.store.save(task);
    return task;
  }
}
