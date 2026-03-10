import type { Agent, Task, SchedulerConfig, ScheduleRecommendation } from "./types.ts";
import { readHistory, listSkills } from "./storage.ts";

const PRIORITY_ORDER: Record<string, number> = { P0: 4, P1: 3, P2: 2, P3: 1 };

/**
 * Score an agent against a task. Returns 0-1 per dimension.
 */
export function scoreAgent(agent: Agent, task: Task, config: SchedulerConfig): ScheduleRecommendation {
  const w = config.weights;
  const reasons: string[] = [];

  // 1. Capability match (0.35)
  const capScore = scoreCapability(agent, task, reasons);

  // 2. Availability (0.25)
  const availScore = scoreAvailability(agent, reasons);

  // 3. Context continuity (0.20)
  const ctxScore = scoreContextContinuity(agent, task, reasons);

  // 4. Device location (0.10)
  const deviceScore = scoreDeviceLocation(agent, task, reasons);

  // 5. History performance (0.10)
  const histScore = scoreHistory(agent, task, reasons);

  const total =
    capScore * w.capability_match +
    availScore * w.availability +
    ctxScore * w.context_continuity +
    deviceScore * w.device_location +
    histScore * w.history_performance;

  return {
    agent_id: agent.agent_id,
    agent_name: agent.name ?? agent.agent_id,
    score: Math.round(total * 100) / 100,
    reasons,
    breakdown: {
      capability_match: Math.round(capScore * 100) / 100,
      availability: Math.round(availScore * 100) / 100,
      context_continuity: Math.round(ctxScore * 100) / 100,
      device_location: Math.round(deviceScore * 100) / 100,
      history_performance: Math.round(histScore * 100) / 100,
    },
  };
}

function scoreCapability(agent: Agent, task: Task, reasons: string[]): number {
  const cap = agent.capabilities;
  const tags = task.tags ?? [];
  const title = (task.title + " " + (task.description ?? "")).toLowerCase();

  let score = 0.5; // baseline

  // Language match: look for language hints in tags/title
  const langs = cap.languages ?? [];
  const matchedLangs = langs.filter(l => title.includes(l.toLowerCase()) || tags.some(t => t.toLowerCase().includes(l.toLowerCase())));
  if (matchedLangs.length > 0) {
    score += 0.3;
    reasons.push(`擅长 ${matchedLangs.join(", ")}`);
  }

  // Domain match
  const domains = cap.domains ?? [];
  const matchedDomains = domains.filter(d => title.includes(d.toLowerCase()) || tags.some(t => t.toLowerCase().includes(d.toLowerCase())));
  if (matchedDomains.length > 0) {
    score += 0.2;
    reasons.push(`擅长领域: ${matchedDomains.join(", ")}`);
  }

  // MCP required check via tags
  if (tags.includes("mcp") && cap.supports_mcp) {
    score += 0.1;
    reasons.push("支持 MCP 协议");
  } else if (tags.includes("mcp") && !cap.supports_mcp) {
    score -= 0.2;
    reasons.push("⚠️ 任务需要 MCP 但 Agent 不支持");
  }

  return Math.max(0, Math.min(1, score));
}

function scoreAvailability(agent: Agent, reasons: string[]): number {
  switch (agent.status) {
    case "online":
      reasons.push("当前在线且空闲");
      return 1.0;
    case "busy": {
      const concurrent = agent.capabilities.concurrent_tasks ?? 1;
      if (concurrent > 1) {
        reasons.push(`当前忙碌，但支持 ${concurrent} 并发任务`);
        return 0.6;
      }
      reasons.push("当前忙碌");
      return 0.2;
    }
    case "offline":
      reasons.push("当前离线");
      return 0.0;
    case "error":
      reasons.push("⚠️ Agent 处于错误状态");
      return 0.0;
    default:
      return 0.0;
  }
}

function scoreContextContinuity(agent: Agent, task: Task, reasons: string[]): number {
  // If agent is/was assigned to this task, it has full context
  if (task.assignee?.agent_id === agent.agent_id) {
    reasons.push("曾负责此任务，上下文完整");
    return 1.0;
  }

  // Check history for this agent having worked on the same project
  const history = readHistory();
  const projectTasks = history.entries.filter(e => e.agent_id === agent.agent_id && e.outcome === "completed");
  if (projectTasks.length > 0 && task.project) {
    // Can't directly check project from history without loading tasks; use count as proxy
    reasons.push(`有 ${projectTasks.length} 次任务完成记录，可能有项目上下文`);
    return 0.4;
  }

  return 0.0;
}

function scoreDeviceLocation(agent: Agent, task: Task, reasons: string[]): number {
  const needsLocal = task.tags?.includes("local") || task.tags?.includes("local-only");
  const isLocal = agent.device_info?.location === "local";

  if (needsLocal && isLocal) {
    reasons.push("任务需要本地资源，Agent 在本地");
    return 1.0;
  }
  if (needsLocal && !isLocal) {
    reasons.push("⚠️ 任务需要本地资源，但 Agent 在云端");
    return 0.0;
  }
  if (!needsLocal && isLocal) {
    reasons.push("本地 Agent，延迟低");
    return 0.8;
  }
  // cloud, no local requirement
  return 0.6;
}

function scoreHistory(agent: Agent, _task: Task, reasons: string[]): number {
  const stats = agent.stats;
  if (!stats) return 0.5;

  const completed = stats.tasks_completed ?? 0;
  if (completed === 0) return 0.5;

  const history = readHistory();
  const agentHistory = history.entries.filter(e => e.agent_id === agent.agent_id);
  if (agentHistory.length === 0) {
    reasons.push(`累计完成 ${completed} 个任务`);
    return 0.6;
  }

  const successRate = agentHistory.filter(e => e.outcome === "completed").length / agentHistory.length;
  reasons.push(`历史成功率 ${Math.round(successRate * 100)}%`);
  return successRate;
}

/**
 * Score a task for an agent (for next-task recommendation).
 * Higher = more suitable for this agent next.
 */
export function scoreTaskForAgent(agent: Agent, task: Task): number {
  const priorityScore = (PRIORITY_ORDER[task.priority] ?? 1) / 4;

  // Availability: skip blocked/completed/cancelled
  if (!["pending", "paused"].includes(task.status)) return 0;

  // Check dependencies — skip tasks that have unmet deps (can't verify here, just use basic heuristic)
  const hasDeps = (task.dependencies?.length ?? 0) > 0;
  const depPenalty = hasDeps ? 0.1 : 0;

  return priorityScore - depPenalty;
}

/**
 * Rank agents for a task, return sorted list.
 */
export function rankAgentsForTask(agents: Agent[], task: Task, config: SchedulerConfig): ScheduleRecommendation[] {
  return agents
    .map(a => scoreAgent(a, task, config))
    .sort((a, b) => b.score - a.score);
}

/**
 * Rank tasks for an agent, return sorted list.
 */
export function rankTasksForAgent(agent: Agent, tasks: Task[]): Task[] {
  return tasks
    .filter(t => ["pending", "paused"].includes(t.status))
    .sort((a, b) => scoreTaskForAgent(agent, b) - scoreTaskForAgent(agent, a));
}
