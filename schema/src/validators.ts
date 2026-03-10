/**
 * AJV-based validation functions for all entity schemas.
 */

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import type { Task, Context, Agent, Skill, Memory } from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const schemaDir = join(__dirname, "..");

const ajv = new Ajv2020({ allErrors: true });
addFormats(ajv as Parameters<typeof addFormats>[0]);

function loadSchema(filename: string) {
  const content = readFileSync(join(schemaDir, filename), "utf-8");
  return JSON.parse(content);
}

const taskSchema = loadSchema("task.schema.json");
const contextSchema = loadSchema("context.schema.json");
const agentSchema = loadSchema("agent.schema.json");
const skillSchema = loadSchema("skill.schema.json");
const memorySchema = loadSchema("memory.schema.json");

const validateTask = ajv.compile(taskSchema);
const validateContext = ajv.compile(contextSchema);
const validateAgent = ajv.compile(agentSchema);
const validateSkill = ajv.compile(skillSchema);
const validateMemory = ajv.compile(memorySchema);

export interface ValidationResult {
  valid: boolean;
  errors?: string[];
}

function formatErrors(validate: typeof validateTask): string[] {
  return (validate.errors ?? []).map(
    (e) => `${e.instancePath || "/"} ${e.message}`
  );
}

export function validateTaskData(data: unknown): ValidationResult {
  const valid = validateTask(data);
  return valid
    ? { valid: true }
    : { valid: false, errors: formatErrors(validateTask) };
}

export function validateContextData(data: unknown): ValidationResult {
  const valid = validateContext(data);
  return valid
    ? { valid: true }
    : { valid: false, errors: formatErrors(validateContext) };
}

export function validateAgentData(data: unknown): ValidationResult {
  const valid = validateAgent(data);
  return valid
    ? { valid: true }
    : { valid: false, errors: formatErrors(validateAgent) };
}

export function validateSkillData(data: unknown): ValidationResult {
  const valid = validateSkill(data);
  return valid
    ? { valid: true }
    : { valid: false, errors: formatErrors(validateSkill) };
}

export function validateMemoryData(data: unknown): ValidationResult {
  const valid = validateMemory(data);
  return valid
    ? { valid: true }
    : { valid: false, errors: formatErrors(validateMemory) };
}

// Type-safe wrappers that throw on invalid data
export function assertTask(data: unknown): asserts data is Task {
  const result = validateTaskData(data);
  if (!result.valid) {
    throw new Error(`Invalid Task: ${result.errors?.join("; ")}`);
  }
}

export function assertContext(data: unknown): asserts data is Context {
  const result = validateContextData(data);
  if (!result.valid) {
    throw new Error(`Invalid Context: ${result.errors?.join("; ")}`);
  }
}

export function assertAgent(data: unknown): asserts data is Agent {
  const result = validateAgentData(data);
  if (!result.valid) {
    throw new Error(`Invalid Agent: ${result.errors?.join("; ")}`);
  }
}

export function assertSkill(data: unknown): asserts data is Skill {
  const result = validateSkillData(data);
  if (!result.valid) {
    throw new Error(`Invalid Skill: ${result.errors?.join("; ")}`);
  }
}

export function assertMemory(data: unknown): asserts data is Memory {
  const result = validateMemoryData(data);
  if (!result.valid) {
    throw new Error(`Invalid Memory: ${result.errors?.join("; ")}`);
  }
}
