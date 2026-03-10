import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync } from "fs";
import { join } from "path";
import { homedir } from "os";
import type { Context, ContextIndex } from "./types.js";

const BASE_DIR = join(homedir(), ".agent-collab", "contexts");
const INDEX_FILE = join(BASE_DIR, "_index.json");
const LOCK_SUFFIX = ".lock";
const LOCK_TIMEOUT_MS = 5000;
const LOCK_RETRY_MS = 50;

function ensureDir(): void {
  if (!existsSync(BASE_DIR)) {
    mkdirSync(BASE_DIR, { recursive: true });
  }
}

function contextPath(id: string): string {
  return join(BASE_DIR, `${id}.json`);
}

function lockPath(filePath: string): string {
  return `${filePath}${LOCK_SUFFIX}`;
}

async function acquireLock(filePath: string): Promise<void> {
  const lock = lockPath(filePath);
  const deadline = Date.now() + LOCK_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      // Exclusive creation: fails if lock already exists
      writeFileSync(lock, String(process.pid), { flag: "wx" });
      return;
    } catch {
      await new Promise((r) => setTimeout(r, LOCK_RETRY_MS));
    }
  }
  // Force-release stale lock
  try {
    unlinkSync(lock);
  } catch {}
}

function releaseLock(filePath: string): void {
  try {
    unlinkSync(lockPath(filePath));
  } catch {}
}

export function saveContext(context: Context): void {
  ensureDir();
  const path = contextPath(context.id);
  writeFileSync(path, JSON.stringify(context, null, 2), "utf-8");
  updateIndex(context);
}

export async function saveContextLocked(context: Context): Promise<void> {
  ensureDir();
  const path = contextPath(context.id);
  await acquireLock(path);
  try {
    writeFileSync(path, JSON.stringify(context, null, 2), "utf-8");
    await updateIndexLocked(context);
  } finally {
    releaseLock(path);
  }
}

export function loadContext(id: string): Context {
  ensureDir();
  const path = contextPath(id);
  if (!existsSync(path)) {
    throw new Error(`Context not found: ${id}`);
  }
  return JSON.parse(readFileSync(path, "utf-8")) as Context;
}

export function listContexts(filter?: { taskId?: string; project?: string }): ContextIndex {
  ensureDir();
  const index = loadIndex();
  if (!filter) return index;

  const result: ContextIndex = {};
  for (const [id, entry] of Object.entries(index)) {
    if (filter.taskId && entry.task_id !== filter.taskId) continue;
    if (filter.project && entry.project !== filter.project) continue;
    result[id] = entry;
  }
  return result;
}

function loadIndex(): ContextIndex {
  if (!existsSync(INDEX_FILE)) return {};
  try {
    return JSON.parse(readFileSync(INDEX_FILE, "utf-8")) as ContextIndex;
  } catch {
    return {};
  }
}

function updateIndex(context: Context): void {
  const index = loadIndex();
  index[context.id] = {
    type: context.type,
    task_id: context.task_id,
    project: context.project,
    created_at: context.created_at,
  };
  writeFileSync(INDEX_FILE, JSON.stringify(index, null, 2), "utf-8");
}

async function updateIndexLocked(context: Context): Promise<void> {
  await acquireLock(INDEX_FILE);
  try {
    updateIndex(context);
  } finally {
    releaseLock(INDEX_FILE);
  }
}
