import { existsSync, mkdirSync, readdirSync } from "fs";
import { readFile, writeFile, mkdir, unlink } from "fs/promises";
import { join } from "path";
import type { Memory, MemoryIndex, MemoryIndexEntry } from "./types.ts";

const INDEX_FILE = "_index.json";

export class MemoryStorage {
  private storageDir: string;
  private indexPath: string;

  constructor(storageDir: string) {
    this.storageDir = storageDir;
    this.indexPath = join(storageDir, INDEX_FILE);
  }

  async init(): Promise<void> {
    await mkdir(this.storageDir, { recursive: true });
    if (!existsSync(this.indexPath)) {
      await this.writeIndex({});
    }
  }

  private async readIndex(): Promise<MemoryIndex> {
    try {
      const raw = await readFile(this.indexPath, "utf-8");
      return JSON.parse(raw) as MemoryIndex;
    } catch {
      return {};
    }
  }

  private async writeIndex(index: MemoryIndex): Promise<void> {
    await writeFile(this.indexPath, JSON.stringify(index, null, 2), "utf-8");
  }

  private memoryPath(memory_id: string): string {
    return join(this.storageDir, `${memory_id}.json`);
  }

  async save(memory: Memory): Promise<void> {
    await this.init();
    await writeFile(this.memoryPath(memory.memory_id), JSON.stringify(memory, null, 2), "utf-8");
    const index = await this.readIndex();
    index[memory.memory_id] = {
      memory_id: memory.memory_id,
      type: memory.type,
      scope: memory.scope,
      project: memory.project ?? null,
      agent_id: memory.agent_id ?? null,
      tags: memory.tags,
      confidence: memory.confidence,
      updated_at: memory.updated_at,
    };
    await this.writeIndex(index);
  }

  async get(memory_id: string): Promise<Memory | null> {
    const path = this.memoryPath(memory_id);
    if (!existsSync(path)) return null;
    const raw = await readFile(path, "utf-8");
    return JSON.parse(raw) as Memory;
  }

  async delete(memory_id: string): Promise<boolean> {
    const path = this.memoryPath(memory_id);
    if (!existsSync(path)) return false;
    await unlink(path);
    const index = await this.readIndex();
    delete index[memory_id];
    await this.writeIndex(index);
    return true;
  }

  async getIndex(): Promise<MemoryIndex> {
    await this.init();
    return this.readIndex();
  }

  async updateAccessStats(memory_id: string): Promise<void> {
    const memory = await this.get(memory_id);
    if (!memory) return;
    memory.access_count = (memory.access_count ?? 0) + 1;
    memory.last_accessed_at = new Date().toISOString();
    await this.save(memory);
  }

  async count(): Promise<number> {
    const index = await this.readIndex();
    return Object.keys(index).length;
  }
}
