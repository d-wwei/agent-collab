/**
 * @agent-collab/schema
 * Public API: types, validators, factories, storage utilities
 */

export type {
  Task,
  TaskStatus,
  TaskPriority,
  TaskAssignee,
  TaskCreator,
  TaskHistoryEntry,
  TaskResult,
  TaskEffort,
  Context,
  ContextType,
  ContextSource,
  KeyDecision,
  FileInvolved,
  CodeChanges,
  Blocker,
  ContextMetadata,
  Agent,
  AgentType,
  AgentStatus,
  AgentDeviceInfo,
  AgentCapabilities,
  AgentStats,
  Skill,
  SkillType,
  SkillRequirements,
  SkillSource,
  Memory,
  MemoryType,
  MemoryScope,
  MemorySource,
} from "./types.js";

export {
  validateTaskData,
  validateContextData,
  validateAgentData,
  validateSkillData,
  validateMemoryData,
  assertTask,
  assertContext,
  assertAgent,
  assertSkill,
  assertMemory,
  type ValidationResult,
} from "./validators.js";

export {
  createTask,
  createContext,
  createAgent,
  createSkill,
  createMemory,
  type CreateTaskInput,
  type CreateContextInput,
  type CreateAgentInput,
  type CreateSkillInput,
  type CreateMemoryInput,
} from "./factories.js";

export {
  EntityStore,
  createStores,
  writeJsonFile,
  readJsonFile,
  fileExists,
  ensureDir,
  DEFAULT_BASE_DIR,
} from "./storage.js";
