/**
 * File-based task storage with lightweight index and file locking.
 * Storage layout: ~/.agent-collab/tasks/{uuid}.json + _index.json
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  unlinkSync,
  openSync,
  writeSync,
  closeSync,
  readdirSync,
} from "fs";
import { join } from "path";
import { homedir } from "os";
import type { Task, TaskIndex, IndexEntry, TaskStatus, TaskPriority } from "./types.js";
import { validateTask } from "./types.js";

const DEFAULT_STORAGE = join(homedir(), ".agent-collab", "tasks");
const INDEX_FILE = "_index.json";
const LOCK_TIMEOUT_MS = 5000;
const LOCK_POLL_MS = 50;

// ── Errors ────────────────────────────────────────────────────────────────────

export class StorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageError";
  }
}

export class TaskNotFoundError extends StorageError {
  constructor(taskId: string) {
    super(`Task not found: ${taskId}`);
    this.name = "TaskNotFoundError";
  }
}

// ── File Lock ─────────────────────────────────────────────────────────────────

function acquireLock(lockPath: string, timeoutMs = LOCK_TIMEOUT_MS): void {
  const deadline = Date.now() + timeoutMs;
  while (true) {
    try {
      // O_CREAT | O_EXCL (0x80 | 0x200) → atomic create; throws EEXIST if exists
      const fd = openSync(lockPath, "wx");
      writeSync(fd, String(process.pid));
      closeSync(fd);
      return;
    } catch (e: any) {
      if (e?.code !== "EEXIST") throw e;
      if (Date.now() >= deadline) {
        throw new StorageError(
          `Could not acquire lock on ${lockPath} within ${timeoutMs}ms`
        );
      }
      const spin = Date.now() + LOCK_POLL_MS;
      while (Date.now() < spin) { /* spin */ }
    }
  }
}

function releaseLock(lockPath: string): void {
  try {
    if (existsSync(lockPath)) unlinkSync(lockPath);
  } catch { /* ignore */ }
}

function withLock<T>(filePath: string, fn: () => T): T {
  const lockPath = filePath + ".lock";
  acquireLock(lockPath);
  try {
    return fn();
  } finally {
    releaseLock(lockPath);
  }
}

// ── TaskStore ─────────────────────────────────────────────────────────────────

export class TaskStore {
  readonly root: string;
  private readonly indexPath: string;
  private index: TaskIndex;

  constructor(storagePath?: string) {
    this.root = (storagePath ?? DEFAULT_STORAGE).replace(/^~/, homedir());
    mkdirSync(this.root, { recursive: true });
    this.indexPath = join(this.root, INDEX_FILE);
    this.index = this.loadIndex();
  }

  // ── index ──

  private loadIndex(): TaskIndex {
    if (existsSync(this.indexPath)) {
      try {
        return JSON.parse(readFileSync(this.indexPath, "utf8")) as TaskIndex;
      } catch { /* corrupt index */ }
    }
    return {};
  }

  private saveIndex(): void {
    writeFileSync(this.indexPath, JSON.stringify(this.index, null, 2), "utf8");
  }

  private updateIndexEntry(task: Task): void {
    this.index[task.id] = {
      title: task.title,
      status: task.status,
      priority: task.priority,
      project: task.project,
      updated_at: task.updated_at,
    } as IndexEntry;
  }

  private removeIndexEntry(taskId: string): void {
    delete this.index[taskId];
  }

  // ── paths ──

  private taskPath(taskId: string): string {
    return join(this.root, `${taskId}.json`);
  }

  // ── CRUD ──

  save(task: Task): void {
    const errors = validateTask(task);
    if (errors.length) {
      throw new StorageError(`Validation failed: ${errors.join("; ")}`);
    }
    const path = this.taskPath(task.id);
    withLock(path, () => {
      writeFileSync(path, JSON.stringify(task, null, 2), "utf8");
      this.updateIndexEntry(task);
      this.saveIndex();
    });
  }

  get(taskId: string): Task {
    const path = this.taskPath(taskId);
    if (!existsSync(path)) throw new TaskNotFoundError(taskId);
    return JSON.parse(readFileSync(path, "utf8")) as Task;
  }

  delete(taskId: string): void {
    const path = this.taskPath(taskId);
    if (!existsSync(path)) throw new TaskNotFoundError(taskId);
    withLock(path, () => {
      unlinkSync(path);
      this.removeIndexEntry(taskId);
      this.saveIndex();
    });
  }

  listTasks(opts: {
    project?: string;
    status?: string;
    priority?: string;
    tag?: string;
  } = {}): Task[] {
    const candidates: string[] = [];
    for (const [tid, entry] of Object.entries(this.index)) {
      if (opts.project && entry.project !== opts.project) continue;
      if (opts.status && entry.status !== opts.status) continue;
      if (opts.priority && entry.priority !== opts.priority) continue;
      candidates.push(tid);
    }

    const tasks: Task[] = [];
    for (const tid of candidates) {
      try {
        const t = this.get(tid);
        if (opts.tag && !(t.tags ?? []).includes(opts.tag)) continue;
        tasks.push(t);
      } catch { /* file gone */ }
    }

    const priorityOrder: Record<string, number> = { P0: 0, P1: 1, P2: 2, P3: 3 };
    tasks.sort((a, b) => {
      const pd = (priorityOrder[a.priority] ?? 9) - (priorityOrder[b.priority] ?? 9);
      if (pd !== 0) return pd;
      return a.updated_at < b.updated_at ? -1 : 1;
    });
    return tasks;
  }

  rebuildIndex(): number {
    this.index = {};
    let count = 0;
    for (const name of readdirSync(this.root)) {
      if (!name.endsWith(".json") || name === INDEX_FILE) continue;
      try {
        const task = JSON.parse(
          readFileSync(join(this.root, name), "utf8")
        ) as Task;
        this.updateIndexEntry(task);
        count++;
      } catch { /* skip corrupt */ }
    }
    this.saveIndex();
    return count;
  }
}
