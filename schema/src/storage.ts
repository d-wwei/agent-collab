/**
 * File read/write utilities for ~/.agent-collab/ storage.
 * Includes advisory file locking via .lock files.
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync, unlinkSync, readdirSync } from "fs";
import { join } from "path";
import { homedir } from "os";
import type { Task, Context, Agent, Skill, Memory } from "./types.js";

export const DEFAULT_BASE_DIR = join(homedir(), ".agent-collab");

const LOCK_RETRY_MS = 50;
const LOCK_TIMEOUT_MS = 5000;
const LOCK_STALE_MS = 10000;

// ─── Lock helpers ────────────────────────────────────────────────────────────

function lockPath(filePath: string): string {
  return `${filePath}.lock`;
}

async function acquireLock(filePath: string): Promise<void> {
  const lock = lockPath(filePath);
  const deadline = Date.now() + LOCK_TIMEOUT_MS;

  while (Date.now() < deadline) {
    try {
      if (existsSync(lock)) {
        // Check for stale lock
        const stat = Bun.file(lock);
        const lastModified = stat.lastModified;
        if (Date.now() - lastModified > LOCK_STALE_MS) {
          unlinkSync(lock);
        } else {
          await Bun.sleep(LOCK_RETRY_MS);
          continue;
        }
      }
      writeFileSync(lock, String(process.pid), { flag: "wx" });
      return;
    } catch {
      await Bun.sleep(LOCK_RETRY_MS);
    }
  }
  throw new Error(`Could not acquire lock for ${filePath} within ${LOCK_TIMEOUT_MS}ms`);
}

function releaseLock(filePath: string): void {
  const lock = lockPath(filePath);
  try {
    unlinkSync(lock);
  } catch {
    // ignore if already gone
  }
}

// ─── Generic file I/O ────────────────────────────────────────────────────────

export function ensureDir(dir: string): void {
  mkdirSync(dir, { recursive: true });
}

export async function writeJsonFile<T>(filePath: string, data: T): Promise<void> {
  ensureDir(join(filePath, ".."));
  await acquireLock(filePath);
  try {
    writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
  } finally {
    releaseLock(filePath);
  }
}

export function readJsonFile<T>(filePath: string): T {
  const content = readFileSync(filePath, "utf-8");
  return JSON.parse(content) as T;
}

export function fileExists(filePath: string): boolean {
  return existsSync(filePath);
}

// ─── Entity-specific storage ─────────────────────────────────────────────────

export class EntityStore<T extends { [key: string]: unknown }> {
  private dir: string;
  private idField: string;

  constructor(dir: string, idField: string) {
    this.dir = dir;
    this.idField = idField;
    ensureDir(dir);
  }

  filePath(id: string): string {
    return join(this.dir, `${id}.json`);
  }

  async save(entity: T): Promise<void> {
    const id = entity[this.idField] as string;
    if (!id) throw new Error(`Entity missing required id field: ${this.idField}`);
    await writeJsonFile(this.filePath(id), entity);
  }

  load(id: string): T {
    const fp = this.filePath(id);
    if (!existsSync(fp)) throw new Error(`Entity not found: ${id}`);
    return readJsonFile<T>(fp);
  }

  exists(id: string): boolean {
    return existsSync(this.filePath(id));
  }

  delete(id: string): void {
    const fp = this.filePath(id);
    if (existsSync(fp)) unlinkSync(fp);
  }

  listIds(): string[] {
    try {
      return readdirSync(this.dir)
        .filter((f) => f.endsWith(".json") && !f.startsWith("_"))
        .map((f) => f.replace(/\.json$/, ""));
    } catch {
      return [];
    }
  }

  loadAll(): T[] {
    return this.listIds().map((id) => this.load(id));
  }
}

// ─── Pre-built stores ────────────────────────────────────────────────────────

export function createStores(baseDir = DEFAULT_BASE_DIR) {
  return {
    tasks: new EntityStore<Task>(join(baseDir, "tasks"), "id"),
    contexts: new EntityStore<Context>(join(baseDir, "contexts"), "id"),
    agents: new EntityStore<Agent>(join(baseDir, "agents"), "agent_id"),
    skills: new EntityStore<Skill>(join(baseDir, "skills"), "skill_id"),
    memories: new EntityStore<Memory>(join(baseDir, "memories"), "memory_id"),
  };
}
