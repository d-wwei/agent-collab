import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import type { Agent, AgentIndex, Skill, SchedulerConfig, ScheduleHistory, Task } from "./types.ts";

const BASE_DIR = join(homedir(), ".agent-collab");

export const PATHS = {
  agents: join(BASE_DIR, "agents"),
  tasks: join(BASE_DIR, "tasks"),
  skills: join(BASE_DIR, "skills"),
  scheduler: join(BASE_DIR, "scheduler"),
};

export function ensureDirs(): void {
  for (const dir of Object.values(PATHS)) {
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  }
}

function readJson<T>(filePath: string): T | null {
  if (!existsSync(filePath)) return null;
  try {
    return JSON.parse(readFileSync(filePath, "utf-8")) as T;
  } catch {
    return null;
  }
}

function writeJson(filePath: string, data: unknown): void {
  writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
}

// --- Agents ---

export function readAgent(agentId: string): Agent | null {
  return readJson<Agent>(join(PATHS.agents, `${agentId}.json`));
}

export function writeAgent(agent: Agent): void {
  ensureDirs();
  writeJson(join(PATHS.agents, `${agent.agent_id}.json`), agent);
  updateAgentIndex(agent);
}

export function listAgents(): Agent[] {
  ensureDirs();
  const files = readdirSync(PATHS.agents).filter(f => f.endsWith(".json") && f !== "_index.json");
  return files.map(f => readJson<Agent>(join(PATHS.agents, f))).filter(Boolean) as Agent[];
}

function updateAgentIndex(agent: Agent): void {
  const indexPath = join(PATHS.agents, "_index.json");
  const index: AgentIndex = readJson<AgentIndex>(indexPath) ?? { agents: [] };
  const existing = index.agents.findIndex(a => a.agent_id === agent.agent_id);
  const entry = { agent_id: agent.agent_id, name: agent.name, updated_at: agent.updated_at };
  if (existing >= 0) index.agents[existing] = entry;
  else index.agents.push(entry);
  writeJson(indexPath, index);
}

// --- Tasks ---

export function readTask(taskId: string): Task | null {
  return readJson<Task>(join(PATHS.tasks, `${taskId}.json`));
}

export function listTasks(): Task[] {
  if (!existsSync(PATHS.tasks)) return [];
  const files = readdirSync(PATHS.tasks).filter(f => f.endsWith(".json") && f !== "_index.json");
  return files.map(f => readJson<Task>(join(PATHS.tasks, f))).filter(Boolean) as Task[];
}

export function writeTask(task: Task): void {
  ensureDirs();
  writeJson(join(PATHS.tasks, `${task.id}.json`), task);
}

// --- Skills ---

export function readSkill(skillId: string): Skill | null {
  return readJson<Skill>(join(PATHS.skills, `${skillId}.json`));
}

export function listSkills(): Skill[] {
  if (!existsSync(PATHS.skills)) return [];
  const files = readdirSync(PATHS.skills).filter(f => f.endsWith(".json") && f !== "_index.json");
  return files.map(f => readJson<Skill>(join(PATHS.skills, f))).filter(Boolean) as Skill[];
}

// --- Scheduler config & history ---

const CONFIG_PATH = join(PATHS.scheduler, "config.json");
const HISTORY_PATH = join(PATHS.scheduler, "history.json");

export const DEFAULT_CONFIG: SchedulerConfig = {
  mode: "recommend",
  weights: {
    capability_match: 0.35,
    availability: 0.25,
    context_continuity: 0.20,
    device_location: 0.10,
    history_performance: 0.10,
  },
};

export function readConfig(): SchedulerConfig {
  ensureDirs();
  return readJson<SchedulerConfig>(CONFIG_PATH) ?? DEFAULT_CONFIG;
}

export function writeConfig(config: SchedulerConfig): void {
  ensureDirs();
  writeJson(CONFIG_PATH, config);
}

export function readHistory(): ScheduleHistory {
  ensureDirs();
  return readJson<ScheduleHistory>(HISTORY_PATH) ?? { entries: [] };
}

export function appendHistory(entry: ScheduleHistory["entries"][number]): void {
  const history = readHistory();
  history.entries.push(entry);
  writeJson(HISTORY_PATH, history);
}
