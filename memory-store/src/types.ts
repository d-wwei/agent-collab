// Types aligned with schema/memory.schema.json v1.0.0
// Schema types imported from @agent-collab/schema; module-specific types defined here.

export type {
  Memory,
  MemoryType,
  MemoryScope,
  MemorySource,
} from "@agent-collab/schema";

import type { MemoryType, MemoryScope, MemorySource } from "@agent-collab/schema";

/** Lightweight entry stored in _index.json */
export interface MemoryIndexEntry {
  memory_id: string;
  type: MemoryType;
  scope: MemoryScope;
  project: string | null;
  agent_id: string | null;
  tags: string[];
  confidence: number;
  updated_at: string;
}

export interface MemoryIndex {
  [memory_id: string]: MemoryIndexEntry;
}

export interface SearchOptions {
  query?: string;
  type?: MemoryType;
  scope?: MemoryScope;
  project?: string;
  agent_id?: string;
  tags?: string[];
  limit?: number;
  min_confidence?: number;
}

export interface CreateMemoryInput {
  type: MemoryType;
  content: string;
  scope: MemoryScope;
  project?: string | null;
  agent_id?: string | null;
  source?: MemorySource;
  tags?: string[];
  confidence?: number;
  related_memories?: string[];
  expires_at?: string | null;
}

export interface UpdateMemoryInput {
  content?: string;
  type?: MemoryType;
  scope?: MemoryScope;
  project?: string | null;
  agent_id?: string | null;
  tags?: string[];
  confidence?: number;
  related_memories?: string[];
  expires_at?: string | null;
}
