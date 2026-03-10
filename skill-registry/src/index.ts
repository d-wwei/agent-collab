/**
 * @agent-collab/skill-registry
 * Public API exports
 */

export { SkillRegistry, DEFAULT_SKILLS_DIR, DEFAULT_AGENTS_DIR } from "./registry.js";
export type { SkillIndexEntry, SkillIndex, VersionEntry, VersionHistory } from "./registry.js";
export { matchSkillToAgent, findSkillsForAgent, findAgentsForSkill } from "./matcher.js";
export type { MatchResult, CompatibilityResult } from "./matcher.js";
