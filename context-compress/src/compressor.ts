/**
 * Rule-based context compressor.
 * Extracts structured fields from raw text using regex + keyword patterns.
 * No LLM calls — deterministic, fast, zero token cost.
 */

import type {
  KeyDecision,
  FileInvolved,
  CodeChanges,
  Blocker,
  ContextMetadata,
} from "./types.js";

// Approximate token count (GPT-style: ~4 chars per token)
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

// ── File path detection ──────────────────────────────────────────────────────

const FILE_PATH_RE =
  /(?:^|[\s`'"(])([a-zA-Z0-9_.][a-zA-Z0-9_./\-]*\.[a-zA-Z]{1,6})(?=[\s`'"),]|$)/gm;

export function extractFilePaths(text: string): string[] {
  const found = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = FILE_PATH_RE.exec(text)) !== null) {
    const p = m[1].trim();
    // Filter out common non-path matches
    if (p.includes("/") || /\.(ts|js|tsx|jsx|py|go|rs|json|yaml|yml|md|sh|toml|lock|txt|env|css|html)$/.test(p)) {
      found.add(p);
    }
  }
  return [...found];
}

// ── Key decisions extraction ─────────────────────────────────────────────────

const DECISION_PATTERNS = [
  /^[-*•]\s*(decided|decision|chose|choosing|选择|决定)[:\s]+(.+)/im,
  /\b(decided to|we decided|i decided)\s+(.+?)(?:\.|$)/im,
  /\b(using|use|went with|采用)\s+(.+?)\s+(?:instead of|rather than|because|since)\s+(.+?)(?:\.|$)/im,
  /^(decision|决策|关键决策)[:\s]+(.+)/im,
];

const REASONING_PATTERNS = [
  /\b(because|since|reason|理由|原因)[:\s]+(.+?)(?:\.|$)/i,
  /\b(to\s+(?:avoid|ensure|support|enable|allow))\s+(.+?)(?:\.|$)/i,
];

export function extractKeyDecisions(text: string): KeyDecision[] {
  const decisions: KeyDecision[] = [];
  const lines = text.split("\n");

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    for (const pattern of DECISION_PATTERNS) {
      const m = pattern.exec(line);
      if (!m) continue;

      const decisionText = (m[2] || m[1] || line).trim().replace(/\.$/, "");
      if (decisionText.length < 5) continue;

      // Look for reasoning on same line or next line
      let reasoning = "";
      const sameLineReasoning = REASONING_PATTERNS.map((p) => p.exec(line)).find(Boolean);
      if (sameLineReasoning) {
        reasoning = sameLineReasoning[2].trim();
      } else if (i + 1 < lines.length) {
        const nextLine = lines[i + 1].trim();
        const nextReasoning = REASONING_PATTERNS.map((p) => p.exec(nextLine)).find(Boolean);
        if (nextReasoning) reasoning = nextReasoning[2].trim();
      }

      // Avoid duplicate decisions
      if (!decisions.some((d) => d.decision === decisionText)) {
        decisions.push({
          decision: decisionText,
          reasoning: reasoning || "（未提供理由）",
        });
      }
      break;
    }
  }

  return decisions.slice(0, 10); // Cap at 10 decisions
}

// ── Files involved extraction ────────────────────────────────────────────────

const CHANGE_PATTERNS: Array<{ re: RegExp; role: string }> = [
  { re: /\b(add(?:ed)?|creat(?:ed)?|新增|创建)\s+/i, role: "新增" },
  { re: /\b(modif(?:ied|y)|updat(?:ed|e)|chang(?:ed|e)|修改|更新)\s+/i, role: "修改" },
  { re: /\b(delet(?:ed|e)|remov(?:ed|e)|删除|移除)\s+/i, role: "删除" },
  { re: /\b(implement(?:ed)?|实现)\s+/i, role: "实现" },
  { re: /\b(read(?:s)?|reads from|读取)\s+/i, role: "读取" },
];

export function extractFilesInvolved(text: string): FileInvolved[] {
  const paths = extractFilePaths(text);
  const lines = text.split("\n");
  const result: FileInvolved[] = [];

  for (const path of paths) {
    const escapedPath = path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const contextLine = lines.find((l) => new RegExp(escapedPath).test(l)) || "";
    let role: string | undefined;
    let changes: string | undefined;

    for (const { re, role: r } of CHANGE_PATTERNS) {
      if (re.test(contextLine)) {
        role = r;
        changes = contextLine.trim().slice(0, 120);
        break;
      }
    }

    result.push({ path, role, changes });
  }

  return result.slice(0, 20); // Cap at 20 files
}

// ── Code changes extraction ──────────────────────────────────────────────────

export function extractCodeChanges(text: string): CodeChanges {
  const addedPatterns = [/\b(?:add(?:ed)?|creat(?:ed)?|新增)\s+([^\n]+\.[a-z]{1,6})/gi];
  const modifiedPatterns = [/\b(?:modif(?:ied)?|updat(?:ed)?|chang(?:ed)?|修改)\s+([^\n]+\.[a-z]{1,6})/gi];
  const deletedPatterns = [/\b(?:delet(?:ed)?|remov(?:ed)?|删除)\s+([^\n]+\.[a-z]{1,6})/gi];

  const extractFromPatterns = (patterns: RegExp[]): string[] => {
    const found = new Set<string>();
    for (const re of patterns) {
      let m: RegExpExecArray | null;
      const cloned = new RegExp(re.source, re.flags);
      while ((m = cloned.exec(text)) !== null) {
        const path = m[1].trim().replace(/['"`,]/g, "");
        if (path.includes(".")) found.add(path);
      }
    }
    return [...found];
  };

  const files_added = extractFromPatterns(addedPatterns);
  const files_modified = extractFromPatterns(modifiedPatterns);
  const files_deleted = extractFromPatterns(deletedPatterns);

  if (!files_added.length && !files_modified.length && !files_deleted.length) {
    return {};
  }

  const parts: string[] = [];
  if (files_added.length) parts.push(`新增 ${files_added.length} 个文件`);
  if (files_modified.length) parts.push(`修改 ${files_modified.length} 个文件`);
  if (files_deleted.length) parts.push(`删除 ${files_deleted.length} 个文件`);

  return {
    summary: parts.join("，"),
    files_added: files_added.length ? files_added : undefined,
    files_modified: files_modified.length ? files_modified : undefined,
    files_deleted: files_deleted.length ? files_deleted : undefined,
  };
}

// ── Blockers extraction ──────────────────────────────────────────────────────

const BLOCKER_PATTERNS = [
  { re: /\b(blocked?|blocking|阻塞|blocked by)[:\s]+(.+?)(?:\.|$)/im, severity: "major" as const },
  { re: /\b(critical issue|严重问题)[:\s]+(.+?)(?:\.|$)/im, severity: "critical" as const },
  { re: /\bTODO[:\s]+(.+?)(?:\.|$)/im, severity: "minor" as const },
  { re: /\bFIXME[:\s]+(.+?)(?:\.|$)/im, severity: "major" as const },
  { re: /\b(error|exception|failed|失败|错误)[:\s]+(.+?)(?:\.|$)/im, severity: "major" as const },
  { re: /\b(waiting for|waiting on|等待)[:\s]+(.+?)(?:\.|$)/im, severity: "minor" as const },
];

export function extractBlockers(text: string): Blocker[] {
  const blockers: Blocker[] = [];
  const lines = text.split("\n");

  for (const line of lines) {
    for (const { re, severity } of BLOCKER_PATTERNS) {
      const m = re.exec(line);
      if (!m) continue;
      const description = (m[2] || m[1]).trim().replace(/\.$/, "");
      if (description.length < 5) continue;
      if (!blockers.some((b) => b.description === description)) {
        blockers.push({ description, severity });
      }
      break;
    }
  }

  return blockers.slice(0, 10);
}

// ── Next steps extraction ────────────────────────────────────────────────────

const NEXT_STEP_PATTERNS = [
  /^[-*•\d.]\s*(?:TODO|Next|next step|下一步|接下来)[:\s]+(.+)/im,
  /^(?:\d+\.|[-*•])\s+(.+?)(?:（还没做|not done|未完成|todo)/im,
  /\b(?:need to|should|will|needs to|需要|应该)\s+(.+?)(?:\.|$)/im,
  /^[-*•]\s+(?!.*(?:done|完成|✓|✅))(.+)$/m,
];

export function extractNextSteps(text: string): string[] {
  const steps: string[] = [];
  const lines = text.split("\n");
  let inNextSection = false;

  for (const line of lines) {
    const trimmed = line.trim();

    // Detect "next steps" section heading
    if (/^#+\s*(?:next steps?|下一步|待做|todo)/i.test(trimmed)) {
      inNextSection = true;
      continue;
    }
    // End of section if new heading appears
    if (inNextSection && /^#+/.test(trimmed) && !/next/i.test(trimmed)) {
      inNextSection = false;
    }

    if (inNextSection && /^[-*•\d.]/.test(trimmed)) {
      const step = trimmed.replace(/^[-*•\d.]\s*/, "").trim();
      if (step.length > 5) steps.push(step);
      continue;
    }

    for (const pattern of NEXT_STEP_PATTERNS.slice(0, 3)) {
      const m = pattern.exec(trimmed);
      if (m) {
        const step = m[1].trim().replace(/\.$/, "");
        if (step.length > 5 && !steps.includes(step)) {
          steps.push(step);
        }
        break;
      }
    }
  }

  return steps.slice(0, 10);
}

// ── Open questions extraction ────────────────────────────────────────────────

const QUESTION_PATTERNS = [
  /^[-*•]\s*(?:open question|question|问题|疑问)[:\s]+(.+)/im,
  /\?["\s]*(是否|should we|do we need|how to|what about|unclear).*$/im,
  /\b(?:not sure|unclear|unknown|待确认|未知|不确定)\s*:?\s*(.+?)(?:\.|$)/im,
];

export function extractOpenQuestions(text: string): string[] {
  const questions: string[] = [];
  const lines = text.split("\n");

  for (const line of lines) {
    const trimmed = line.trim();
    for (const pattern of QUESTION_PATTERNS) {
      const m = pattern.exec(trimmed);
      if (!m) continue;
      const q = (m[1] || trimmed).trim().replace(/\.$/, "");
      if (q.length > 5 && !questions.includes(q)) {
        questions.push(q);
      }
      break;
    }
  }

  return questions.slice(0, 10);
}

// ── Summary generation ───────────────────────────────────────────────────────

export function generateSummary(text: string, maxTokens = 500): string {
  // If text is already short enough, return it
  if (estimateTokens(text) <= maxTokens) {
    return text.trim();
  }

  const maxChars = maxTokens * 4;
  const lines = text.split("\n").filter((l) => l.trim());

  // Score each line by keyword density
  const KEYWORDS = [
    "completed", "done", "finished", "implemented",
    "decided", "decision", "chose",
    "blocked", "blocker", "issue", "error",
    "next", "todo", "will",
    "完成", "实现", "决策", "阻塞", "下一步",
  ];

  const scored = lines.map((line) => {
    const lower = line.toLowerCase();
    const score = KEYWORDS.reduce((acc, kw) => acc + (lower.includes(kw) ? 1 : 0), 0);
    return { line, score };
  });

  scored.sort((a, b) => b.score - a.score);

  let result = "";
  for (const { line } of scored) {
    if ((result + "\n" + line).length > maxChars) break;
    result += (result ? "\n" : "") + line;
  }

  return result.trim() || text.slice(0, maxChars).trim();
}

// ── Quality scoring ──────────────────────────────────────────────────────────

export function scoreQuality(
  keyDecisions: KeyDecision[],
  nextSteps: string[],
  blockers: Blocker[],
  filesInvolved: FileInvolved[]
): number {
  let score = 0;
  if (keyDecisions.length > 0) score += 0.25;
  if (nextSteps.length > 0) score += 0.25;
  if (blockers.length >= 0) score += 0.25; // Checked (even if no blockers found)
  if (filesInvolved.length > 0) score += 0.25;
  return Math.min(1, score);
}

// ── Full compression pipeline ────────────────────────────────────────────────

export interface CompressionResult {
  summary: string;
  key_decisions: KeyDecision[];
  files_involved: FileInvolved[];
  code_changes: CodeChanges;
  open_questions: string[];
  blockers: Blocker[];
  next_steps: string[];
  metadata: ContextMetadata;
}

export function compressText(rawContent: string): CompressionResult {
  const originalTokens = estimateTokens(rawContent);

  const key_decisions = extractKeyDecisions(rawContent);
  const files_involved = extractFilesInvolved(rawContent);
  const code_changes = extractCodeChanges(rawContent);
  const open_questions = extractOpenQuestions(rawContent);
  const blockers = extractBlockers(rawContent);
  const next_steps = extractNextSteps(rawContent);
  const summary = generateSummary(rawContent, 500);

  const compressedTokens = estimateTokens(summary);
  const quality_score = scoreQuality(key_decisions, next_steps, blockers, files_involved);

  return {
    summary,
    key_decisions,
    files_involved,
    code_changes,
    open_questions,
    blockers,
    next_steps,
    metadata: {
      original_token_count: originalTokens,
      compressed_token_count: compressedTokens,
      compression_method: "rule-based-extraction-v1",
      quality_score,
    },
  };
}
