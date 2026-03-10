// TypeScript types aligned with schema/context.schema.json
// Schema types imported from @agent-collab/schema; module-specific types defined here.

export type {
  Context,
  ContextType,
  ContextSource,
  KeyDecision,
  FileInvolved,
  CodeChanges,
  Blocker,
  ContextMetadata,
} from "@agent-collab/schema";

import type { Context, ContextType, ContextSource } from "@agent-collab/schema";

export interface ContextIndex {
  [id: string]: {
    type: ContextType;
    task_id?: string | null;
    project?: string;
    created_at: string;
  };
}

export interface CompressOptions {
  rawContent: string;
  type: ContextType;
  taskId?: string;
  agentId: string;
  agentType?: string;
  project?: string;
  sessionId?: string;
}

export interface MergeResult extends Context {
  merged_from: string[];
}
