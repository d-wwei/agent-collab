/**
 * Skill-Agent matching logic.
 * Returns match results with reasons for pass/fail.
 */

import type { Skill, Agent } from "@agent-collab/schema";

export interface MatchResult {
  skill_id: string;
  skill_name: string;
  version: string;
  matched: boolean;
  reasons: string[]; // pass reasons
  mismatches: string[]; // fail reasons
  score: number; // 0-100 soft score
}

export interface CompatibilityResult {
  agent_id: string;
  agent_type: string;
  agent_name?: string;
  matched: boolean;
  reasons: string[];
  mismatches: string[];
}

/**
 * Check whether a skill is compatible with a given agent.
 */
export function matchSkillToAgent(skill: Skill, agent: Agent): MatchResult {
  const reasons: string[] = [];
  const mismatches: string[] = [];
  let score = 50;

  const caps = agent.capabilities ?? {};

  // ── Hard checks ──────────────────────────────────────────────────────────

  // 1. compatible_agents whitelist
  if (skill.compatible_agents && skill.compatible_agents.length > 0) {
    if (skill.compatible_agents.includes(agent.agent_type)) {
      reasons.push(`agent_type '${agent.agent_type}' is in compatible_agents whitelist`);
      score += 20;
    } else {
      mismatches.push(
        `agent_type '${agent.agent_type}' not in compatible_agents: [${skill.compatible_agents.join(", ")}]`
      );
    }
  } else {
    reasons.push("compatible_agents is empty — skill is agent-agnostic");
    score += 10;
  }

  const req = skill.requirements ?? {};

  // 2. requires_mcp
  if (req.requires_mcp === true) {
    if (caps.supports_mcp) {
      reasons.push("agent supports MCP");
      score += 10;
    } else {
      mismatches.push("skill requires MCP but agent does not support it");
    }
  }

  // 3. requires_tools
  if (req.requires_tools === true) {
    if (caps.supports_tools) {
      reasons.push("agent supports tool calls");
      score += 5;
    } else {
      mismatches.push("skill requires tool support but agent lacks it");
    }
  }

  // 4. min_context_tokens
  if (req.min_context_tokens !== undefined) {
    const agentMax = caps.max_context_tokens ?? 0;
    if (agentMax >= req.min_context_tokens) {
      reasons.push(`agent context window (${agentMax}) >= required (${req.min_context_tokens})`);
      score += 5;
    } else if (agentMax > 0) {
      mismatches.push(
        `agent context window (${agentMax}) < required min (${req.min_context_tokens})`
      );
    }
    // if agentMax=0 (unknown), skip as soft check
  }

  const hardFailed = mismatches.some(
    (m) =>
      m.includes("MCP") ||
      m.includes("tool support") ||
      m.includes("not in compatible_agents")
  );

  return {
    skill_id: skill.skill_id,
    skill_name: skill.name,
    version: skill.version,
    matched: !hardFailed,
    reasons,
    mismatches,
    score: Math.max(0, Math.min(100, score)),
  };
}

/**
 * Find all skills compatible with a given agent.
 */
export function findSkillsForAgent(skills: Skill[], agent: Agent): MatchResult[] {
  return skills
    .map((s) => matchSkillToAgent(s, agent))
    .sort((a, b) => b.score - a.score);
}

/**
 * Find all agents compatible with a given skill.
 */
export function findAgentsForSkill(skill: Skill, agents: Agent[]): CompatibilityResult[] {
  return agents.map((agent) => {
    const result = matchSkillToAgent(skill, agent);
    return {
      agent_id: agent.agent_id,
      agent_type: agent.agent_type,
      agent_name: agent.name,
      matched: result.matched,
      reasons: result.reasons,
      mismatches: result.mismatches,
    };
  });
}
