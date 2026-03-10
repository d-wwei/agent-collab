/**
 * TypeScript type definitions for all Agent Collaboration schemas.
 * Aligned with JSON Schema files in ../schema/*.schema.json
 */

// ─── Task ───────────────────────────────────────────────────────────────────

export type TaskStatus =
  | "pending"
  | "in_progress"
  | "completed"
  | "blocked"
  | "cancelled"
  | "paused";

export type TaskPriority = "P0" | "P1" | "P2" | "P3";

export interface TaskAssignee {
  agent_id: string;
  agent_type?: string;
  device_id?: string;
}

export interface TaskCreator {
  type: "human" | "agent";
  id?: string;
  name?: string;
}

export interface TaskHistoryEntry {
  timestamp: string;
  from_status: string;
  to_status: string;
  agent_id?: string;
  note?: string;
}

export interface TaskResult {
  summary?: string;
  output_refs?: string[];
  context_id?: string;
}

export interface TaskEffort {
  estimated_minutes?: number;
  actual_minutes?: number;
  tokens_used?: number;
}

export interface Task {
  schema_version: "1.0.0";
  id: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  project?: string;
  tags?: string[];
  assignee?: TaskAssignee;
  creator?: TaskCreator;
  parent_id?: string | null;
  subtask_ids?: string[];
  dependencies?: string[];
  context_refs?: string[];
  history?: TaskHistoryEntry[];
  result?: TaskResult;
  effort?: TaskEffort;
  due_date?: string | null;
  created_at: string;
  updated_at: string;
}

// ─── Context ─────────────────────────────────────────────────────────────────

export type ContextType =
  | "task_handoff"
  | "session_summary"
  | "decision_record"
  | "code_review"
  | "investigation"
  | "architecture";

export interface ContextSource {
  agent_id: string;
  agent_type?: string;
  device_id?: string;
  session_id?: string;
}

export interface KeyDecision {
  decision: string;
  reasoning: string;
  alternatives_considered?: string[];
}

export interface FileInvolved {
  path: string;
  role?: string;
  changes?: string;
}

export interface CodeChanges {
  summary?: string;
  files_added?: string[];
  files_modified?: string[];
  files_deleted?: string[];
}

export interface Blocker {
  description?: string;
  severity?: "critical" | "major" | "minor";
}

export interface ContextMetadata {
  original_token_count?: number;
  compressed_token_count?: number;
  compression_method?: string;
  quality_score?: number;
}

export interface Context {
  schema_version: "1.0.0";
  id: string;
  type: ContextType;
  task_id?: string | null;
  project?: string;
  source: ContextSource;
  summary: string;
  key_decisions?: KeyDecision[];
  files_involved?: FileInvolved[];
  code_changes?: CodeChanges;
  open_questions?: string[];
  blockers?: Blocker[];
  next_steps?: string[];
  related_context_ids?: string[];
  metadata?: ContextMetadata;
  created_at: string;
  expires_at?: string | null;
}

// ─── Agent ───────────────────────────────────────────────────────────────────

export type AgentType =
  | "claude-code"
  | "openclaw"
  | "codex"
  | "gemini"
  | "custom";

export type AgentStatus = "online" | "offline" | "busy" | "error";

export interface AgentDeviceInfo {
  hostname?: string;
  platform?: "darwin" | "linux" | "windows" | "cloud";
  location?: "local" | "cloud";
}

export interface AgentCapabilities {
  languages?: string[];
  domains?: string[];
  max_context_tokens?: number;
  supports_tools?: boolean;
  supports_mcp?: boolean;
  concurrent_tasks?: number;
}

export interface AgentStats {
  tasks_completed?: number;
  total_tokens_used?: number;
  avg_task_duration_minutes?: number;
  last_active_at?: string;
}

export interface Agent {
  schema_version: "1.0.0";
  agent_id: string;
  agent_type: AgentType;
  name?: string;
  device_id: string;
  device_info?: AgentDeviceInfo;
  status: AgentStatus;
  current_task_id?: string | null;
  capabilities: AgentCapabilities;
  installed_skills?: string[];
  preferences?: Record<string, unknown>;
  stats?: AgentStats;
  created_at?: string;
  updated_at?: string;
}

// ─── Skill ───────────────────────────────────────────────────────────────────

export type SkillType =
  | "mcp_server"
  | "prompt_template"
  | "tool_script"
  | "workflow"
  | "plugin";

export interface SkillRequirements {
  min_context_tokens?: number;
  requires_tools?: boolean;
  requires_mcp?: boolean;
  runtime?: string;
  dependencies?: string[];
}

export interface SkillSource {
  repo?: string;
  path?: string;
  checksum?: string;
}

export interface Skill {
  schema_version: "1.0.0";
  skill_id: string;
  name: string;
  description?: string;
  version: string;
  type: SkillType;
  compatible_agents?: string[];
  requirements?: SkillRequirements;
  source?: SkillSource;
  config_schema?: Record<string, unknown>;
  tags?: string[];
  author?: string;
  created_at?: string;
  updated_at?: string;
}

// ─── Memory ──────────────────────────────────────────────────────────────────

export type MemoryType =
  | "fact"
  | "decision"
  | "preference"
  | "pattern"
  | "solution"
  | "lesson_learned";

export type MemoryScope = "global" | "project" | "agent";

export interface MemorySource {
  agent_id?: string;
  task_id?: string | null;
  context_id?: string | null;
  created_by?: "agent" | "human";
}

export interface Memory {
  schema_version: "1.0.0";
  memory_id: string;
  type: MemoryType;
  content: string;
  scope: MemoryScope;
  project?: string | null;
  agent_id?: string | null;
  source?: MemorySource;
  tags?: string[];
  confidence?: number;
  related_memories?: string[];
  access_count?: number;
  last_accessed_at?: string | null;
  created_at: string;
  updated_at?: string;
  expires_at?: string | null;
}
