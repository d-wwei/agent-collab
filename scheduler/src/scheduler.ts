import { randomUUID } from "crypto";
import type { Agent, AgentCapabilities, AgentType, ScheduleRecommendation, Task } from "./types.ts";
import {
  appendHistory,
  listAgents,
  listTasks,
  readAgent,
  readConfig,
  readTask,
  writeAgent,
  writeTask,
} from "./storage.ts";
import { rankAgentsForTask, rankTasksForAgent } from "./matcher.ts";

export class Scheduler {
  private config = readConfig();

  // --- Agent management ---

  registerAgent(opts: {
    type: AgentType;
    deviceId: string;
    name?: string;
    capabilities?: AgentCapabilities;
  }): Agent {
    const now = new Date().toISOString();
    const agent: Agent = {
      schema_version: "1.0.0",
      agent_id: randomUUID(),
      agent_type: opts.type,
      name: opts.name,
      device_id: opts.deviceId,
      status: "online",
      current_task_id: null,
      capabilities: opts.capabilities ?? {},
      installed_skills: [],
      created_at: now,
      updated_at: now,
    };
    writeAgent(agent);
    return agent;
  }

  updateAgentStatus(agentId: string, status: Agent["status"], currentTaskId?: string | null): Agent {
    const agent = readAgent(agentId);
    if (!agent) throw new Error(`Agent ${agentId} not found`);
    agent.status = status;
    agent.current_task_id = currentTaskId ?? agent.current_task_id;
    agent.updated_at = new Date().toISOString();
    writeAgent(agent);
    return agent;
  }

  listAgents(): Agent[] {
    return listAgents();
  }

  getAgent(agentId: string): Agent | null {
    return readAgent(agentId);
  }

  // --- Task recommendation ---

  recommendAgentsForTask(taskId: string): ScheduleRecommendation[] {
    const task = readTask(taskId);
    if (!task) throw new Error(`Task ${taskId} not found`);
    const agents = listAgents();
    if (agents.length === 0) throw new Error("No agents registered");
    return rankAgentsForTask(agents, task, this.config);
  }

  recommendNextTaskForAgent(agentId: string): Task[] {
    const agent = readAgent(agentId);
    if (!agent) throw new Error(`Agent ${agentId} not found`);
    const tasks = listTasks();
    return rankTasksForAgent(agent, tasks);
  }

  // --- Plan & approve ---

  generatePlan(): Array<{ task: Task; recommendation: ScheduleRecommendation }> {
    const tasks = listTasks().filter(t => t.status === "pending" && !t.assignee);
    const agents = listAgents();
    if (agents.length === 0) return [];

    return tasks
      .map(task => {
        const recs = rankAgentsForTask(agents, task, this.config);
        return { task, recommendation: recs[0] };
      })
      .filter(p => p.recommendation)
      .sort((a, b) => {
        const prio: Record<string, number> = { P0: 4, P1: 3, P2: 2, P3: 1 };
        return (prio[b.task.priority] ?? 0) - (prio[a.task.priority] ?? 0);
      });
  }

  approvePlan(plan: Array<{ task: Task; recommendation: ScheduleRecommendation }>): void {
    for (const { task, recommendation } of plan) {
      const agent = readAgent(recommendation.agent_id);
      if (!agent) continue;

      // Assign task
      task.assignee = {
        agent_id: agent.agent_id,
        agent_type: agent.agent_type,
        device_id: agent.device_id,
      };
      task.status = "in_progress";
      task.updated_at = new Date().toISOString();
      task.history = task.history ?? [];
      task.history.push({
        timestamp: task.updated_at,
        from_status: "pending",
        to_status: "in_progress",
        note: `Assigned by scheduler (score: ${recommendation.score})`,
      });
      writeTask(task);

      // Update agent
      agent.status = "busy";
      agent.current_task_id = task.id;
      agent.updated_at = task.updated_at;
      writeAgent(agent);

      appendHistory({
        timestamp: task.updated_at,
        task_id: task.id,
        agent_id: agent.agent_id,
        recommendation_score: recommendation.score,
        approved: true,
      });
    }
  }

  // --- Agent API (programmatic) ---

  checkIn(agentId: string): Agent {
    return this.updateAgentStatus(agentId, "online");
  }

  getNextTask(agentId: string): Task | null {
    const ranked = this.recommendNextTaskForAgent(agentId);
    return ranked[0] ?? null;
  }

  requestHelp(taskId: string, blocker: string): ScheduleRecommendation[] {
    const task = readTask(taskId);
    if (!task) throw new Error(`Task ${taskId} not found`);
    // Add blocker tag for matching
    task.tags = [...(task.tags ?? []), ...blocker.toLowerCase().split(/\s+/)];
    const agents = listAgents();
    return rankAgentsForTask(agents, task, this.config).filter(r => r.score > 0.3);
  }
}
