/**
 * SkillRegistry — core CRUD operations and index management.
 */

import { join } from "path";
import { homedir } from "os";
import { existsSync, readdirSync, unlinkSync, writeFileSync, readFileSync, mkdirSync } from "fs";
import { v4 as uuidv4 } from "uuid";
import type { Skill, Agent } from "@agent-collab/schema";

export const DEFAULT_SKILLS_DIR = join(homedir(), ".agent-collab", "skills");
export const DEFAULT_AGENTS_DIR = join(homedir(), ".agent-collab", "agents");

// ─── Index types ─────────────────────────────────────────────────────────────

export interface SkillIndexEntry {
  skill_id: string;
  name: string;
  version: string;
  type: string;
  tags?: string[];
  compatible_agents?: string[];
  created_at?: string;
  updated_at?: string;
}

export interface SkillIndex {
  schema_version: "1.0.0";
  entries: SkillIndexEntry[];
  updated_at: string;
}

// ─── Version history ─────────────────────────────────────────────────────────

export interface VersionEntry {
  version: string;
  skill_id: string;
  registered_at: string;
}

export interface VersionHistory {
  name: string;
  versions: VersionEntry[];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function ensureDir(dir: string): void {
  mkdirSync(dir, { recursive: true });
}

function readJson<T>(filePath: string): T {
  return JSON.parse(readFileSync(filePath, "utf-8")) as T;
}

async function writeJson<T>(filePath: string, data: T): Promise<void> {
  ensureDir(join(filePath, ".."));
  writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
}

// ─── SkillRegistry ────────────────────────────────────────────────────────────

export class SkillRegistry {
  private skillsDir: string;
  private agentsDir: string;
  private indexPath: string;
  private versionHistoryPath: string;

  constructor(skillsDir = DEFAULT_SKILLS_DIR, agentsDir = DEFAULT_AGENTS_DIR) {
    this.skillsDir = skillsDir;
    this.agentsDir = agentsDir;
    this.indexPath = join(skillsDir, "_index.json");
    this.versionHistoryPath = join(skillsDir, "_versions.json");
    ensureDir(skillsDir);
    ensureDir(agentsDir);
  }

  // ─── Index management ──────────────────────────────────────────────────────

  private readIndex(): SkillIndex {
    if (!existsSync(this.indexPath)) {
      return { schema_version: "1.0.0", entries: [], updated_at: new Date().toISOString() };
    }
    return readJson<SkillIndex>(this.indexPath);
  }

  private async writeIndex(index: SkillIndex): Promise<void> {
    index.updated_at = new Date().toISOString();
    await writeJson(this.indexPath, index);
  }

  private async upsertIndexEntry(skill: Skill): Promise<void> {
    const index = this.readIndex();
    const entry: SkillIndexEntry = {
      skill_id: skill.skill_id,
      name: skill.name,
      version: skill.version,
      type: skill.type,
      tags: skill.tags,
      compatible_agents: skill.compatible_agents,
      created_at: skill.created_at,
      updated_at: skill.updated_at,
    };
    const idx = index.entries.findIndex((e) => e.skill_id === skill.skill_id);
    if (idx >= 0) {
      index.entries[idx] = entry;
    } else {
      index.entries.push(entry);
    }
    await this.writeIndex(index);
  }

  private async removeIndexEntry(skillId: string): Promise<void> {
    const index = this.readIndex();
    index.entries = index.entries.filter((e) => e.skill_id !== skillId);
    await this.writeIndex(index);
  }

  // ─── Version history management ────────────────────────────────────────────

  private readVersionHistory(): Record<string, VersionHistory> {
    if (!existsSync(this.versionHistoryPath)) return {};
    return readJson<Record<string, VersionHistory>>(this.versionHistoryPath);
  }

  private async appendVersionHistory(skill: Skill): Promise<void> {
    const history = this.readVersionHistory();
    if (!history[skill.name]) {
      history[skill.name] = { name: skill.name, versions: [] };
    }
    history[skill.name].versions.push({
      version: skill.version,
      skill_id: skill.skill_id,
      registered_at: skill.created_at ?? new Date().toISOString(),
    });
    await writeJson(this.versionHistoryPath, history);
  }

  // ─── CRUD ─────────────────────────────────────────────────────────────────

  async register(input: {
    name: string;
    type: Skill["type"];
    version: string;
    description?: string;
    compatible_agents?: string[];
    tags?: string[];
    source_path?: string;
    source_repo?: string;
    requirements?: Skill["requirements"];
    author?: string;
  }): Promise<Skill> {
    const now = new Date().toISOString();
    const skill: Skill = {
      schema_version: "1.0.0",
      skill_id: uuidv4(),
      name: input.name,
      version: input.version,
      type: input.type,
      description: input.description,
      compatible_agents: input.compatible_agents ?? [],
      tags: input.tags ?? [],
      source: input.source_path || input.source_repo
        ? { path: input.source_path, repo: input.source_repo }
        : undefined,
      requirements: input.requirements,
      author: input.author,
      created_at: now,
      updated_at: now,
    };

    const filePath = join(this.skillsDir, `${skill.skill_id}.json`);
    await writeJson(filePath, skill);
    await this.upsertIndexEntry(skill);
    await this.appendVersionHistory(skill);
    return skill;
  }

  get(skillId: string): Skill {
    const fp = join(this.skillsDir, `${skillId}.json`);
    if (!existsSync(fp)) throw new Error(`Skill not found: ${skillId}`);
    return readJson<Skill>(fp);
  }

  list(filters?: {
    type?: string;
    tags?: string[];
    compatible_with?: string; // agent_type string
  }): Skill[] {
    const index = this.readIndex();
    let entries = index.entries;

    if (filters?.type) {
      entries = entries.filter((e) => e.type === filters.type);
    }
    if (filters?.tags?.length) {
      entries = entries.filter((e) =>
        filters.tags!.every((t) => e.tags?.includes(t))
      );
    }
    if (filters?.compatible_with) {
      entries = entries.filter((e) => {
        if (!e.compatible_agents || e.compatible_agents.length === 0) return true;
        return e.compatible_agents.includes(filters.compatible_with!);
      });
    }

    return entries.map((e) => this.get(e.skill_id));
  }

  async update(
    skillId: string,
    updates: Partial<Omit<Skill, "skill_id" | "schema_version" | "created_at">>
  ): Promise<Skill> {
    const skill = this.get(skillId);
    const updated: Skill = {
      ...skill,
      ...updates,
      skill_id: skill.skill_id,
      schema_version: "1.0.0",
      created_at: skill.created_at,
      updated_at: new Date().toISOString(),
    };
    const fp = join(this.skillsDir, `${skillId}.json`);
    await writeJson(fp, updated);
    await this.upsertIndexEntry(updated);

    // If version changed, record in history
    if (updates.version && updates.version !== skill.version) {
      await this.appendVersionHistory(updated);
    }
    return updated;
  }

  async remove(skillId: string): Promise<void> {
    const fp = join(this.skillsDir, `${skillId}.json`);
    if (!existsSync(fp)) throw new Error(`Skill not found: ${skillId}`);
    unlinkSync(fp);
    await this.removeIndexEntry(skillId);
  }

  // ─── Agent loading ─────────────────────────────────────────────────────────

  listAgents(): Agent[] {
    if (!existsSync(this.agentsDir)) return [];
    const files = readdirSync(this.agentsDir).filter(
      (f) => f.endsWith(".json") && !f.startsWith("_")
    );
    return files.map((f) => readJson<Agent>(join(this.agentsDir, f)));
  }

  getAgent(agentId: string): Agent {
    const fp = join(this.agentsDir, `${agentId}.json`);
    if (!existsSync(fp)) throw new Error(`Agent not found: ${agentId}`);
    return readJson<Agent>(fp);
  }

  // ─── Version history ───────────────────────────────────────────────────────

  getVersionHistory(skillId: string): VersionEntry[] {
    const skill = this.get(skillId);
    const history = this.readVersionHistory();
    return history[skill.name]?.versions ?? [];
  }

  checkUpdates(): Array<{ name: string; current: string; latest: string; skill_id: string }> {
    const history = this.readVersionHistory();
    const results: Array<{ name: string; current: string; latest: string; skill_id: string }> = [];

    for (const [name, vh] of Object.entries(history)) {
      if (vh.versions.length < 2) continue;
      const sorted = [...vh.versions].sort((a, b) =>
        b.version.localeCompare(a.version, undefined, { numeric: true })
      );
      const latest = sorted[0];
      // Check if there's an older version still in registry
      const allSkills = this.list();
      const skillsForName = allSkills.filter((s) => s.name === name);
      for (const skill of skillsForName) {
        if (skill.version !== latest.version) {
          results.push({
            name,
            current: skill.version,
            latest: latest.version,
            skill_id: skill.skill_id,
          });
        }
      }
    }
    return results;
  }
}
