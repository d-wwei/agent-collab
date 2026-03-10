/**
 * Factory functions for creating new entity instances.
 * Auto-fills id, schema_version, created_at, updated_at.
 */

import { v4 as uuidv4 } from "uuid";
import type {
  Task,
  TaskStatus,
  TaskPriority,
  Context,
  ContextType,
  ContextSource,
  Agent,
  AgentType,
  AgentStatus,
  AgentCapabilities,
  Skill,
  SkillType,
  Memory,
  MemoryType,
  MemoryScope,
} from "./types.js";

function now(): string {
  return new Date().toISOString();
}

// ─── Task factory ────────────────────────────────────────────────────────────

export interface CreateTaskInput {
  title: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  description?: string;
  project?: string;
  tags?: string[];
  [key: string]: unknown;
}

export function createTask(input: CreateTaskInput): Task {
  const ts = now();
  return {
    schema_version: "1.0.0",
    id: uuidv4(),
    title: input.title,
    status: input.status ?? "pending",
    priority: input.priority ?? "P2",
    created_at: ts,
    updated_at: ts,
    ...(input.description !== undefined && { description: input.description }),
    ...(input.project !== undefined && { project: input.project }),
    ...(input.tags !== undefined && { tags: input.tags }),
  } as Task;
}

// ─── Context factory ─────────────────────────────────────────────────────────

export interface CreateContextInput {
  type: ContextType;
  summary: string;
  source: ContextSource;
  task_id?: string | null;
  project?: string;
  [key: string]: unknown;
}

export function createContext(input: CreateContextInput): Context {
  return {
    schema_version: "1.0.0",
    id: uuidv4(),
    type: input.type,
    summary: input.summary,
    source: input.source,
    created_at: now(),
    ...(input.task_id !== undefined && { task_id: input.task_id }),
    ...(input.project !== undefined && { project: input.project }),
  } as Context;
}

// ─── Agent factory ───────────────────────────────────────────────────────────

export interface CreateAgentInput {
  agent_type: AgentType;
  device_id: string;
  status?: AgentStatus;
  capabilities?: AgentCapabilities;
  name?: string;
  [key: string]: unknown;
}

export function createAgent(input: CreateAgentInput): Agent {
  const ts = now();
  return {
    schema_version: "1.0.0",
    agent_id: uuidv4(),
    agent_type: input.agent_type,
    device_id: input.device_id,
    status: input.status ?? "offline",
    capabilities: input.capabilities ?? {},
    created_at: ts,
    updated_at: ts,
    ...(input.name !== undefined && { name: input.name }),
  } as Agent;
}

// ─── Skill factory ───────────────────────────────────────────────────────────

export interface CreateSkillInput {
  name: string;
  version: string;
  type: SkillType;
  description?: string;
  compatible_agents?: string[];
  [key: string]: unknown;
}

export function createSkill(input: CreateSkillInput): Skill {
  const ts = now();
  return {
    schema_version: "1.0.0",
    skill_id: uuidv4(),
    name: input.name,
    version: input.version,
    type: input.type,
    created_at: ts,
    updated_at: ts,
    ...(input.description !== undefined && { description: input.description }),
    ...(input.compatible_agents !== undefined && {
      compatible_agents: input.compatible_agents,
    }),
  } as Skill;
}

// ─── Memory factory ──────────────────────────────────────────────────────────

export interface CreateMemoryInput {
  type: MemoryType;
  content: string;
  scope: MemoryScope;
  project?: string | null;
  agent_id?: string | null;
  tags?: string[];
  confidence?: number;
  [key: string]: unknown;
}

export function createMemory(input: CreateMemoryInput): Memory {
  const ts = now();
  return {
    schema_version: "1.0.0",
    memory_id: uuidv4(),
    type: input.type,
    content: input.content,
    scope: input.scope,
    access_count: 0,
    created_at: ts,
    updated_at: ts,
    ...(input.project !== undefined && { project: input.project }),
    ...(input.agent_id !== undefined && { agent_id: input.agent_id }),
    ...(input.tags !== undefined && { tags: input.tags }),
    ...(input.confidence !== undefined && { confidence: input.confidence }),
  } as Memory;
}
