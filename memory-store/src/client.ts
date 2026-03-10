import { randomUUID } from "crypto";
import { homedir } from "os";
import { join } from "path";
import { MemoryStorage } from "./storage.ts";
import { search, recallForTask } from "./search.ts";
import type {
  Memory,
  CreateMemoryInput,
  UpdateMemoryInput,
  SearchOptions,
  MemoryIndexEntry,
} from "./types.ts";

const DEFAULT_STORAGE = join(homedir(), ".agent-collab", "memories");

export class MemoryClient {
  private storage: MemoryStorage;

  constructor(storagePath?: string) {
    this.storage = new MemoryStorage(storagePath ?? DEFAULT_STORAGE);
  }

  /** Write a new memory */
  async remember(input: CreateMemoryInput): Promise<Memory> {
    const now = new Date().toISOString();
    const memory: Memory = {
      schema_version: "1.0.0",
      memory_id: randomUUID(),
      type: input.type,
      content: input.content,
      scope: input.scope,
      project: input.project ?? null,
      agent_id: input.agent_id ?? null,
      source: input.source,
      tags: input.tags ?? [],
      confidence: input.confidence ?? 0.8,
      related_memories: input.related_memories ?? [],
      access_count: 0,
      last_accessed_at: null,
      created_at: now,
      updated_at: now,
      expires_at: input.expires_at ?? null,
    };
    await this.storage.save(memory);
    return memory;
  }

  /** Retrieve a memory by ID (increments access count) */
  async get(memory_id: string): Promise<Memory | null> {
    const memory = await this.storage.get(memory_id);
    if (!memory) return null;
    await this.storage.updateAccessStats(memory_id);
    // Return updated version
    return (await this.storage.get(memory_id))!;
  }

  /** Search memories */
  async recall(opts: SearchOptions): Promise<Memory[]> {
    const results = await search(this.storage, opts);
    // Update access stats for top results
    for (const m of results.slice(0, 5)) {
      await this.storage.updateAccessStats(m.memory_id);
    }
    return results;
  }

  /** Multi-scope recall for a task context */
  async recallForTask(
    query: string,
    opts?: { task_id?: string; project?: string; agent_id?: string; limit?: number }
  ): Promise<Memory[]> {
    return recallForTask(
      this.storage,
      query,
      opts?.agent_id,
      opts?.project,
      opts?.limit ?? 10
    );
  }

  /** Update an existing memory */
  async update(memory_id: string, input: UpdateMemoryInput): Promise<Memory | null> {
    const existing = await this.storage.get(memory_id);
    if (!existing) return null;
    const now = new Date().toISOString();
    const updated: Memory = {
      ...existing,
      ...input,
      memory_id,
      updated_at: now,
    };
    await this.storage.save(updated);
    return updated;
  }

  /** Mark memory as expired (sets expires_at to now) */
  async expire(memory_id: string): Promise<boolean> {
    const existing = await this.storage.get(memory_id);
    if (!existing) return false;
    await this.storage.save({
      ...existing,
      expires_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    return true;
  }

  /** Delete a memory permanently */
  async delete(memory_id: string): Promise<boolean> {
    return this.storage.delete(memory_id);
  }

  /** List memories needing review (low confidence or high age) */
  async getReviewCandidates(
    opts: { max_confidence?: number; min_access_count?: number } = {}
  ): Promise<Memory[]> {
    const maxConf = opts.max_confidence ?? 0.4;
    const minAccess = opts.min_access_count ?? 0;

    const index = await this.storage.getIndex();
    const candidates: Memory[] = [];
    for (const entry of Object.values(index)) {
      if (entry.confidence <= maxConf) {
        const m = await this.storage.get(entry.memory_id);
        if (m && m.access_count >= minAccess) {
          candidates.push(m);
        }
      }
    }
    return candidates.sort((a, b) => a.confidence - b.confidence);
  }

  /** Collect garbage: remove expired + low-value memories */
  async gc(dryRun = false): Promise<{ removed: string[]; reason: Record<string, string> }> {
    const index = await this.storage.getIndex();
    const removed: string[] = [];
    const reason: Record<string, string> = {};

    for (const entry of Object.values(index)) {
      const m = await this.storage.get(entry.memory_id);
      if (!m) continue;

      let r: string | null = null;

      if (m.expires_at && new Date(m.expires_at) < new Date()) {
        r = "expired";
      } else if (m.confidence < 0.1 && m.access_count < 3) {
        r = "low_value";
      }

      if (r) {
        removed.push(m.memory_id);
        reason[m.memory_id] = r;
        if (!dryRun) {
          await this.storage.delete(m.memory_id);
        }
      }
    }

    return { removed, reason };
  }

  /** Stats overview */
  async stats(): Promise<{
    total: number;
    by_type: Record<string, number>;
    by_scope: Record<string, number>;
    avg_confidence: number;
    expired: number;
  }> {
    const index = await this.storage.getIndex();
    const entries = Object.values(index);
    const by_type: Record<string, number> = {};
    const by_scope: Record<string, number> = {};
    let conf_sum = 0;
    let expired = 0;

    for (const e of entries) {
      by_type[e.type] = (by_type[e.type] ?? 0) + 1;
      by_scope[e.scope] = (by_scope[e.scope] ?? 0) + 1;
      conf_sum += e.confidence;

      const m = await this.storage.get(e.memory_id);
      if (m?.expires_at && new Date(m.expires_at) < new Date()) expired++;
    }

    return {
      total: entries.length,
      by_type,
      by_scope,
      avg_confidence: entries.length > 0 ? conf_sum / entries.length : 0,
      expired,
    };
  }

  getStorage(): MemoryStorage {
    return this.storage;
  }
}
