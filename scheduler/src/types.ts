// TypeScript types aligned with JSON Schemas (schema_version 1.0.0)
// Schema types imported from @agent-collab/schema; module-specific types defined here.

export type {
  Agent,
  AgentType,
  AgentStatus,
  AgentCapabilities,
  AgentStats,
  AgentDeviceInfo,
  Task,
  TaskStatus,
  TaskPriority,
  Skill,
  SkillType,
} from "@agent-collab/schema";

export interface AgentIndex {
  agents: Array<{ agent_id: string; name?: string; updated_at: string }>;
}

export interface SchedulerConfig {
  mode: "recommend" | "semi-auto" | "auto";
  risk_threshold?: "low" | "medium" | "high" | "all";
  weights: {
    capability_match: number;    // 0.35
    availability: number;        // 0.25
    context_continuity: number;  // 0.20
    device_location: number;     // 0.10
    history_performance: number; // 0.10
  };
}

export interface ScheduleRecommendation {
  agent_id: string;
  agent_name: string;
  score: number;
  reasons: string[];
  breakdown: {
    capability_match: number;
    availability: number;
    context_continuity: number;
    device_location: number;
    history_performance: number;
  };
}

export interface ScheduleHistory {
  entries: Array<{
    timestamp: string;
    task_id: string;
    agent_id: string;
    recommendation_score: number;
    approved: boolean;
    outcome?: "completed" | "failed" | "reassigned";
  }>;
}
