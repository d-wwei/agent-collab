import type { Memory, MemoryIndex, MemoryIndexEntry, SearchOptions } from "./types.ts";
import type { MemoryStorage } from "./storage.ts";

interface ScoredMemory {
  memory: Memory;
  score: number;
}

function tokenize(text: string): string[] {
  return text.toLowerCase().split(/[\s,，。、；：！？\.\!\?;:]+/).filter(Boolean);
}

function keywordScore(content: string, query: string): number {
  if (!query) return 0;
  const tokens = tokenize(query);
  const contentLower = content.toLowerCase();
  let score = 0;
  for (const token of tokens) {
    if (contentLower.includes(token)) score += 1;
  }
  return tokens.length > 0 ? score / tokens.length : 0;
}

function recencyScore(updatedAt: string): number {
  const ageMs = Date.now() - new Date(updatedAt).getTime();
  const ageDays = ageMs / (1000 * 60 * 60 * 24);
  // Decay: score 1.0 at 0 days, ~0.5 at 30 days, ~0.1 at 90 days
  return Math.exp(-ageDays / 60);
}

function filterByOptions(entry: MemoryIndexEntry, opts: SearchOptions): boolean {
  if (opts.type && entry.type !== opts.type) return false;
  if (opts.scope && entry.scope !== opts.scope) return false;
  if (opts.project && entry.project !== opts.project) return false;
  if (opts.agent_id && entry.agent_id !== opts.agent_id) return false;
  if (opts.min_confidence !== undefined && entry.confidence < opts.min_confidence) return false;
  if (opts.tags && opts.tags.length > 0) {
    const hasAll = opts.tags.every((t) => entry.tags.includes(t));
    if (!hasAll) return false;
  }
  return true;
}

export async function search(
  storage: MemoryStorage,
  opts: SearchOptions
): Promise<Memory[]> {
  const index = await storage.getIndex();
  const limit = opts.limit ?? 20;

  const candidates = Object.values(index).filter((entry) => filterByOptions(entry, opts));

  // Load full memory objects for candidates
  const scored: ScoredMemory[] = [];
  for (const entry of candidates) {
    const memory = await storage.get(entry.memory_id);
    if (!memory) continue;

    // Skip expired
    if (memory.expires_at && new Date(memory.expires_at) <= new Date()) continue;

    let score = 0;
    if (opts.query) {
      const ks = keywordScore(memory.content, opts.query);
      const tagScore = memory.tags.some((t) =>
        t.toLowerCase().includes(opts.query!.toLowerCase())
      )
        ? 0.3
        : 0;
      const relevance = ks * 0.5 + tagScore;
      // Require at least some keyword match when query is given
      if (relevance === 0) continue;
      score = relevance;
    } else {
      score = 0.5; // No query — base score
    }

    score += memory.confidence * 0.3;
    score += recencyScore(memory.updated_at) * 0.2;

    scored.push({ memory, score });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.memory);
}

/** Multi-scope recall: agent → project → global */
export async function recallForTask(
  storage: MemoryStorage,
  query: string,
  agentId?: string,
  project?: string,
  limit = 10
): Promise<Memory[]> {
  const results: Memory[] = [];
  const seen = new Set<string>();

  const add = (mems: Memory[]) => {
    for (const m of mems) {
      if (!seen.has(m.memory_id)) {
        seen.add(m.memory_id);
        results.push(m);
      }
    }
  };

  if (agentId) {
    add(await search(storage, { query, scope: "agent", agent_id: agentId, limit }));
  }
  if (project) {
    add(await search(storage, { query, scope: "project", project, limit }));
  }
  add(await search(storage, { query, scope: "global", limit }));

  return results.slice(0, limit);
}
